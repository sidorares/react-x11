// Source locations and the editor that opens them: reading a stack trace
// into frames, telling the frames of an app's own code from React's and this
// renderer's, and handing a file and line to the developer's editor. Shared by
// click-to-component (an Alt+Click on an element) and `react-x11 dev`'s error
// window (a click on a frame), so the two open the same editor the same way.
// A leaf: nothing here reaches the renderer or React DevTools.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// V8 prefixes a frame resumed from an `await` with `async`: `at async fn
// (file:...)`, and — when the function has no name, the top level of a module
// among them — `at async file:...` with no parentheses at all. The prefix is
// read as its own token, so it lands in neither the name nor the file: as
// part of the file it made `async file:///…` a path no URL parser accepts
// and no editor opens, and kept a frame of this renderer from being known
// as internal.
export const STACK_FRAME =
  /^\s*at\s+(?:async\s+)?(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?\s*$/;

// The frames to walk past before the JSX call site itself: React captures
// the Error inside `jsxDEV`/`createElement`, and an element created by this
// renderer (or by node internals) is never what a click means. `SELF_DIR` is
// whichever copy of react-x11 is running — the repo's own `src/` for the
// examples and tests, an installed `node_modules/react-x11/src` for an app.
//
// Everything *else* in `node_modules` is deliberately not skipped here: a
// frame inside an installed package is a real call site, it is just not one
// in the application's source, and telling the two apart is what lets
// `resolveOwnedLocation` climb to the owner that is. Skipping every
// `node_modules` frame instead would walk straight past the library
// component and land on whatever application frame happens to be deeper in
// the render stack — usually the `render()` call at startup, which looks
// like an answer and isn't.
//
// React DevTools is in the list for the same reason: under `react-x11 dev
// --devtools` its backend wraps the reconciler's `scheduleRefresh`, so every
// error a hot reload brings out has its wrapper on the stack below React's
// frames — and it was the one frame left to show, which put a line of
// react-devtools-core in front of someone whose component returned `{}`.
const REACT_RUNTIME =
  /[\\/]node_modules[\\/](react|react-dom|react-reconciler|react-refresh|react-devtools-core|react-devtools-shared|scheduler)[\\/]/;
const SELF_DIR = dirname(fileURLToPath(import.meta.url)) + sep;

export function isInternalFrame(file) {
  return (
    file.startsWith('node:') ||
    file === '<anonymous>' ||
    file.startsWith(SELF_DIR) ||
    REACT_RUNTIME.test(file)
  );
}

// The reconciler's own frames — the work loop, not `react`'s hooks or this
// renderer's host config, which a component calls into and which throw with
// the component's frame right under them.
const RECONCILER =
  /[\\/]node_modules[\\/](react-dom|react-reconciler|scheduler)[\\/]/;

// GUI editors: navigate their registered URI scheme (same idea as
// https://github.com/sidorares/show-component, minus the browser) instead of
// spawning their CLI shim. The CLI wrapper (e.g. `cursor -g ...`) round-trips
// through a shell script that re-detects and re-execs the real app, which is
// visibly slower than the OS handing the URL straight to the already-running
// instance via Launch Services (macOS) / xdg-open (Linux).
const EDITOR_SCHEMES = {
  cursor: 'cursor',
  code: 'vscode',
  vscode: 'vscode',
  'code-insiders': 'vscode-insiders',
  'vscode-insiders': 'vscode-insiders',
  windsurf: 'windsurf',
};

// Terminal editors have no URI scheme to navigate — spawn them directly.
const EDITOR_CLI = {
  vim: (file, line, column) => [
    'vim',
    [`+call cursor(${line},${column})`, file],
  ],
  nvim: (file, line, column) => [
    'nvim',
    [`+call cursor(${line},${column})`, file],
  ],
};

const OPEN_URI_COMMAND = process.platform === 'darwin' ? 'open' : 'xdg-open';

/**
 * Opens `url` in the desktop's handler for it — a page in the browser — the
 * way an editor URI is opened. Nothing waits on it and nothing reports: a
 * link that opens nothing is visible to the person who clicked it.
 */
export function openUrl(url) {
  const child = spawn(OPEN_URI_COMMAND, [url], {
    detached: true,
    stdio: 'ignore',
  });
  child.on('error', () => {});
  child.unref();
}

function editorUri(scheme, file, line, column) {
  return `${scheme}://file${encodeURI(file)}:${line}:${column}`;
}

export function openInEditor({ file, line, column }) {
  const name = editorName();
  if (!name) {
    console.warn(
      `react-x11: no editor to open ${file}:${line} in — none was found ` +
        '(no Cursor, Windsurf or VS Code installed or on PATH, and no hint in ' +
        '$VISUAL/$EDITOR). Set REACT_X11_EDITOR to the editor you use: ' +
        'cursor, code, code-insiders, windsurf, vim, nvim, or any registered URI scheme.',
    );
    return;
  }
  let bin, args;
  if (EDITOR_CLI[name]) {
    [bin, args] = EDITOR_CLI[name](file, line, column);
  } else {
    // an unrecognized name is assumed to be a URI scheme itself, so any
    // editor that registers one works without a matching entry above
    const scheme = EDITOR_SCHEMES[name] || name;
    bin = OPEN_URI_COMMAND;
    args = [editorUri(scheme, file, line, column)];
  }
  // stderr is kept (rather than the whole stdio ignored) for one reason:
  // `open`/`xdg-open` exit non-zero and print *there* when nothing claims
  // the scheme — an editor that isn't installed, or one whose URL handler
  // was never registered. Swallowing that is what makes click-to-component
  // look like it only logs: the location resolves, the console line prints,
  // and the editor silently never opens.
  const child = spawn(bin, args, {
    detached: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  // ...and unref'd, so keeping it does not keep the process alive: a pipe is
  // a ref'd handle, and an editor that outlives the app it was launched from
  // is the normal case, not a reason to hold the event loop open.
  child.stderr.unref();
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  child.on('error', (err) => {
    console.warn(
      `react-x11: could not launch "${bin}" to open ${file}:${line} (${err.code ?? err.message}). ` +
        'Set REACT_X11_EDITOR to your editor CLI (cursor, code, code-insiders, windsurf, vim, nvim).',
    );
  });
  child.on('exit', (code) => {
    if (!code) return;
    console.warn(
      `react-x11: opening ${file}:${line} — \`${bin} ${args.join(' ')}\` exited ${code}. ` +
        (stderr.trim() ? `${stderr.trim()} ` : '') +
        `Set REACT_X11_EDITOR to the editor you actually use (currently "${name}"; ` +
        'cursor, code, code-insiders, windsurf, vim, nvim, or any registered URI scheme).',
    );
  });
  child.unref();
}

/**
 * The editor `openInEditor` opens: `REACT_X11_EDITOR`, else the one
 * `detectEditor` finds, else `null` — nothing that could open a line.
 */
export function editorName() {
  if (process.env.REACT_X11_EDITOR) return process.env.REACT_X11_EDITOR;
  detected ??= { name: detectEditor() };
  return detected.name;
}
let detected = null;

// The GUI editors detection knows, with where each one lives when it is
// installed: the app bundle on macOS (where the CLI shim is an optional
// extra the user may never have added to PATH) and the CLI on PATH
// everywhere else. Listed in the order a tie is broken in — someone with
// both Cursor or Windsurf and VS Code installed went out of their way to
// install the fork, so the fork is the likelier daily editor.
const KNOWN_EDITORS = [
  { name: 'cursor', app: 'Cursor.app', bin: 'cursor' },
  { name: 'windsurf', app: 'Windsurf.app', bin: 'windsurf' },
  { name: 'code', app: 'Visual Studio Code.app', bin: 'code' },
  {
    name: 'code-insiders',
    app: 'Visual Studio Code - Insiders.app',
    bin: 'code-insiders',
  },
];

// The macOS bundle ids Launch Services leaves in `__CFBundleIdentifier` for
// everything started from an app — so a process run in an editor's own
// terminal knows which editor that is, with no guessing.
const BUNDLE_IDS = {
  'com.todesktop.230313mzl4w4u92': 'cursor',
  'com.exafunction.windsurf': 'windsurf',
  'com.microsoft.VSCode': 'code',
  'com.microsoft.VSCodeInsiders': 'code-insiders',
};

/**
 * Which editor to open a line in when REACT_X11_EDITOR names none. Asked in
 * the order of how sure each answer is:
 *
 * 1. **The editor this was started from.** A terminal inside VS Code or one
 *    of its forks says so — `TERM_PROGRAM=vscode`, which all of them set, and
 *    paths into the app (`VSCODE_GIT_ASKPASS_NODE` and friends) or the
 *    bundle id on macOS, which tell the forks apart.
 * 2. **`$VISUAL`, then `$EDITOR`**, when it names an editor this knows how
 *    to open a line in: the developer's own standing answer.
 * 3. **An installed GUI editor**, in `KNOWN_EDITORS` order.
 *
 * `null` when all three come up empty: no default would open anything then,
 * and saying so beats a URL nothing claims (which is what a fixed `cursor`
 * default did on any machine without Cursor). The answer is cached by
 * `editorName`, so this runs once, on the first click or error window.
 */
export function detectEditor({
  env = process.env,
  platform = process.platform,
  exists = existsSync,
  home = homedir(),
} = {}) {
  const host = fromHostEditor(env);
  if (host) return host;

  for (const value of [env.VISUAL, env.EDITOR]) {
    const name = fromCommand(value);
    if (name) return name;
  }

  const appDirs =
    platform === 'darwin' ? ['/Applications', join(home, 'Applications')] : [];
  const pathDirs = (env.PATH || '').split(delimiter).filter(Boolean);
  const exts = platform === 'win32' ? ['.cmd', '.exe', ''] : [''];
  for (const editor of KNOWN_EDITORS) {
    if (appDirs.some((dir) => exists(join(dir, editor.app)))) {
      return editor.name;
    }
    if (
      pathDirs.some((dir) =>
        exts.some((ext) => exists(join(dir, editor.bin + ext))),
      )
    ) {
      return editor.name;
    }
  }
  return null;
}

function fromHostEditor(env) {
  const bundle = BUNDLE_IDS[env.__CFBundleIdentifier];
  if (bundle) return bundle;
  if (env.TERM_PROGRAM !== 'vscode') return null;
  // every fork sets TERM_PROGRAM=vscode; the paths it hands its terminal
  // point into its own install, which is where the fork's name is
  const where = [
    env.VSCODE_GIT_ASKPASS_NODE,
    env.VSCODE_GIT_ASKPASS_MAIN,
    env.VSCODE_IPC_HOOK_CLI,
    env.GIT_ASKPASS,
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  if (where.includes('cursor')) return 'cursor';
  if (where.includes('windsurf')) return 'windsurf';
  if (where.includes('insiders')) return 'code-insiders';
  return 'code';
}

// `$EDITOR` is a command line — `code --wait`, `/usr/local/bin/nvim` — so
// its program's base name is what is matched. One this module cannot open a
// line in (`nano`, `emacs`) is passed over rather than guessed at.
function fromCommand(value) {
  const program = String(value ?? '')
    .trim()
    .split(/\s+/)[0];
  if (!program) return null;
  const name = basename(program).replace(/\.(exe|cmd)$/i, '');
  return EDITOR_CLI[name] || EDITOR_SCHEMES[name] ? name : null;
}

/**
 * Where `fn` is declared — `{ file, line, column }`, 1-based — or null.
 * For an error with no frame of the app's own on its stack, which happens
 * whenever React, not the app, is running when the throw comes: a component
 * that returns a bare string is called and done before React makes the
 * text it refuses. V8 knows where every function starts
 * (`[[FunctionLocation]]`), and an in-process inspector session asks it
 * synchronously; the script's URL comes from the `scriptParsed` replay that
 * enabling the debugger sends, and the debugger goes straight off again.
 * That replay costs a few ms in a large app, so this is for an error
 * window, not a hot path. Null wherever any of it is missing — no
 * inspector (another runtime), a native or bound function, a script with
 * no file.
 */
export function functionLocation(fn) {
  if (typeof fn !== 'function') return null;
  // the window describes its error more than once (the log line, each
  // render of the window), and the replay is the slow part
  if (located.has(fn)) return located.get(fn);
  const at = locate(fn);
  located.set(fn, at);
  return at;
}
const located = new WeakMap();

function locate(fn) {
  const inspector = process.getBuiltinModule?.('node:inspector');
  if (!inspector?.Session) return null;
  const session = new inspector.Session();
  const key = `__reactX11Locate${Math.random().toString(36).slice(2)}`;
  try {
    session.connect();
    globalThis[key] = fn;
    let objectId = null;
    session.post(
      'Runtime.evaluate',
      { expression: `globalThis[${JSON.stringify(key)}]` },
      (err, reply) => {
        objectId = reply?.result?.objectId ?? null;
      },
    );
    if (!objectId) return null;
    let at = null;
    session.post(
      'Runtime.getProperties',
      { objectId, ownProperties: true },
      (err, reply) => {
        at =
          reply?.internalProperties?.find(
            (p) => p.name === '[[FunctionLocation]]',
          )?.value?.value ?? null;
      },
    );
    if (!at) return null;
    let url = null;
    session.on('Debugger.scriptParsed', ({ params }) => {
      if (params.scriptId === at.scriptId) url = params.url;
    });
    session.post('Debugger.enable', () => {});
    session.post('Debugger.disable', () => {});
    if (!url?.startsWith('file:')) return null;
    // V8's position is in the code it ran: a compiled module's, which the
    // hot loader prefixes with lines of its own. Its source map, which
    // stack traces are read through too, takes it back to the file.
    const map = process.getBuiltinModule?.('node:module')?.findSourceMap?.(url);
    const entry = map?.findEntry?.(at.lineNumber, at.columnNumber);
    const mapped = entry && 'originalLine' in entry;
    // a hot module's URL carries the loader's version query
    const parsed = new URL(
      mapped && entry.originalSource ? entry.originalSource : url,
    );
    parsed.search = '';
    parsed.hash = '';
    return {
      file: fileURLToPath(parsed),
      line: (mapped ? entry.originalLine : at.lineNumber) + 1,
      column: (mapped ? entry.originalColumn : at.columnNumber) + 1,
    };
  } catch {
    return null;
  } finally {
    delete globalThis[key];
    try {
      session.disconnect();
    } catch {
      // never connected
    }
  }
}

/**
 * A stack trace's frames, in order: where each one is, what it is called, and
 * whether it is React's, Node's or this renderer's own (`internal`) or inside
 * an installed package (`installed`). Lines that are not frames — the message,
 * a `[cause]` — are not in the list.
 */
export function stackFrames(stack) {
  const frames = [];
  for (const text of String(stack ?? '').split('\n')) {
    const match = text.match(STACK_FRAME);
    if (!match) continue;
    const [, functionName, rawFile, lineStr, columnStr] = match;
    const file = rawFile.startsWith('file://')
      ? fileURLToPath(rawFile)
      : rawFile;
    frames.push({
      functionName: functionName ?? null,
      file,
      line: Number(lineStr),
      column: Number(columnStr),
      internal: isInternalFrame(file),
      // the work loop: what is below it called into React, and what is
      // above it is what React was running
      reconciler: RECONCILER.test(file),
      installed: file.includes(`${sep}node_modules${sep}`),
    });
  }
  return frames;
}
