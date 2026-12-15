// `react-x11 dev <file>` — hot reload with nothing to set up.
//
// What `node --import react-x11/refresh/register main.jsx` leaves to the app,
// this does itself, and each piece is here because the --import route gets it
// wrong without one:
//
//  - **It is the entry.** The file named on a command line is the one module
//    hot-module-replacement never watches — it starts watching a module when
//    another module imports it — so under --import an app in one file never
//    reloads, and nothing says so. Here this module imports the file, which
//    makes it an ordinary hot module: one file, and saving it reloads it.
//  - **It mounts the file's default export**, so the file has no createRoot
//    and no named-import rule to learn before its first save. A file that
//    mounts a root of its own while it is imported runs as it is, the way the
//    --import route runs it.
//  - **It supplies a `<window>` when the tree has none.** Whether a tree has
//    one cannot be read off the export — a component returns another
//    component, or a window only once a state settles — but the renderer
//    knows the moment it matters: a drawn element at the root throws
//    NOT_IN_WINDOW before anything commits. So the component is mounted as it
//    is, and on that error mounted again inside a window of ours, with nothing
//    lost: the failed render committed nothing. Decided again on every reload,
//    both ways, so the first answer does not outlive the code that gave it.
//  - **It says so when the app renders nothing.** A default export that
//    returns `null` or `undefined` throws nothing and commits nothing: no
//    window, no error, and a terminal saying the app is running. A second
//    after the mount, and after every reload, a tree with nothing of the
//    app's in it gets a window of its own saying which component, where, and
//    why (./emptywindow.js). Closing it keeps the app running — a tray app
//    has no window on purpose — and it goes by itself once the app renders.
//  - **It asks before it installs the toolchain.** Babel and friends are
//    optional peer dependencies, 7.6 MB that an app's users should not
//    download for a tool only its developers run, so `dev` finds them
//    missing, names them with the versions the loader is written against, and
//    installs them with the project's own package manager when the developer
//    says yes. Without a terminal to ask on it prints the command instead.
//  - **It turns click-to-component on.** Alt+Click (Option+Click on macOS)
//    opens the JSX line an element came from (docs/click-to-component.md):
//    a development tool, and this is the command a developer runs, so it is
//    on unless REACT_X11_CLICK_TO_COMPONENT=0 says otherwise. Set here, in
//    the environment, because that is where the renderer reads it when the
//    first root is made — and where a toolchain restart inherits it from.
//  - **It runs the app under StrictMode.** A development tool, so React's
//    development checks are on: every component renders twice and every
//    effect is set up, cleaned up and set up again on mount, and DevTools
//    marks nothing as outside StrictMode. Set on the root rather than as a
//    `<StrictMode>` around the app, since the component this mounts is the
//    top of the tree and would stay outside any element of its own — through
//    REACT_X11_STRICT_MODE, like click-to-component below and for the same
//    reasons, so a file that mounts its own root is strict too unless it
//    says `strictMode: false`. `--no-strict`, or REACT_X11_STRICT_MODE=0,
//    turns it off.
//  - **It connects to React DevTools** whenever `npx react-devtools` is
//    running, before or after the app started, the way a browser with the
//    extension does: on by default where react-devtools-core is installed,
//    unless REACT_X11_DEVTOOLS=0. Where it is not, and a DevTools UI is
//    listening at start, it says what to install. Prepared before React
//    Refresh loads, because Refresh installs a stub hook where it finds none,
//    and the backend installs none where it finds one.
//  - **It runs the project's react-x11.** A second copy of the renderer is a
//    second React root nobody refreshes, so a global or npx-cached
//    `react-x11` hands over to the copy the file itself imports.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import * as nodeModule from 'node:module';
import { connect } from 'node:net';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect } from 'node:util';
import { THEME_SCOPE } from '../nodes/kinds.js';
import { HOT_EXTENSIONS } from '../refresh/extensions.js';

const OWN_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OWN_PACKAGE = JSON.parse(
  readFileSync(join(OWN_ROOT, 'package.json'), 'utf8'),
);

/**
 * What the dev window is when the tree brings none. No size: a `<window>`
 * without one is sized from its content, which is the honest frame for a
 * component shown alone, and the floor only keeps a lone button's window big
 * enough to find and grab.
 */
const DEV_WINDOW = { minWidth: 320, minHeight: 200 };
const DEV_WINDOW_KEY = 'react-x11-dev-window';

/** A mistake the developer can fix from the message: printed bare. */
export class DevError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DevError';
  }
}

