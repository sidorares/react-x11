// Threaded mode by default (design/macos.md §"JS on a worker"). On macOS the
// process main thread is AppKit's — the only thread it lets own a window —
// and while the app's JS runs there, every menu, drag, live resize and
// modal panel stops it. So the first import of react-x11 on the main thread
// moves the app onto a `worker_threads` Worker before the app's own code has
// run, and parks the main thread for AppKit.
//
// It can be that early because of how modules evaluate: an entry's imports
// finish before its own body starts, so when react-x11 is being evaluated
// the entry has not run a line. The worker is started on that entry, and
// the main thread never returns to it — `process.exit` is the only way out.
// Nothing here is a top-level await, which would cost the CommonJS builds
// (docs/packaging.md, tier 3) and `require()` of the package.
//
// The main thread waits without AppKit, on shared memory, until the worker
// says what it needs: the first cocoa `createRoot` asks for it
// (`requestAppKit`, src/cocoa/threaded.js), and an app that never makes one
// — an X11 app on XQuartz, a script — never launches AppKit and never gets
// a Dock tile.
//
// `react-x11/cocoa-main` (src/cocoa/main.js) is the same move, asked for by
// name: it runs before the entry is even loaded, and skips the checks.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, SHARE_ENV, Worker } from 'node:worker_threads';

import { loadNative } from './native.js';
import {
  bindRelaunchState,
  forwardSignals,
  installStdio,
  openThreadedChannel,
  RELAUNCH,
  routeExit,
} from './threaded.js';

// Set once the worker is set up, process-wide: the explicit launcher and
// the package's own import can both reach `bootstrapWorker`, and from two
// copies of the package the bridge would refuse the second `connect`.
const BOOTED_KEY = 'react-x11.cocoa.workerBooted';
const BOOTED = Symbol.for(BOOTED_KEY);

// Printed above an error that ended the worker before its import of
// react-x11 had run there: thrown by code the main thread had run without
// a complaint a moment before, which is all the developer has to go on.
const STOPPED_EARLY =
  'react-x11: the app stopped on its worker thread before reaching its ' +
  'import of react-x11 there. On macOS react-x11 runs the app on a worker ' +
  'thread, starting the entry over on it, so what the entry imports ahead ' +
  'of react-x11 runs twice: on the main thread, then on the worker, where ' +
  'a call only a main thread may make — process.chdir(), say — throws. ' +
  'Make such a call on the main thread only (isMainThread, from ' +
  'node:worker_threads); what it changes holds for the whole process, the ' +
  'worker included. Or keep the app on the main thread with ' +
  'REACT_X11_THREADED=0. See docs/macos.md, "What changes for an app".';

/**
 * What a worker `relaunch` starts runs before the app's entry, as the source
 * of a function of `(process, global)`: what the worker needs from its first
 * line, since the main thread is parked and hears nothing else from it.
 *
 * Its end, written into the shared state after the app's last exit
 * listener. The main thread ends the process on it, so an app's
 * `process.on('exit')` handler must have finished by then, as it has in a
 * process of its own. Kept last by re-adding it whenever the app adds one:
 * Node runs a worker's exit listeners through `process.emit` and Bun calls
 * them directly (measured), so wrapping the emit would cover only Node.
 *
 * Its uncaught error, printed by itself. Node hands a worker's uncaught
 * error to its parent as an event, and the parent here never runs its event
 * loop again to hear it. Only when nothing handles the error: an app's own
 * `uncaughtException` handler means it is not uncaught. Straight to fd 2,
 * because the worker's own stderr forwards through the parked thread too
 * until `bootstrapWorker` replaces it; a pipe the main thread made
 * non-blocking answers EAGAIN when full, and the write waits it out.
 *
 * Both used to be set up by `bootstrapWorker`, when the entry reached its
 * import of react-x11. A worker that died before then — a module imported
 * ahead of react-x11 calling `process.chdir()`, which only a main thread
 * may — wrote nothing into the shared state and printed nothing, and the
 * process waited in `Atomics.wait` for ever.
 *
 * A string, not a function's `toString()`: a build step rewrites a function
 * — a bundler's name helper, a coverage counter — into references the
 * worker cannot resolve, and a throw here hangs the process the way this
 * exists to prevent.
 */
export const WORKER_START = `(function (process, global) {
  'use strict';
  const { workerData } = process.getBuiltinModule('node:worker_threads');
  const { writeSync } = process.getBuiltinModule('node:fs');
  const { inspect } = process.getBuiltinModule('node:util');
  const state = new Int32Array(workerData.reactX11State);

  const write = (text) => {
    const bytes = Buffer.from(text);
    for (let off = 0; off < bytes.length; ) {
      try {
        off += writeSync(2, bytes, off);
      } catch (err) {
        if (err.code !== 'EAGAIN') return;
      }
    }
  };
  process.on('uncaughtExceptionMonitor', (err) => {
    if (process.listenerCount('uncaughtException') > 0) return;
    const why = global[Symbol.for(${JSON.stringify(BOOTED_KEY)})]
      ? ''
      : ${JSON.stringify(`${STOPPED_EARLY}\n`)};
    write(why + inspect(err) + '\\n');
  });

  const add = process.on;
  const end = (code) => {
    const n = Number.parseInt(code ?? process.exitCode ?? 0, 10) || 0;
    Atomics.store(state, 1, n);
    Atomics.store(state, 0, ${RELAUNCH.ENDED});
    Atomics.notify(state, 0);
  };
  add.call(process, 'exit', end);
  for (const name of [
    'on',
    'addListener',
    'once',
    'prependListener',
    'prependOnceListener',
  ]) {
    const method = process[name];
    process[name] = function (event, listener) {
      const out = method.call(this, event, listener);
      if (event === 'exit' && listener !== end) {
        process.removeListener('exit', end);
        add.call(process, 'exit', end);
      }
      return out;
    };
  }
})`;

// How long the main thread waits, once AppKit's run is over, for the
// worker's own exit handlers to finish — they run to the end in a process
// of their own, and should here; a handler that hangs must not hang the
// process for ever.
const WORKER_END_MS = 5000;

// Where Node starts an app (`startedRunning`): the script that loads the
// `--require` preloads and then the entry, and the module that runs the
// entry, an ES module's graph from an async function.
const ENTRY_POINT = new Set([
  'node:internal/main/run_main_module',
  'node:internal/modules/run_main',
]);

// How a process is started under an ES module loader, as a flag of its own
// or in NODE_OPTIONS: `--import tsx`, `--import=tsx`, `--loader
// ts-node/esm`, `--experimental-loader ./hooks.mjs`.
const LOADER_FLAG = /^--(?:import|loader|experimental-loader)(?:=|$)/;

// The module Bun runs an entry from (`startedRunning`): one it writes
// itself, which imports the entry (measured, Bun 1.4).
const BUN_MAIN = 'bun:main';

// What Bun parses an entry as, by its extension: a .ts file may hold a
// `<T>x` cast, which TSX reads as an element, and JSX is allowed in a .js
// file, where the JSX reader takes any script a plain one would.
const SCAN_LOADER = { '.tsx': 'tsx', '.ts': 'ts', '.mts': 'ts', '.cts': 'ts' };

/**
 * Why this import should not move the app onto a worker, or null when it
 * should. A pure answer over what the process says about itself, so that
 * each rule is testable on any OS.
 */
export function relaunchVeto({
  isMainThread: main,
  platform,
  env,
  execArgv,
  node,
  entry,
  compiled,
  late,
}) {
  if (!main) return 'not the main thread';
  if (platform !== 'darwin') return 'not macOS';
  if (env.REACT_X11_THREADED === '0') return 'REACT_X11_THREADED=0';
  if (env.REACT_X11_BACKEND && env.REACT_X11_BACKEND !== 'cocoa') {
    return `REACT_X11_BACKEND=${env.REACT_X11_BACKEND}`;
  }
  // A `<Frame>` pane (REACT_X11_FRAME is what the host sets on the fork)
  // has no AppKit for the main thread to keep — its pixels reach the host
  // through shared IOSurfaces (src/cocoa/panewindow.js) — and its entry
  // talks to the host over the IPC channel fork() sets up, which is the
  // main thread's: on a worker there is no `process.send`, and the pane
  // exited as it started (src/frame/child.js).
  if (env.REACT_X11_FRAME === '1') return 'a <Frame> pane';
  // a REPL, `node -e`, or an entry that is not a file a worker can load
  if (!entry) return 'no entry script';
  // a single executable carries its entry inside the binary, where a worker
  // cannot load it from (docs/packaging.md)
  if (compiled) return 'a single executable';
  // a test runner's file is a test, not an app: node --test, bun test,
  // vitest, jest
  if (
    env.NODE_TEST_CONTEXT ||
    env.VITEST ||
    env.JEST_WORKER_ID ||
    env.NODE_ENV === 'test'
  ) {
    return 'a test runner';
  }
  // Imported after the app started running: by an `import()` from a timer,
  // say, or one the entry's body awaits. Relaunching would run again, on
  // the worker, everything the entry has already done on this thread.
  if (late) return 'imported after the app started running';
  // Started under an ES module loader, before Node 24. The worker gets the
  // loader's flags, and whether its hooks follow is the loader's to say:
  // tsx, the one an app is likeliest to run under, keeps them to the main
  // thread on Node 20 and 22 — before 22.22.3, by tsx 4.23's own check —
  // and a worker without them stops on the entry's first .jsx or .ts module
  // (measured, 20.20 and 22.16). No loader can be asked before the move, so
  // any `--import` or `--loader` counts. From 24 an app under one moves,
  // and tsx follows it there from 4.21.1 on 24.11.1 (an older one does not,
  // docs/macos.md); `react-x11/cocoa-main` moves one on 20 or 22 whose
  // loader follows.
  if (node && node < 24 && startedUnderLoader(execArgv, env.NODE_OPTIONS)) {
    return 'an ES module loader before Node 24';
  }
  return null;
}