/**
 * Run `file` with hot reload. Resolves once the app is mounted; the process
 * then lives as long as the app's connection does.
 *
 * `options.args` is what the app sees after its file in `process.argv`, as
 * under `node file.jsx …args`; `options.devtools` opens the React DevTools
 * window (`--devtools`, ./devtools.js); `options.strictMode: false` runs it
 * outside StrictMode (`--no-strict`). `createRoot`, `log` and
 * `openDevTools` are the seams the tests replace: the root is made against
 * their mock app, what this prints is what they read, and no Electron
 * starts.
 */
export async function runDev(file, options = {}) {
  const {
    args = [],
    devtools = false,
    // undefined: REACT_X11_STRICT_MODE decides, and on where it is unset
    strictMode,
    createRoot = null,
    log = (line) => console.error(`react-x11 dev: ${line}`),
    openDevTools = null,
    // how long a tree may hold nothing before the window says so: an app
    // that renders once its data loads is not one that renders nothing
    emptyGrace = 1000,
    interactive = Boolean(process.stdin.isTTY && process.stderr.isTTY),
    ask = askOnTerminal,
  } = options;

  const path = resolve(file);
  const rel = (p) => relative(process.cwd(), p) || p;
  const ext = extname(path);
  // the extension first: a file that could not run is not one to offer
  if (!HOT_EXTENSIONS.includes(ext) && !['.js', '.mjs'].includes(ext)) {
    throw new DevError(
      `${rel(path)}: the hot loader compiles ${HOT_EXTENSIONS.join(', ')} ` +
        `files, and runs .js and .mjs as Node does — ` +
        `${ext || 'a file with no extension'} is neither.`,
    );
  }
  if (!existsSync(path)) {
    await offerStarter({ path, shown: rel(path), interactive, ask, log });
  }
  if (devtools && process.env.REACT_X11_DEVTOOLS === '0') {
    throw new DevError(
      '--devtools opens React DevTools for the app to connect to, and ' +
        'REACT_X11_DEVTOOLS=0 turns the connection off. Drop one of the two.',
    );
  }
  if (process.env.NODE_ENV === 'production') {
    throw new DevError(
      "NODE_ENV is 'production', and react-refresh ships a no-op build " +
        'for production, so nothing would reload. Unset NODE_ENV (or set ' +
        "it to 'development') to run react-x11 dev.",
    );
  }
  if (typeof nodeModule.registerHooks !== 'function') {
    throw new DevError(
      'hot reload needs Node.js 22.15 or newer, for module.registerHooks — ' +
        `this is Node ${process.versions.node}. The app itself runs on ` +
        'Node 20.19: `node` (or `npx tsx`) with your own entry file.',
    );
  }

  const theirs = reactX11For(path);
  if (theirs === null) {
    throw new DevError(
      `${rel(path)} cannot import react-x11: it is not installed in the ` +
        'project the file is in. Install it there:\n\n' +
        '  npm install react-x11 react\n',
    );
  }
  if (realpathSync(theirs) !== realpathSync(OWN_ROOT)) {
    const note = handOverNote(theirs, projectDirOf(dirname(path)));
    if (note) log(note);
    await handOver(theirs);
    return null;
  }

  const projectDir = projectDirOf(dirname(path));
  if ((await ensureToolchain({ projectDir, log, devtools })) === 'installed') {
    restart();
    return null;
  }

  process.env.REACT_X11_CLICK_TO_COMPONENT ??= '1';
  // The flag over the environment: it is the newer word of the two.
  if (strictMode === undefined) process.env.REACT_X11_STRICT_MODE ??= '1';
  else process.env.REACT_X11_STRICT_MODE = strictMode ? '1' : '0';
  if (devtools) {
    // ensureToolchain saw to react-devtools-core
    process.env.REACT_X11_DEVTOOLS = '1';
  } else if (process.env.REACT_X11_DEVTOOLS === undefined) {
    if (resolves('react-devtools-core')) {
      process.env.REACT_X11_DEVTOOLS = '1';
    } else {
      suggestDevTools({ projectDir, log });
    }
  }
  if (envFlag(process.env.REACT_X11_DEVTOOLS)) {
    await (await import('../DevToolsIntegration.js')).prepare();
  }
  if (devtools) {
    // Not awaited past the decision: Electron comes up while the app loads,
    // and the backend's retry connects whichever is first.
    const open = openDevTools ?? (await import('./devtools.js')).openDevTools;
    await open({ projectDir, manager: packageManagerFor(projectDir), log });
  }

  // Before anything below loads: a module's source maps are read when it
  // loads, and only once this is on.
  process.setSourceMapsEnabled(true);
  const { onTransform, registerRefresh } = await import('../refresh/loader.js');
  await registerRefresh();
  // The runtime patches React DevTools' global hook and then hands the
  // renderer to it, which has to happen before the first root commits.
  const { default: Refresh } = await import('../refresh/index.js');
  const { default: RefreshRuntime } = await import('react-refresh/runtime');
  const { default: React } = await import('react');
  const ReactX11 = await import('../index.js');
  const { createToolingRoot } = await import('../Reconciler.js');
  const { NOT_IN_WINDOW } = await import('../errors.js');
  const { liveApps } = await import('../trace-registry.js');
  const { ErrorWindow, describeError } = await import('./errorwindow.js');
  const { EmptyWindow, describeEmpty, reasonOf } =
    await import('./emptywindow.js');
  // A save that does not compile is printed by whoever catches it —
  // hot-module-replacement, for a reload, and the bin, for the first import —
  // and printed as itself, that is babel's parser stack and its fields under
  // a message the error window already shows. So it prints as one line, and
  // the code frame. Before the file's own import, which is the first compile.
  onTransform(({ filename, error }) => {
    if (error) printBriefly(error, filename, describeError);
  });
  // Which of dev's own windows a root child is — the one a tree with no
  // `<window>` is put in, told apart by its key so that no component of
  // dev's shows in DevTools or in an error's component chain, or the error
  // or the empty window — or null for one of the app's.
  const devOwner = (node) => {
    for (let fiber = node?._reactFiber; fiber; fiber = fiber.return) {
      if (fiber.key === DEV_WINDOW_KEY) return DEV_WINDOW_KEY;
      if (fiber.type === ErrorWindow || fiber.type === EmptyWindow) {
        return fiber.type;
      }
    }
    return null;
  };

  const RENDERED_BY = Symbol.for('react-x11.renderedBy');
  // A component's function through memo and forwardRef, or null.
  const componentFunction = (type, depth = 0) => {
    if (typeof type === 'function') return type;
    if (type == null || typeof type !== 'object' || depth > 4) return null;
    return componentFunction(type.render ?? type.type, depth + 1);
  };

  // What `node file.jsx …args` would hand the app.
  process.argv = [process.argv[0], path, ...args];

  const appsBefore = liveApps().length;
  const mod = await import(pathToFileURL(path).href);
  const name = rel(path);
  const compiled = HOT_EXTENSIONS.includes(ext);

  // A module reloads in place only when everything it exports is a
  // component (src/refresh/index.js, `moduleReady`); otherwise the edit goes
  // up to its importer, which is this module, and stops there.
  const notComponents = Object.keys(mod).filter(
    (key) => !RefreshRuntime.isLikelyComponentType(mod[key]),
  );
  const boundary = Object.keys(mod).length > 0 && notComponents.length === 0;

  if (liveApps().length > appsBefore) {
    log(
      `${name} mounted a root of its own, so it runs as it is: saving the ` +
        `${HOT_EXTENSIONS.join('/')} modules it imports reloads them, and ${name} itself needs a ` +
        'restart.',
    );
    if (compiled && boundary) {
      log(
        `${name} also exports only components, so saving it re-runs it — ` +
          'and its createRoot call, which opens another window. Leave the ' +
          'mounting to react-x11 dev (delete the createRoot call), or guard ' +
          'it: if (!import.meta.hot) { … }.',
      );
    }
    return null;
  }

  const App = mod.default;
  const componentLike =
    typeof App === 'function' ||
    (typeof App === 'object' && App !== null && '$$typeof' in App);
  if (!componentLike) {
    throw new DevError(
      `${name} has no component as its default export, and mounted no root ` +
        'of its own, so there is nothing to show. Export the component:\n\n' +
        '  export default function App() { … }\n',
    );
  }
  if (!compiled) {
    log(
      `${name} is not compiled by the hot loader (it compiles ` +
        `${HOT_EXTENSIONS.join(', ')} files), so saving it needs a restart; ` +
        `the ${HOT_EXTENSIONS.join('/')} modules it imports reload.`,
    );
  } else if (!boundary) {
    const reasons = [];
    if (notComponents.includes('default')) {
      reasons.push(
        'its default export is not a component to React Refresh, which ' +
          'goes by a capitalized name — export default function App() { … }',
      );
    }
    const others = notComponents.filter((key) => key !== 'default');
    if (others.length > 0) {
      reasons.push(
        `${others.join(', ')} ${others.length === 1 ? 'is' : 'are'} not — ` +
          'move what is not a component to a module of its own',
      );
    }
    log(
      `saving ${name} will not reload it in place: a module does that only ` +
        `when everything it exports is a component, and ${reasons.join('; ')}. ` +
        'Until then, saving it needs a restart.',
    );
  }

  const title = `${basename(path)} — react-x11 dev`;
  let wrapped = false;
  let mixedNoted = false;
  // What the error window shows: a render error took the app's tree down,
  // and the app stays down until the next reload tries it again; a compile
  // error is a save that did not compile, beside an app still running the
  // module's last version. Both at once shows the compile error, which is
  // the newer news.
  let renderFailure = null;
  let compileFailure = null;
  // Set when a reload starts while a render error is showing: that reload is
  // the one to try the app again on. Not the reload that threw — react-refresh
  // calls the reload listeners in the same batch as the render that failed,
  // and retrying there would only throw it a second time.
  let retry = false;
  // The app rendered nothing (see the header): `empty` while the window
  // saying so is up, `emptyDismissed` once the developer closed it, until
  // the app has rendered something.
  let empty = false;
  let emptyDismissed = false;
  let emptyTimer = null;
  let emptyWatch = null;
  let root = null;
  // dev's own windows — the error window, the empty one — in a root beside
  // the app's, on its connection (src/Reconciler.js, `createToolingRoot`):
  // React DevTools never hears of that root, so `ErrorWindow` and its parts
  // are not listed among the app's components, and an error window or the
  // empty one opening or closing leaves the app's tree, and its state, as
  // it was.
  let toolingRoot = null;
  const appTree = () => {
    if (renderFailure) return null;
    const app = React.createElement(App);
    return wrapped
      ? React.createElement(
          'window',
          { ...DEV_WINDOW, key: DEV_WINDOW_KEY, title },
          app,
        )
      : app;
  };
  const toolingTree = () => {
    const failure = compileFailure ?? renderFailure;
    return React.createElement(
      React.Fragment,
      null,
      failure
        ? React.createElement(ErrorWindow, {
            failure,
            owner: appWindow(),
            title: `${basename(failure.filename ?? path)} — error`,
            // Beside a running app it is a second window, whose closing is
            // ours to answer: it goes until the next error. Standing in for
            // the app it is the only one, and closing it ends the app.
            onCloseRequest: renderFailure
              ? undefined
              : () => {
                  compileFailure = null;
                  render();
                },
          })
        : null,
      empty && !failure
        ? React.createElement(EmptyWindow, {
            App: currentApp(),
            title: `${basename(path)} — nothing rendered`,
            devtools: envFlag(process.env.REACT_X11_DEVTOOLS),
            onCloseRequest: () => {
              emptyDismissed = true;
              hideEmpty();
            },
          })
        : null,
    );
  };
  // Two commits, one a root, in one turn: nothing is drawn between them.
  const render = () => {
    toolingRoot.render(toolingTree());
    root.render(appTree());
  };
  // `App` is the version the first import made; Fast Refresh swaps what
  // React renders for the latest one in its family, and that is the one
  // whose source says what it returns now.
  const currentApp = () =>
    RefreshRuntime.getFamilyByType?.(App)?.current ?? App;

  // The app's window a window of dev's belongs to: the one with the keyboard,
  // or else the first — the dev window holding a tree that has none of its
  // own counts. None while a render error has the app down.
  const appWindow = () => {
    const windows = (root?.app?._rootChildren ?? []).filter((node) => {
      if (!node.isWindow || node.isPopup || !node.window || node.destroyed) {
        return false;
      }
      const owner = devOwner(node);
      return owner === null || owner === DEV_WINDOW_KEY;
    });
    return (
      windows.find((node) => node.events?.windowFocused === true) ??
      windows[0] ??
      null
    );
  };

  // Whether anything of the app's is on screen: a root child that is not
  // one of dev's windows, or the dev window with something in it.
  const appCommitted = () =>
    (root?.app?._rootChildren ?? []).some((node) => {
      const owner = devOwner(node);
      return (
        owner === null ||
        (owner === DEV_WINDOW_KEY && node.children?.length > 0)
      );
    });
  const hideEmpty = () => {
    clearInterval(emptyWatch);
    emptyWatch = null;
    if (!empty) return;
    empty = false;
    render();
  };
  // Asked a grace period after the mount and after every reload. A state
  // change that empties the tree later is the app's business — closing its
  // last window, say — and is not asked about.
  const checkEmpty = () => {
    clearTimeout(emptyTimer);
    emptyTimer = null;
    if (appCommitted()) {
      emptyDismissed = false;
      hideEmpty();
      return;
    }
    if (empty || emptyDismissed) return;
    emptyTimer = setTimeout(() => {
      emptyTimer = null;
      if (renderFailure || compileFailure || empty || emptyDismissed) return;
      if (appCommitted()) return;
      const info = describeEmpty(currentApp());
      log(
        `${reasonOf(info)}${info.location ? ` (${info.location.where})` : ''} ` +
          'A window says so until it renders something; if the app has no ' +
          'window on purpose, close it.',
      );
      // a dev window left with nothing in it goes: the empty one says why
      wrapped = false;
      empty = true;
      render();
      // until the app commits something, by a reload or by its own state
      emptyWatch = setInterval(() => {
        if (appCommitted()) {
          emptyDismissed = false;
          hideEmpty();
        }
      }, 250);
      emptyWatch.unref?.();
    }, emptyGrace);
    emptyTimer.unref?.();
  };

  root = await (createRoot ?? ReactX11.createRoot)({
    onUncaughtError(error, info) {
      if (error?.code === NOT_IN_WINDOW && !wrapped && !renderFailure) {
        wrapped = true;
        log(
          `${name} renders no <window>, so it is shown in one of react-x11 ` +
            "dev's; the first <window> it renders replaces it.",
        );
        setImmediate(render);
        return;
      }
      if (info?.handler) {
        // from an event handler: React was not on the stack and nothing
        // unmounted (src/errors.js, reportHandlerError)
        console.error(
          `react-x11 dev: ${info.handler} on ${info.element} threw; ` +
            'dispatch continues.',
          error,
        );
        return;
      }
      console.error(error);
      const failure = {
        kind: 'render',
        error,
        componentStack: info?.componentStack,
      };
      const { components: chain, hint } = describeError(failure);
      // React's own errors name the component and no more: tagged with the
      // one hot modules registered under that name, the way the renderer
      // tags its own (src/Reconciler.js, `renderedBy`), the window opens its
      // source
      const component = componentFunction(
        Refresh.componentNamed?.(chain[chain.length - 1]),
      );
      if (
        component &&
        error !== null &&
        typeof error === 'object' &&
        !Object.hasOwn(error, RENDERED_BY)
      ) {
        try {
          Object.defineProperty(error, RENDERED_BY, {
            value: component,
            configurable: true,
          });
        } catch {
          // a frozen error keeps its stack's answer
        }
      }
      // Already showing one: the tree failed again before a reload — the
      // terminal has it. (The error window's own failures are its root's,
      // which prints them and opens nothing.)
      if (renderFailure) return;
      log(
        (chain.length > 0 ? `thrown rendering ${chain.join(' › ')}. ` : '') +
          (hint ? `${hint} ` : '') +
          `Fix it and save: ${name} is mounted again on the next reload.`,
      );
      renderFailure = failure;
      setImmediate(render);
    },
  });

  toolingRoot = createToolingRoot(root);

  // A save that does not compile: the reload library prints it and keeps the
  // module's last version, so this is the only place it can be shown. Before
  // the mount, the import of the file itself throws, and the bin prints it.
  //
  // Every reload compiles at least the module it stops at, so this is also
  // where a reload is first seen.
  onTransform(({ filename, error }) => {
    if (error) {
      compileFailure = { kind: 'compile', error, filename };
      setImmediate(render);
      return;
    }
    if (renderFailure) retry = true;
    if (compileFailure?.filename === filename) {
      compileFailure = null;
      setImmediate(render);
    }
  });

  // After a reload: try an app an error took down again, and take the dev
  // window away from a tree that now brings its own. The other direction
  // needs nothing here — a tree that lost its window throws NOT_IN_WINDOW,
  // and the handler above wraps it.
  const settle = () => {
    if (renderFailure) {
      if (!retry) return;
      retry = false;
      renderFailure = null;
      render();
      return;
    }
    if (!wrapped) return;
    const devWindow = (root.app._rootChildren ?? [])[0];
    if (!devWindow) return;
    const { windows, drawn } = rootContent(devWindow);
    if (windows > 0 && drawn === 0) {
      wrapped = false;
      mixedNoted = false;
      log(
        `${name} renders its own <window> now, so it is mounted without ` +
          "react-x11 dev's; that resets its state.",
      );
      render();
    } else if (windows > 0 && !mixedNoted) {
      mixedNoted = true;
      log(
        `${name} renders a <window> beside content that is in none, so ` +
          "both stay in react-x11 dev's window. Put that content in a " +
          '<window> of its own.',
      );
    }
  };
  Refresh.onReload(({ urls, refreshed }) => {
    if (refreshed) {
      log(`reloaded ${urls.map((url) => rel(fileURLToPath(url))).join(', ')}`);
    }
    setImmediate(() => {
      settle();
      checkEmpty();
    });
  });

  render();
  checkEmpty();
  log(`${name} is running; saving it reloads in place. Ctrl+C stops it.`);
  return root;
}

/**
 * What the tree put inside the dev window, by the rule the root itself
 * keeps: windows (popups among them), and anything drawn. A
 * `<ThemeProvider>` is neither — inside a window it is a box that holds what
 * it wraps — so its children are counted in its place.
 */
function rootContent(node) {
  let windows = 0;
  let drawn = 0;
  for (const child of node?.children ?? []) {
    if (child.isWindow) windows++;
    else if (child._reactFiber?.type === THEME_SCOPE) {
      const inner = rootContent(child);
      windows += inner.windows;
      drawn += inner.drawn;
    } else drawn++;
  }
  return { windows, drawn };
}

/** Whether `specifier` resolves from react-x11, which is where it is
 * imported from. */
function resolves(specifier) {
  try {
    import.meta.resolve(specifier);
    return true;
  } catch {
    return false;
  }
}

/** The renderer's rule for a switch: set, and not `0`. */
function envFlag(value) {
  return Boolean(value) && value !== '0';
}

/**
 * Have a compile error print as where it is, what it is, and babel's code
 * frame — `Counter.tsx:15:73 SyntaxError: Unexpected token, expected ","` —
 * rather than the parser's stack and its fields, which is how
 * `console.error(error)` prints it: through `util.inspect`, which asks the
 * error first. The error itself is untouched, so the error window, and
 * anything else that reads it, sees all of it.
 *
 * Only an error with a place in the source (`loc`), which is every syntax
 * error and react-x11's own. One without is the toolchain failing rather
 * than the file, and its stack is the report; so is every one under
 * REACT_X11_DEBUG_COMPILE=1.
 */