/** Whether node's flags, its own or NODE_OPTIONS', name an ES module loader. */
function startedUnderLoader(execArgv = [], nodeOptions = '') {
  return [...execArgv, ...nodeOptions.split(/\s+/)].some((flag) =>
    LOADER_FLAG.test(flag),
  );
}

/** What `relaunchVeto` reads, from this process. */
export function describeProcess(moduleUrl) {
  const bun = globalThis.Bun;
  const entry = bun ? bun.main : process.argv[1];
  return {
    isMainThread,
    platform: process.platform,
    env: process.env,
    execArgv: process.execArgv,
    // Node's major version; Bun answers with one of its own choosing, and a
    // web page's `process` (the playground's) names no node at all — read
    // here before any veto, so a throw would end every import of react-x11
    node: bun ? null : Number(process.versions?.node?.split('.')[0]) || null,
    entry: typeof entry === 'string' && fs.existsSync(entry) ? entry : null,
    compiled: compiledExecutable(bun),
    late: startedRunning(bun, moduleUrl, entry),
  };
}

function compiledExecutable(bun) {
  // `bun build --compile` serves its modules from a virtual filesystem
  if (bun) return /^\/\$bunfs\/|~BUN/.test(String(bun.main));
  try {
    return createRequire(process.execPath)('node:sea').isSea();
  } catch {
    return false;
  }
}

/**
 * Whether the entry's own code has started: whether this import is one the
 * app made after its start, rather than part of it.
 *
 * Node tells by where the import is evaluated from. It starts an app from
 * two modules of its own (`ENTRY_POINT`): a CommonJS entry, and every
 * `require()` of its first run and of a `--require` preload, evaluate under
 * them synchronously, and an ES module entry's graph — static imports, an
 * `--import` preload's — from an async function there, which V8 keeps on
 * the stack as an async frame. An `import()` is evaluated by a job of its
 * own, whose stack ends in the module loader, or in the app's own code when
 * that awaits it: an `await import()` in the entry's body, an async
 * function of the app's. Measured on Node 20.20, 22.16, 23.2, 24.12, 25.4
 * and 26.0, static imports nested and behind a module with a top-level
 * await, and under tsx, `--experimental-loader`, source maps and a stack
 * trace limit of 0. A Node that moved those modules would read every
 * import as late, which keeps the app where it is rather than running it
 * twice; test/cocoa-relaunch.test.js would say so on any OS.
 *
 * From Node 26.14 ES modules on the main thread are evaluated synchronously,
 * and under `--import` the frames above are gone: a static import, a
 * preload's and an early `import()` leave the same stack. There, before the
 * loop has turned, the sources are asked instead (`startsAsAnImport`).
 *
 * `performance.nodeTiming.loopStart`, -1 until the event loop turns, is the
 * public signal and is wrong both ways: Node 20 and 22 turn the loop while
 * they load an ES module entry, so no such entry moved there, and Node 24
 * and later evaluate an `import()` the entry makes before the loop's first
 * turn, so an app that made one moved and ran its entry twice.
 *
 * Bun reports no loop there, its `nodeTiming` a stand-in at 1 once
 * `node:perf_hooks` is loaded, and leaves no frame below a module it
 * evaluates, so it is read its own way (`bunStartedRunning`).
 */