function printBriefly(error, filename, describeError) {
  if (envFlag(process.env.REACT_X11_DEBUG_COMPILE)) return;
  if (error === null || typeof error !== 'object' || !error.loc?.line) return;
  const { heading, hint, location } = describeError({
    kind: 'compile',
    error,
    filename,
  });
  if (!location) return;
  const where =
    `${relative(process.cwd(), location.file) || location.file}:` +
    `${location.line}:${location.column}`;
  // babel's frame, after the first line, coloured where the terminal is
  const message = String(error.message ?? '');
  const newline = message.indexOf('\n');
  const frame =
    newline === -1 ? '' : message.slice(newline).replace(/^\n+/, '').trimEnd();
  const text =
    `react-x11 dev: ${where} ${heading}${hint ? ` ${hint}` : ''}` +
    (frame ? `\n\n${frame}\n` : '');
  try {
    Object.defineProperty(error, inspect.custom, {
      value: () => text,
      configurable: true,
    });
  } catch {
    // a frozen error prints as it is
  }
}

/**
 * Where react-devtools-core is missing: if a DevTools UI is listening (one
 * TCP connect, in the background, never holding the process), say what to
 * install for the app to show up in it. Silent otherwise — no DevTools
 * running is the usual case, not one to print about.
 */
function suggestDevTools({ projectDir, log }) {
  const host = process.env.REACT_X11_DEVTOOLS_HOST || 'localhost';
  const port = Number(process.env.REACT_X11_DEVTOOLS_PORT) || 8097;
  const socket = connect({ host, port });
  socket.unref();
  socket.setTimeout(1000, () => socket.destroy());
  socket.on('error', () => {});
  socket.on('connect', () => {
    socket.destroy();
    const line = shellLine(
      installCommand(packageManagerFor(projectDir), ['react-devtools-core']),
    );
    log(
      `React DevTools is listening on ${host}:${port}, and this project ` +
        'cannot connect to it without react-devtools-core. Install it, and ' +
        `the next run shows up there:\n\n  ${line}\n`,
    );
  });
}

/**
 * A missing file is most often one about to be written: `react-x11 dev
 * panel.tsx` is how a component starts. So on a terminal it is offered —
 * `[Y/n]`, written on a yes — and the run goes on with it, which is the
 * point: the next save is already a hot reload. Anywhere else (a script, a
 * pipe) nothing is written unasked, and the error carries the starter.
 */
async function offerStarter({ path, shown, interactive, ask, log }) {
  const source = starterSource(path);
  if (!interactive) {
    throw new DevError(
      `${shown}: no such file. A component to start it with:\n\n` +
        source.replace(/^/gm, '  ') +
        '\n',
    );
  }
  const answer = (
    await ask(
      `${shown} does not exist. Create it with a starter component? [Y/n] `,
    )
  )
    .trim()
    .toLowerCase();
  if (answer !== '' && answer !== 'y' && answer !== 'yes') {
    throw new DevError(`${shown}: no such file, and none was created.`);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, source, { flag: 'wx' });
  log(`created ${shown}. Edit it and save: the window reloads in place.`);
}

/**
 * The smallest file `dev` runs: React imported by name (the hot loader
 * compiles JSX with the classic runtime, which needs it in scope), and one
 * default-exported component named after the file. No `<window>`: `dev`
 * puts a tree that renders none in a window of its own. A `.js`/`.mjs`
 * file is not compiled, so it gets `createElement` rather than JSX.
 */