function startedRunning(bun, moduleUrl, entry) {
  if (!bun) {
    const fromStart = evaluatedFromEntryPoint();
    if (fromStart !== false) return !fromStart;
    try {
      return !startsAsAnImport(entry);
    } catch {
      return true;
    }
  }
  try {
    return bunStartedRunning(bun, moduleUrl, entry);
  } catch {
    return false;
  }
}

/**
 * Whether this stack, async frames and all, comes from `ENTRY_POINT`, or
 * null where it cannot be read.
 */
function evaluatedFromEntryPoint() {
  const sites = callSites();
  if (!sites) return null;
  for (const site of sites) {
    const file = site.getFileName() ?? '';
    if (ENTRY_POINT.has(file)) return true;
    // the app's own code awaits this import, so it has run already
    if (site.isAsync() && !file.startsWith('node:')) return false;
  }
  return false;
}

/**
 * Whether the sources say this import is part of the app's start, for a
 * stack that no longer does: the process was started with `--import`, the
 * loop has not turned, and the entry or a preload reaches react-x11 by
 * static imports, which are all evaluated before the entry's body runs.
 */
function startsAsAnImport(entry) {
  if (!entry || performance.nodeTiming.loopStart >= 0) return false;
  const preloads = preloadFiles(process.execArgv, process.env.NODE_OPTIONS);
  if (preloads === null) return false;
  // a CommonJS bundle has no import.meta.url, and throws: late
  const own = fileURLToPath(import.meta.url);
  const src = path.dirname(path.dirname(own));
  return staticallyImports(
    [entry, ...preloads],
    new Set([own, path.join(src, 'bootstrap.js'), path.join(src, 'index.js')]),
  );
}

/**
 * The files `--import` names in node's flags and NODE_OPTIONS, or null where
 * there is no `--import` at all. A package's name is left out.
 */