export function starterSource(path) {
  const ext = extname(path);
  const words = basename(path, ext)
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  let name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  if (!/^[A-Z]/.test(name)) name = `App${name}`;
  const body = ['.js', '.mjs'].includes(ext)
    ? `React.createElement('text', null, '${name}')`
    : `<text>${name}</text>`;
  return `import React from 'react';

export default function ${name}() {
  return ${body};
}
`;
}

/** The react-x11 package `path` imports, or null when it imports none. */
export function reactX11For(path) {
  let entry;
  try {
    entry = nodeModule.createRequire(path).resolve('react-x11');
  } catch {
    return null;
  }
  for (let dir = dirname(entry); dirname(dir) !== dir; dir = dirname(dir)) {
    const manifest = join(dir, 'package.json');
    if (!existsSync(manifest)) continue;
    if (JSON.parse(readFileSync(manifest, 'utf8')).name === 'react-x11') {
      return dir;
    }
  }
  return null;
}

/**
 * What to say before handing over to a copy of another version: nothing
 * when the two agree, since the hand-over is then invisible and right. When
 * they differ it is not — `npx react-x11@3.7.3 dev` in a project on 3.7.2
 * runs 3.7.2, and a fix tried that way looks like a fix that did not work.
 * The install line is offered only when this copy is the newer one: an older
 * global copy handing over to a newer project is the project winning, as
 * it should, and needs no remedy.
 */
export function handOverNote(
  theirRoot,
  projectDir,
  ours = OWN_PACKAGE.version,
) {
  let theirs;
  try {
    theirs = JSON.parse(
      readFileSync(join(theirRoot, 'package.json'), 'utf8'),
    ).version;
  } catch {
    return null;
  }
  if (!theirs || theirs === ours) return null;
  const note =
    `running this project's react-x11 ${theirs} (${theirRoot}), not ` +
    `${ours}: the app imports that copy, and the command runs the one the ` +
    'app renders with.';
  if (compareVersions(ours, theirs) <= 0) return note;
  const line = shellLine(
    // a dependency, not a dev one: the app renders with it
    installCommand(packageManagerFor(projectDir), [`react-x11@${ours}`], {
      dev: false,
    }),
  );
  return `${note} To run ${ours}, install it in the project:\n\n  ${line}\n`;
}

/** `a` against `b` as release versions: negative, zero or positive. A
 * prerelease sorts before its release; prerelease tags are not compared. */
function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre] = String(v).split('-', 2);
    return [...core.split('.').map((n) => Number(n) || 0), pre ? 0 : 1];
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/**
 * Hand the command over to the project's own copy of react-x11, which reads
 * the same `process.argv`.
 */
async function handOver(theirRoot) {
  const pkg = JSON.parse(readFileSync(join(theirRoot, 'package.json'), 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.['react-x11'];
  if (!bin) {
    throw new DevError(
      `this project's react-x11 is ${pkg.version} (${theirRoot}), which has ` +
        `no react-x11 dev — it arrived in ${OWN_PACKAGE.version}. Update ` +
        'it:\n\n  npm install react-x11@latest\n',
    );
  }
  await import(pathToFileURL(join(theirRoot, bin)).href);
}

/** The nearest directory at or above `dir` with a package.json. */
function projectDirOf(dir) {
  for (let at = dir; ; at = dirname(at)) {
    if (existsSync(join(at, 'package.json'))) return at;
    if (dirname(at) === at) return dir;
  }
}

const LOCKFILES = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
];

/**
 * The package manager a project is installed with: its lockfile, nearest
 * first, then the one that launched this command (`npx`, `pnpm dlx`, `bunx`
 * set `npm_config_user_agent`), then npm.
 */
export function packageManagerFor(
  dir,
  userAgent = process.env.npm_config_user_agent,
) {
  for (let at = dir; ; at = dirname(at)) {
    for (const [file, manager] of LOCKFILES) {
      if (existsSync(join(at, file))) return manager;
    }
    if (dirname(at) === at) break;
  }
  return /^(npm|pnpm|yarn|bun)\//.exec(userAgent ?? '')?.[1] ?? 'npm';
}

/** The command that adds `packages` as dev dependencies, as argv. */
export function installCommand(manager, packages, { dev = true } = {}) {
  switch (manager) {
    case 'pnpm':
      return ['pnpm', 'add', ...(dev ? ['--save-dev'] : []), ...packages];
    case 'yarn':
      return ['yarn', 'add', ...(dev ? ['--dev'] : []), ...packages];
    case 'bun':
      return ['bun', 'add', ...(dev ? ['--dev'] : []), ...packages];
    default:
      return ['npm', 'install', ...(dev ? ['--save-dev'] : []), ...packages];
  }
}

/** `argv` as one line a POSIX shell (or cmd.exe) reads back the same. */
function shellLine(argv) {
  const quote = (arg) =>
    /^[\w@./:=-]+$/.test(arg)
      ? arg
      : process.platform === 'win32'
        ? `"${arg}"`
        : `'${arg}'`;
  return argv.map(quote).join(' ');
}

/** What `--devtools` adds to the toolchain: the backend the app connects
 * with, which DevToolsIntegration.js imports. */
const DEVTOOLS_BACKEND = {
  specifier: 'react-devtools-core',
  name: 'react-devtools-core',
};

/**
 * Make sure the hot-reload toolchain (and, with `devtools`, the DevTools
 * backend) resolves from this copy of react-x11,
 * which is where the loader imports it from. `'ready'` when it does,
 * `'installed'` when it was just installed (the caller restarts: a package
 * manager may have moved react-x11 itself to satisfy the new peers), and a
 * DevError carrying the command when it is missing and was not installed.
 *
 * Every way out of this is a seam for the tests: `resolveSpecifier`,
 * `interactive`, `ask` and `run`.
 */
export async function ensureToolchain({
  projectDir,
  log,
  devtools = false,
  resolveSpecifier = (specifier) => import.meta.resolve(specifier),
  interactive = Boolean(process.stdin.isTTY && process.stderr.isTTY),
  ask = askOnTerminal,
  run = (argv, cwd) =>
    spawnSync(argv[0], argv.slice(1), {
      cwd,
      stdio: 'inherit',
      // npm and friends are .cmd scripts there, which only a shell runs
      shell: process.platform === 'win32',
    }).status,
}) {
  const { TOOLCHAIN } = await import('../refresh/loader.js');
  const wanted = devtools ? [...TOOLCHAIN, DEVTOOLS_BACKEND] : TOOLCHAIN;
  const missing = wanted.filter(({ specifier }) => {
    try {
      resolveSpecifier(specifier);
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length === 0) return 'ready';

  // The versions the loader is written against, from react-x11's own
  // peerDependencies: an unpinned install takes whatever major is newest.
  const packages = missing.map(
    ({ name }) => `${name}@${OWN_PACKAGE.peerDependencies[name]}`,
  );
  const argv = installCommand(packageManagerFor(projectDir), packages);
  const line = shellLine(argv);
  const forDevTools = missing.includes(DEVTOOLS_BACKEND);
  const who =
    missing.length === 1 && forDevTools
      ? '--devtools needs'
      : forDevTools
        ? 'hot reload and --devtools need'
        : 'hot reload needs';
  const what =
    `${who} ${missing.length === 1 ? 'a package' : 'packages'} ` +
    `this project does not have: ${missing.map((m) => m.name).join(', ')}. ` +
    'They are optional peer dependencies of react-x11, development tools ' +
    "the app's users never download.";
  if (!interactive) {
    throw new DevError(
      `${what} Install them as dev dependencies:\n\n  ${line}\n`,
    );
  }
  log(what);
  const answer = (await ask(`Run \`${line}\` in ${projectDir}? [Y/n] `))
    .trim()
    .toLowerCase();
  if (answer !== '' && answer !== 'y' && answer !== 'yes') {
    throw new DevError(
      `not installed. To install them yourself:\n\n  ${line}\n`,
    );
  }
  const status = run(argv, projectDir);
  if (status !== 0) {
    throw new DevError(
      `\`${line}\` failed${status == null ? '' : ` (exit ${status})`}; its ` +
        'output is above.',
    );
  }
  return 'installed';
}

async function askOnTerminal(question) {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stderr,
  });
  try {
    return await terminal.question(question);
  } finally {
    terminal.close();
  }
}

/**
 * Start this command again, once the toolchain is installed: the new process
 * resolves the packages, and react-x11 itself, from scratch.
 */
function restart() {
  const { status, signal } = spawnSync(
    process.execPath,
    [...process.execArgv, ...process.argv.slice(1)],
    { stdio: 'inherit' },
  );
  process.exitCode = status ?? (signal ? 1 : 0);
}