function preloadFiles(execArgv, nodeOptions = '') {
  const flags = [...nodeOptions.split(/\s+/), ...execArgv];
  const files = [];
  let seen = false;
  for (let i = 0; i < flags.length; i++) {
    const match = /^--import(?:=(.*))?$/.exec(flags[i]);
    if (!match) continue;
    seen = true;
    const value = match[1] ?? flags[++i] ?? '';
    if (value.startsWith('file:')) files.push(fileURLToPath(value));
    else if (/^(\.{1,2})?\//.test(value)) files.push(path.resolve(value));
  }
  return seen ? files : null;
}

// A static `import` or `export … from` at the start of a line, and what it
// names. `import type` names nothing at run time.
const STATIC_IMPORT =
  /^[ \t]*(?:import|export(?=[\s\w$,*{}]*?\bfrom\b))(?![ \t]+type\b)(?:[\s\w$,*{}]*?\bfrom)?[ \t]*['"]([^'"\n]+)['"]/gm;

// the extensions a specifier may leave off under a loader, and the sources
// a `.js` one may stand for
const EXTENSIONS = ['.js', '.mjs', '.jsx', '.ts', '.tsx'];
const MAX_SCANNED = 200;

/**
 * Whether any of `roots` reaches react-x11 by static imports: by its name,
 * or by one of `targets`, its own files. Follows relative and `file:`
 * specifiers, and no package's. What it cannot read it passes over, so it
 * can miss an import, which keeps the app on this thread.
 */
export function staticallyImports(roots, targets) {
  const queue = [...roots];
  const seen = new Set();
  while (queue.length && seen.size < MAX_SCANNED) {
    const file = queue.shift();
    if (targets.has(file)) return true;
    if (seen.has(file)) continue;
    seen.add(file);
    let source;
    try {
      source = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const code = source.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '');
    for (const [, specifier] of code.matchAll(STATIC_IMPORT)) {
      if (specifier === 'react-x11') return true;
      const found = sourceFile(specifier, file);
      if (found) queue.push(found);
    }
  }
  return false;
}

/** The file a relative or `file:` specifier in `from` names, if any. */
function sourceFile(specifier, from) {
  let named;
  if (specifier.startsWith('file:')) named = fileURLToPath(specifier);
  else if (/^\.{0,2}\//.test(specifier)) {
    named = path.resolve(path.dirname(from), specifier);
  } else return null;
  const stem = named.replace(/\.[mc]?js$/, '');
  const candidates = [
    named,
    ...EXTENSIONS.map((extension) => stem + extension),
    ...EXTENSIONS.map((extension) => path.join(named, `index${extension}`)),
  ];
  return (
    candidates.find((file) =>
      fs.statSync(file, { throwIfNoEntry: false })?.isFile(),
    ) ?? null
  );
}

/**
 * `startedRunning` in Bun, read from three things it shows of the entry's
 * run (each measured, Bun 1.4).
 *
 * Its module registry. Bun runs the entry from a module it writes itself,
 * `bun:main`, which imports it, and `require.cache` lists an ES module once
 * it has been evaluated: `bun:main` is there once the entry has finished,
 * top-level awaits and all, and an import made after that is late. Before
 * then the entry's own record says nothing either way. Bun marks a CommonJS
 * module `loaded` before its body runs, which read as late from a CommonJS
 * entry's first line, so it never moved; and an ES module has no record
 * until it is evaluated, which read as not started for an entry awaiting
 * its `import()` of react-x11, so it moved and ran a second time on the
 * worker.
 *
 * The stack. Bun's loader evaluates an ES module's imports with no frame
 * below the module, so a frame below react-x11 is code that loaded it
 * synchronously. A CommonJS entry is in `require.cache` from its first line,
 * and on its first run its own wrapper is the outermost frame. Bun runs the
 * nextTicks and microtasks that first run queues before it evaluates
 * `bun:main`: a callback there in another module reads as late, and one in
 * the entry itself as its first run, unless in strict code it ends by
 * returning its `require()`, which JavaScriptCore makes a tail call that
 * leaves it no frame. For an ES module entry, a frame below react-x11 is a
 * CommonJS module the entry imports, on its first run, or a `require()` in
 * a module's body, and a bundle carries react-x11 inside the entry itself:
 * each of them the start.
 *
 * The entry's static imports. An ES module's body runs once every module it
 * imports statically has been evaluated: while one has not, the entry has
 * not run a line and react-x11 is part of its graph, an `import()` that one
 * of those modules awaits included; once all have, the entry's body is
 * running or waiting on a top-level await, and asked for react-x11 itself.
 * Read with Bun's own scanner and resolver, and what they cannot answer
 * throws, which reads as the start.
 */
function bunStartedRunning(bun, moduleUrl, entry) {
  const cache = createRequire(entry).cache;
  // the entry has finished
  if (BUN_MAIN in cache) return true;
  const outer = outermostFile();
  // a CommonJS entry: late unless on its first run
  if (entry in cache) return outer !== undefined && outer !== entry;
  let own = null;
  try {
    own = fileURLToPath(moduleUrl);
  } catch {
    // a CommonJS bundle has no import.meta.url
  }
  // react-x11 inside the entry, or loaded by code below it on the stack
  if (own === entry || (outer !== undefined && outer !== own)) return false;
  // reached by an import: late once the entry's body has started
  const { imports } = new bun.Transpiler({
    loader: SCAN_LOADER[path.extname(entry)] ?? 'jsx',
  }).scan(fs.readFileSync(entry, 'utf8'));
  const dir = path.dirname(entry);
  return imports.every(
    ({ kind, path: specifier }) =>
      kind !== 'import-statement' || bun.resolveSync(specifier, dir) in cache,
  );
}

/**
 * The file of the outermost frame on this stack that is not native code,
 * or undefined where the stack cannot be read.
 */
function outermostFile() {
  const sites = callSites();
  if (!sites) return undefined;
  for (let i = sites.length - 1; i >= 0; i--) {
    if (!sites[i].isNative()) return sites[i].getFileName() ?? undefined;
  }
  return undefined;
}

/**
 * This stack as call sites, every frame of it, or null where it cannot be
 * read as call sites — an `Error` the app has frozen, say. Raises the stack
 * trace limit and sets a formatter for as long as it takes, and puts back
 * the app's own.
 */
function callSites() {
  const { prepareStackTrace, stackTraceLimit } = Error;
  let sites;
  try {
    // Reflect.set: an Error the app has frozen is not a reason to throw
    // from its import of react-x11
    Reflect.set(Error, 'stackTraceLimit', Infinity);
    Reflect.set(Error, 'prepareStackTrace', (_, frames) => frames);
    const held = {};
    Error.captureStackTrace(held);
    sites = held.stack;
  } finally {
    Reflect.set(Error, 'prepareStackTrace', prepareStackTrace);
    Reflect.set(Error, 'stackTraceLimit', stackTraceLimit);
  }
  return Array.isArray(sites) ? sites : null;
}

/**
 * The import-time move (src/bootstrap.js): relaunch when nothing vetoes it
 * and a bridge that can run AppKit's loop is installed. Returns why it did
 * not, for anyone asking; when it does, it does not return.
 */
export function relaunchOnImport(moduleUrl) {
  const facts = describeProcess(moduleUrl);
  const veto = relaunchVeto(facts);
  if (veto) return veto;
  let native;
  try {
    native = loadNative();
  } catch {
    // no bridge: `createRoot` falls back to X11 the way it always has
    return 'no cocoa bridge';
  }
  if (typeof native.runMain !== 'function') return 'the bridge has no runMain';
  return relaunch(facts.entry, native);
}

/**
 * The worker's side, set up the moment it imports react-x11, on top of
 * `WORKER_START`, which has said how the worker ends and printed what
 * crashed it since its first line: after it the app cannot tell it is on a
 * worker, short of asking — its logs reach the terminal, `process.exit`
 * ends the process, and a Ctrl-C reaches its `process.on('SIGINT')`
 * (src/cocoa/threaded.js). What the app imports before react-x11 runs
 * before this, so a module that logs as it loads should come after it.
 */
export function bootstrapWorker(state) {
  if (globalThis[BOOTED]) return;
  globalThis[BOOTED] = true;
  const native = loadNative();
  installStdio();
  bindRelaunchState(state);
  routeExit(native);
  openThreadedChannel(native).subscribe(forwardSignals());
}

/**
 * Start the app's entry on a worker and park this thread — waiting, then
 * in AppKit's run once the worker asks for it — until the app is done.
 * Never returns.
 */
export function relaunch(entry, native) {
  const state = new Int32Array(new SharedArrayBuffer(8));
  // The worker runs the app's own entry, so nothing has to ship beside it —
  // a bundle (docs/packaging.md, tier 2) is one file, and a worker entry of
  // the package's own would be a second one the bundler never emits. The
  // worker sets itself up when it imports react-x11 (`bootstrapWorker`,
  // src/bootstrap.js), recognising the shared state in its workerData, and
  // runs `WORKER_START` before anything else, so that it can end the
  // process even if it never gets that far.
  //
  // Node starts the worker on those lines, as `eval` code that then runs
  // the entry the way Node runs a worker's file: `process.argv[1]` set to
  // it, and `Module.runMain`, which runs the `--import` loaders first and
  // makes the entry the main module, `require.main` and `import.meta.main`
  // as before. An `import()` of the entry does neither, and an eval worker
  // runs no `--import` of its own (measured, Node 20–26). Bun's eval worker
  // loses both a failure of the entry and `require.main` (measured, Bun
  // 1.4), so there the entry stays the worker's own and the lines go in as
  // its preload, base64-encoded: percent-encoded, Bun skipped them without
  // an error.
  //
  // No `execArgv`: a Worker given none inherits the node flags the process
  // started with, and among them a loader like `--import tsx`, which is what
  // lets the worker load a .jsx entry at all. Handed `process.execArgv`
  // instead, it refuses the whole list over one V8 or process-wide flag —
  // `--expose-gc`, `--max-old-space-size`, `--title` — which the worker
  // would have had anyway, since those hold for every thread: it gets `gc`
  // either way (measured, Node 20–26; Bun treats the two the same).
  const options = {
    argv: process.argv.slice(2),
    env: SHARE_ENV,
    workerData: { reactX11State: state.buffer },
  };
  const start = `${WORKER_START}(process, globalThis);\n`;
  if (globalThis.Bun) {
    const source = Buffer.from(start).toString('base64');
    new Worker(entry, {
      ...options,
      preload: [`data:text/javascript;base64,${source}`],
    });
  } else {
    new Worker(
      `${start}process.argv[1] = ${JSON.stringify(entry)};\n` +
        "process.getBuiltinModule('node:module').runMain(process.argv[1]);\n",
      { ...options, eval: true },
    );
  }
  for (;;) {
    Atomics.wait(state, 0, RELAUNCH.WAITING);
    const now = Atomics.load(state, 0);
    if (now === RELAUNCH.APPKIT) break;
    if (now === RELAUNCH.ENDED) process.exit(Atomics.load(state, 1));
  }
  native.initApp();
  const code = native.runMain();
  // Back from AppKit: the app asked to exit — its `process.exit`, a crash,
  // a signal nobody listened for — and `code` is what it asked for, or the
  // worker ended without asking. Its exit handlers may still be running;
  // the worker says when they are done.
  Atomics.wait(state, 0, RELAUNCH.APPKIT, WORKER_END_MS);
  const ended = Atomics.load(state, 0) === RELAUNCH.ENDED;
  process.exit(code ?? (ended ? Atomics.load(state, 1) : 0));
}
