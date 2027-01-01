// <Frame>: a pane of this application, running in its own process.
//
// The composition is deliberately thin, because both halves already exist:
// the window boundary is `<foreign>` (the pane's window, embedded and laid
// out like any child — docs/embedding.md), and the process boundary is a
// forked node with `src/frame/child.js` as its entry. What this file owns is
// the contract between them, and the contract is narrow on purpose:
//
//  - **`props` is a bag of data**, snapshotted per parent commit and sent
//    whole (structured clone; `serialization: 'advanced'`). Functions in it
//    become RPC stubs — fire and forget, one direction (src/frame/protocol.js).
//  - **Context crosses only through the bridge** (src/frame/env.js):
//    `createFrameContext` values, and the theme by default, because a pane
//    that silently loses the app's palette looks broken in a way that
//    indicts the whole feature. `bridge={false}` (or an allowlist) is the
//    off switch that default owes.
//  - **The pane owns its data and its animation.** Props are for queries,
//    ids, ranges — an update is an IPC hop plus a child commit, the right
//    cost for "show this now", the wrong one for driving a spinner at 60fps.
//
// What a process boundary is here, and is not: an uncaught throw, a leak or
// a GC pause in the pane stays in the pane, and the shell's event loop never
// waits for it. It is **not a security boundary** — the pane holds a
// full-privilege connection to the same X server (docs/security.md), so
// `<Frame>` contains a pane's *failures*, not its intentions.
//
// Lifecycle, from both sides: the child reports `ready` (→ `onStarted`,
// and the embed), `fatal` (why the exit about to happen is one) and exit
// (→ `onExit`, and `fallback` when the host did not ask for it). The host
// closes a pane by message first — `useFrameClose` handlers run there —
// and only escalates to signals when asked nicely stops working.

import { fork } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

import React, {
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import { useAppOrNull } from '../appcontext.js';
import { canEmbed } from '../embedding.js';
import { WHEEL_NOTCH_PX } from '../events.js';
import { XK_TAB } from '../keysyms.js';
import { FrameEnv } from './env.js';
import { CallbackTable, PROTOCOL } from './protocol.js';

const h = React.createElement;

/** The forked entry's path — resolved at first spawn, not at import. The
 * website playground bundles this module with throw-on-call stubs for the
 * node builtins, and a top-level `fileURLToPath` would throw on *load*;
 * lazily, `<Frame>` imports everywhere and says "needs a desktop" only
 * when something actually spawns. */
let childEntry = null;
const childPath = () =>
  (childEntry ??= fileURLToPath(new URL('./child.js', import.meta.url)));

/**
 * @typedef {object} FrameTransport The parent's end of the wire to a pane.
 * @property {(msg: object) => void} send may throw when the channel is gone
 * @property {(cb: (msg: object) => void) => () => void} onMessage
 * @property {(cb: (info: { code: number|null, signal: string|null }) => void) => () => void} onExit
 * @property {(signal: string) => void} [kill] escalation; absent on
 *   transports with nothing to kill
 * @property {number} [pid]
 */

/** The default transport: fork this package's child entry. `execArgv` is
 * inherited, which is what carries a dev loader (tsx, the refresh loader)
 * into the pane; a bundled app forks plain JS and needs none. The pane's
 * own flags and environment (`<Frame execArgv env>`) go on top. */
function forkTransport({ src, display, execArgv = [], env = {} }) {
  const child = fork(childPath(), [], {
    serialization: 'advanced',
    // dev loaders (tsx, the refresh loader) follow into the pane; the test
    // runner's own flags must not — `--test` in execArgv would run the pane
    // entry as a test file. The pane's come after, so a flag it names is
    // the one in force where the two disagree.
    execArgv: [
      ...process.execArgv.filter(
        (a) => a !== '--test' && !a.startsWith('--test-'),
      ),
      ...execArgv,
    ],
    env: paneEnv(env, display),
  });
  void src; // resolved by the child from the hello, not from argv
  return {
    send: (msg) => {
      if (!child.connected) throw new Error('the pane process is gone');
      child.send(msg);
    },
    onMessage: (cb) => {
      child.on('message', cb);
      return () => child.off('message', cb);
    },
    onExit: (cb) => {
      const onExit = (code, signal) => cb({ code, signal });
      const onError = (err) =>
        cb({ code: null, signal: null, error: err ?? null });
      child.on('exit', onExit);
      child.on('error', onError);
      return () => {
        child.off('exit', onExit);
        child.off('error', onError);
      };
    },
    kill: (signal) => {
      try {
        child.kill(signal);
      } catch {
        // already gone, which is what the signal was for
      }
    },
    pid: child.pid,
  };
}

/**
 * The environment a pane process starts with: this one's, with what the
 * `<Frame>` names over it — `undefined` takes a variable away — and then
 * the two that are not the app's to set: `REACT_X11_FRAME`, which is how a
 * pane knows it is one (`isFramed`), and `DISPLAY`, which `display` names.
 */
function paneEnv(env, display) {
  const out = { ...process.env };
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete out[name];
    else out[name] = value;
  }
  out.REACT_X11_FRAME = '1';
  if (display) out.DISPLAY = display;
  return out;
}

/**
 * What a pane's process is started with, checked and as one string: the
 * session's key, so that an `execArgv` array or an `env` object written in
 * place — a new one each render — restarts nothing, and one that says
 * something else restarts the pane. Throws on what a fork cannot take,
 * which the session reports as a `spawn` failure.
 */
/** How long a pane may go without answering by default: long enough for a
 *  pane that is working, through a collection or a long layout, short
 *  enough that one that is not is noticed before the reader gives up. */
const WATCHDOG_MS = 15000;

/**
 * The watchdog's limit, in ms, or 0 where the pane is not watched: `false`,
 * or a pane started under the inspector — by its own flags, this process's
 * that it inherits, or `NODE_OPTIONS` — which a debugger stops on purpose.
 * The flags that turn the inspector on, and not its kin that only set it
 * up: Node's test runner hands every test process `--inspect-port` and
 * `--inspect-publish-uid`, and a pane in a test is not being debugged.
 */
function watchdogMs(watchdog, execArgv) {
  if (watchdog === false) return 0;
  const limit = Number(watchdog);
  if (!(limit > 0)) return 0;
  const flags = [
    ...process.execArgv,
    ...(execArgv ?? []),
    ...(process.env.NODE_OPTIONS ?? '').split(/\s+/),
  ];
  return flags.some((flag) => INSPECTING.test(flag)) ? 0 : limit;
}
const INSPECTING = /^--inspect(?:-brk|-wait)?(?:=|$)/;

function launchOf(execArgv, env) {
  if (
    execArgv !== undefined &&
    (!Array.isArray(execArgv) || execArgv.some((a) => typeof a !== 'string'))
  ) {
    throw new TypeError(
      'react-x11: <Frame execArgv> is an array of strings — the flags the ' +
        "pane's process is started with.",
    );
  }
  if (
    env !== undefined &&
    (env === null ||
      typeof env !== 'object' ||
      Object.values(env).some((v) => v !== undefined && typeof v !== 'string'))
  ) {
    throw new TypeError(
      "react-x11: <Frame env> maps a variable's name to a string, or to " +
        'undefined to take it away.',
    );
  }
  // `undefined` is kept apart from a variable left alone, which
  // JSON.stringify would drop
  return JSON.stringify([execArgv ?? [], env ?? {}], (_, v) =>
    v === undefined ? { unset: true } : v,
  );
}

function srcString(src) {
  if (src !== null && typeof src === 'object' && typeof src.href === 'string') {
    return src.href;
  }
  if (
    typeof src === 'string' &&
    (/^[a-z][a-z0-9+.-]*:/i.test(src) || isAbsolute(src))
  ) {
    return src;
  }
  throw new Error(
    'react-x11: <Frame src> must be a URL or an absolute path — a relative ' +
      "one would resolve against react-x11's own files, not yours. Pass " +
      "src={new URL('./pane.js', import.meta.url)}.",
  );
}

/** Bridged values are data; here is where that is enforced. A value that
 * cannot cross is dropped with its key named — once — rather than taking
 * the whole update down with a DataCloneError deep in a send. */
const cloneable = new WeakSet();
const warnedKeys = new Set();
function bridgedEnv(env, bridge) {
  if (bridge === false) return new Map();
  const allow = Array.isArray(bridge) ? new Set(bridge) : null;
  const out = new Map();
  for (const [key, value] of env) {
    if (allow && !allow.has(key)) continue;
    if (value !== null && typeof value === 'object' && !cloneable.has(value)) {
      try {
        structuredClone(value);
        cloneable.add(value);
      } catch (err) {
        if (!warnedKeys.has(key)) {
          warnedKeys.add(key);
          console.warn(
            `react-x11: <Frame> cannot bridge context '${key}' ` +
              `(${err.message}) — bridged values are data only; dispatchers ` +
              'and other functions travel in props (docs/frame.md)',
          );
        }
        continue;
      }
    } else if (typeof value === 'function') {
      if (!warnedKeys.has(key)) {
        warnedKeys.add(key);
        console.warn(
          `react-x11: <Frame> cannot bridge context '${key}': it is a ` +
            'function — bridged values are data only (docs/frame.md)',
        );
      }
      continue;
    }
    out.set(key, value);
  }
  return out;
}

/** One `Object.is` pass over the bag, so a parent that re-renders without
 * touching the pane's inputs does not wake the pane. Inline handlers defeat
 * it — a new closure is a new value — and that only costs the send. */
function shallowEqual(a, b) {
  if (a === b) return true;
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of ak) if (!Object.is(a[k], b[k])) return false;
  return true;
}

const EMPTY_PROPS = {};

/** How long a rect sent to a pane that acknowledges sizes waits for its
 *  `pane-sized` before the newest is sent anyway: a frame of a slow page,
 *  several times over, so a lost answer costs a pause and not the size. */
export const PANE_SIZED_WAIT_MS = 500;

/** How long the hello waits for a window that runs no layout pass before it
 *  goes without the box's size: a frame comes long before this. */
const HELLO_WAIT_MS = 250;

/**
 * A module of this application, mounted in its own process, its window
 * embedded here.
 *
 * ```jsx
 * <Frame
 *   src={new URL('./charts.pane.js', import.meta.url)}
 *   props={{ rows, range, onPick }}
 *   style={{ flexGrow: 1, backgroundColor: '$surface' }}
 *   fallback={({ error, restart }) => <Crashed error={error} onRetry={restart} />}
 * />
 * ```
 *
 * The pane module's default export is the component; it receives `props`
 * (functions arrive as fire-and-forget stubs), under the bridged context
 * providers. `ref` exposes `{ restart(), pid }`.
 */
export function Frame({
  src,
  props = EMPTY_PROPS,
  style,
  display,
  execArgv,
  env: processEnv,
  watchdog = WATCHDOG_MS,
  bridge = true,
  fallback,
  focusable,
  onStarted,
  onExit,
  transport,
  ref,
}) {
  const env = useContext(FrameEnv);
  // A backend that composites panes from a shared buffer (Cocoa, Windows)
  // declares itself with createPaneHost; everything else embeds the pane's
  // real window through <foreign>, exactly as before.
  const appOrNull = useAppOrNull();
  const paneApp = appOrNull?.createPaneHost ? appOrNull : null;
  // Two mechanisms, one question: is there any way to *show* a pane here?
  // Asked before the fork rather than after it — see the session effect.
  const canShowPane = Boolean(paneApp) || canEmbed(appOrNull);
  const [state, setState] = useState({
    phase: 'starting',
    windowId: null,
    error: null,
  });
  const [generation, setGeneration] = useState(0);
  const session = useRef(null);
  // the latest render's callbacks and bags, for the long-lived effect
  const current = useRef(null);
  current.current = { props, env, bridge, onStarted, onExit };

  const restart = useCallback(() => {
    setState({ phase: 'starting', windowId: null, error: null });
    setGeneration((g) => g + 1);
  }, []);
  useImperativeHandle(ref, () => ({
    restart,
    get pid() {
      return session.current?.transport?.pid ?? null;
    },
  }));

  const source = srcString(src);
  const makeTransport = transport ?? forkTransport;
  const containerRef = useRef(null);
  // the pane process's own flags and environment, by what they say
  let launch;
  let launchError = null;
  try {
    launch = launchOf(execArgv, processEnv);
  } catch (err) {
    launch = '';
    launchError = err;
  }
  const paneProcess = useRef(null);
  paneProcess.current = { execArgv: execArgv ?? [], env: processEnv ?? {} };
  // how long the pane may go without answering, where it is watched at all
  const watched = watchdogMs(watchdog, execArgv);

  // The session: one child process per (src, display, the process's flags
  // and environment, transport, restart).
  // Declared before the update effect so that on the mounting commit the
  // hello goes out first and the update pass sees itself already sent.
  useEffect(() => {
    let alive = true;
    const fail = (error) => {
      if (!alive) return;
      setState({ phase: 'failed', windowId: null, error });
    };

    // Before the fork, not after it. A backend with neither mechanism used
    // to start the pane, let it load its module and mount, and only then
    // discover at the embed that there was nowhere to put it — a whole
    // process spawned and killed to reach a conclusion the app object had
    // all along. The fallback it renders is the same one either way; what
    // changes is that it renders at once and costs nothing.
    if (!canShowPane) {
      fail(
        Object.assign(
          new Error(
            'react-x11: <Frame> needs a backend that can show a pane — one ' +
              'that composites panes from a shared buffer, or one with ' +
              'cross-process window embedding — and this one has neither, ' +
              'so no pane was started. Ask ' +
              "useSupports('embedding') before rendering one.",
          ),
          { phase: 'embed' },
        ),
      );
      return undefined;
    }

    let t;
    try {
      if (launchError) throw launchError;
      t = makeTransport({
        src: source,
        display,
        execArgv: paneProcess.current.execArgv,
        env: paneProcess.current.env,
      });
    } catch (err) {
      fail(Object.assign(err, { phase: 'spawn' }));
      return undefined;
    }
    const s = {
      transport: t,
      table: new CallbackTable(),
      closing: false,
      fatal: null,
      sent: null,
      shutdown: null,
      answered: performance.now(),
      watch: null,
    };
    session.current = s;

    const trySend = (msg) => {
      try {
        t.send(msg);
        return true;
      } catch (err) {
        // hello or an update that would not serialize (or a channel that
        // closed mid-send): the pane cannot follow the app from here
        if (!s.closing) fail(Object.assign(err, { phase: 'send' }));
        return false;
      }
    };
    s.trySend = trySend;

    // Both listeners live until the *exit*, not until the effect cleanup: a
    // `useFrameClose` handler flushing through a callback prop sends its
    // `invoke` after the unmount message, and dropping it would make the
    // close hook useless for the one thing it is for.
    let offMessage = t.onMessage((msg) => {
      if (msg?.type === 'ready') {
        if (!alive || s.closing) return;
        setState({ phase: 'running', windowId: msg.windowId, error: null });
        current.current.onStarted?.({
          pid: t.pid ?? null,
          windowId: msg.windowId,
        });
      } else if (msg?.type === 'pong') {
        s.answered = performance.now();
      } else if (msg?.type === 'invoke') {
        s.table.invoke(msg.id, msg.args);
      } else if (msg?.type === 'fatal') {
        s.fatal = msg;
      }
    });

    let clearEscalation = null;
    let offExit = null;
    // what the hello waits on: the box's first layout pass, or the backstop
    let offLayout = null;
    let helloTimer = null;
    const stopWaiting = () => {
      offLayout?.();
      offLayout = null;
      clearTimeout(helloTimer);
      helloTimer = null;
    };
    const detach = () => {
      offMessage?.();
      offMessage = null;
      offExit?.();
      offExit = null;
    };
    offExit = t.onExit(({ code = null, signal = null, error } = {}) => {
      clearEscalation?.();
      clearInterval(s.watch);
      stopWaiting();
      detach();
      const expected = s.closing;
      if (alive && !expected) {
        const f = s.fatal;
        const err = Object.assign(
          new Error(
            f?.message ??
              error?.message ??
              `the pane exited (${signal ?? `code ${code}`})`,
          ),
          { phase: f?.phase ?? 'exit', code, signal },
        );
        if (f?.stack) err.stack = f.stack;
        fail(err);
      }
      // Deliberately not gated on `alive`: the exit a graceful close ends in
      // arrives *after* the unmount that asked for it, and `expected: true`
      // would otherwise be an event no one can ever receive. The exit
      // belongs to the session, not to the mounted lifetime.
      current.current.onExit?.({ code, signal, expected });
    });

    // Ask first, signal later. The message lets `useFrameClose` handlers
    // run and the root unmount cleanly; the signals are for a pane that
    // stopped listening — which a crashed or wedged one has.
    s.shutdown = () => {
      if (s.closing) return;
      s.closing = true;
      clearInterval(s.watch);
      stopWaiting();
      let sent = false;
      try {
        t.send({ type: 'unmount' });
        sent = true;
      } catch {
        // never came up, or already gone — straight to the signal
      }
      const term = setTimeout(() => t.kill?.('SIGTERM'), sent ? 1500 : 0);
      const kill = setTimeout(() => t.kill?.('SIGKILL'), 4000);
      term.unref?.();
      kill.unref?.();
      clearEscalation = () => {
        clearTimeout(term);
        clearTimeout(kill);
      };
    };

    // The hello carries everything the first paint needs — above all the
    // bridged theme, so the pane's first frame is in the app's palette
    // rather than one frame of default before an update lands, and the size
    // of the box, so that frame is laid out at it.
    //
    // Which is why it waits for a layout pass. This effect runs before the
    // one that gives a mounting box its size, and sent from here the pane was
    // born 400 by 300, painted its first frame at that, and was resized: a
    // page drawn small in the corner of its tab, then again at its size.
    // The process is started already, and loads while this waits. What
    // changes in the meantime goes with the hello, which reads the latest.
    const node = containerRef.current;
    const sayHello = () => {
      stopWaiting();
      if (!alive || s.closing || s.sent) return;
      const { props: p, env: e, bridge: b } = current.current;
      const sc = node?.scale ?? 1;
      const rect = {
        width: Math.round((node?.abs?.width || 0) / sc) || 400,
        height: Math.round((node?.abs?.height || 0) / sc) || 300,
        // The display scale the host is drawn at. A pane process reads the
        // screens when it starts, which is not when the host did: a page
        // forked after the desk went to 1x — a mirror set for a projector —
        // was laid out at 1x in a frame the host showed at 2x. A pane that
        // has no window of its own takes this one instead of its own
        // (`CocoaApp.adoptPaneScale`).
        ...(node?.root?.scale > 0 && { displayScale: node.root.scale }),
      };
      s.sent = { props: p, env: e, bridge: b };
      trySend({
        type: 'hello',
        protocol: PROTOCOL,
        src: source,
        display,
        rect,
        props: s.table.snapshot(p),
        env: bridgedEnv(e, b),
        // whether this side plays the pane's `<video src>`s for it — the
        // Cocoa host does, for a pane process that cannot (paneplayer.js)
        ...(paneApp?.playsForPanes && { players: true }),
        // and whether it captures for it — its cameras, microphones, audio
        // out and screen, which are the host's to own (panecapture.js)
        ...(paneApp?.capturesForPanes && { capture: paneApp.capturesForPanes }),
        // and whether it makes the layers the pane's animations run on, and
        // what its bridge takes for them (src/cocoa/panelayers.js)
        ...(paneApp?.layersForPanes && { layers: paneApp.layersForPanes }),
      });
    };
    // A box that has its size is a restart into one already laid out. A pass
    // that gives it none (`display: 'none'` around it) is answered all the
    // same, and the pane is resized when it is shown.
    if (node?.abs?.width > 0 && node.abs.height > 0) sayHello();
    else if (!node?.root?.onAnchorChange) sayHello();
    else {
      offLayout = node.root.onAnchorChange(sayHello);
      helloTimer = setTimeout(sayHello, HELLO_WAIT_MS);
      helloTimer.unref?.();
    }

    // The watchdog. A pane whose event loop is stuck stays `running`, is
    // sent updates it never reads, and on X11 holds the keys while the
    // pointer is over it — and says nothing. So it is asked, about once a
    // second, and answers from its event loop (`runFrameChild`); one that
    // has not answered in `watchdog` ms has stopped, and goes the way a
    // pane that crashed goes: failed, phase `'unresponsive'`, and its
    // process ended, so `fallback` can offer to start it again. A tick of
    // this side's own that comes late — the machine slept, or this
    // process was the one stuck — is no news of the pane's, and the
    // count starts again from it.
    if (watched > 0) {
      const every = Math.max(50, Math.min(1000, watched / 4));
      let ticked = performance.now();
      let seq = 0;
      s.watch = setInterval(() => {
        if (s.closing) return;
        const now = performance.now();
        const late = now - ticked > every * 3;
        ticked = now;
        if (late) s.answered = now;
        else if (now - s.answered > watched) {
          clearInterval(s.watch);
          const message = `the pane stopped answering for ${Math.round(
            now - s.answered,
          )} ms`;
          s.fatal = { phase: 'unresponsive', message };
          fail(Object.assign(new Error(message), { phase: 'unresponsive' }));
          // it cannot read an unmount: ended, from outside
          t.kill?.('SIGTERM');
          const kill = setTimeout(() => t.kill?.('SIGKILL'), 2000);
          kill.unref?.();
          return;
        }
        try {
          t.send({ type: 'ping', seq: (seq += 1) });
        } catch {
          // the channel is going; the exit says the rest
        }
      }, every);
      s.watch.unref?.();
    }

    return () => {
      alive = false;
      s.shutdown();
      // the listeners and escalation timers outlive the effect on purpose:
      // the listeners deliver what the close handlers still send and clear
      // the escalation on exit, the timers bound a pane that ignores the
      // ask, and everything is unref'd so nothing holds the host open
      if (session.current === s) session.current = null;
    };
  }, [
    source,
    display,
    launch,
    generation,
    makeTransport,
    canShowPane,
    watched,
  ]);

  // One update per commit that changed the pane's inputs, props and env in
  // the same message — so a theme flip and the state change that caused it
  // land in the child as one commit, not a torn pair.
  useEffect(() => {
    const s = session.current;
    if (!s || s.closing || !s.sent) return;
    if (
      shallowEqual(s.sent.props, props) &&
      s.sent.env === env &&
      s.sent.bridge === bridge
    ) {
      return;
    }
    s.sent = { props, env, bridge };
    s.trySend({
      type: 'update',
      props: s.table.snapshot(props),
      env: bridgedEnv(env, bridge),
    });
  }, [props, env, bridge, generation]);

  if (state.phase === 'running') {
    if (paneApp) {
      return h(PaneHostView, {
        containerRef,
        session,
        app: paneApp,
        style,
        focusable,
        onEmbedError: (err) => {
          session.current?.shutdown?.();
          setState({
            phase: 'failed',
            windowId: null,
            error: Object.assign(err, { phase: 'embed' }),
          });
        },
      });
    }
    return h('foreign', {
      ref: containerRef,
      windowId: state.windowId,
      style,
      ...(focusable === undefined ? {} : { focusable }),
      onError: (err) => {
        session.current?.shutdown?.();
        setState({
          phase: 'failed',
          windowId: null,
          error: Object.assign(err, { phase: 'embed' }),
        });
      },
      // the exit path owns the state change; the window vanishing first is
      // just the order X delivers the same death in
      onClientGone: () => {},
    });
  }
  const showFallback = state.phase === 'failed' && fallback !== undefined;
  return h(
    'box',
    { ref: containerRef, style },
    showFallback
      ? typeof fallback === 'function'
        ? fallback({ error: state.error, restart })
        : fallback
      : null,
  );
}

/**
 * The Cocoa pane region: a box for layout, focus and input — hit-tested
 * here, in the host, and forwarded over the channel — with a backend pane
 * host object carrying the composited layer. The pane process presents by
 * message; this view points the layer at each presented buffer.
 */
function PaneHostView({
  containerRef,
  session,
  app,
  style,
  focusable,
  onEmbedError,
}) {
  // `onEmbedError` is a fresh closure every host render (it captures
  // setState), and the host ticks its own state many times a second — so it
  // must not be an effect dependency, or the effect below tears the pane
  // layer down and rebuilds it on every host render, and the gap between
  // `host.destroy()` and the next present is a visible full-pane flash. A
  // ref carries the latest callback into a once-per-session effect.
  const embedErrorRef = useRef(onEmbedError);
  embedErrorRef.current = onEmbedError;

  const forward = (name, data) => (ev) => {
    const s = session.current;
    const node = containerRef.current;
    if (!s || !node) return;
    const sc = node.scale ?? 1;
    // Where the pointer is on the screen, which is what `rootx`/`rooty` are
    // on every backend, and what a `<ContextMenu>` in the pane opens its
    // popup at (`openAt`, components/Menu.js). The window's origin plus the
    // window point: the same sum the pane is told its own corner by
    // (`syncSize` below), so the pane's `x` plus its corner is this. Sent
    // the window point, a pane's menu opened up and to the left of the
    // pointer by as far as the window was from the screen's corner.
    const origin = node.root?.window?._screenOrigin ?? { x: 0, y: 0 };
    const payload = {
      x: Math.max(0, Math.round(ev.x * sc - node.abs.x)),
      y: Math.max(0, Math.round(ev.y * sc - node.abs.y)),
      rootx: Math.round(origin.x + ev.x * sc),
      rooty: Math.round(origin.y + ev.y * sc),
      // The modifier mask, which a synthetic event carries on its native
      // event alone. Read off the synthetic one, every key and press
      // reached the pane with none: Shift+Tab went forwards there, and a
      // Ctrl+C or a Shift+click was a C and a click.
      buttons: ev.nativeEvent?.buttons ?? 0,
      // And the time the input carried, which the pane counts a double
      // click by: stamped as the host got round to sending it, a first click
      // the host was slow to answer put the second outside the window (#936)
      time: ev.nativeEvent?.time ?? Date.now(),
      ...data(ev),
    };
    try {
      s.trySend?.({ type: 'pane-event', name, ev: payload });
    } catch {
      // the exit path owns the failure story
    }
  };
  const key = (ev) => ({
    keysym: ev.keysym,
    baseKeysym: ev.baseKeysym ?? ev.keysym,
    codepoint: ev.codepoint,
    keycode: ev.keycode ?? 0,
  });

  useEffect(() => {
    const s = session.current;
    const node = containerRef.current;
    const wnd = node?.root?.window;
    if (!s || !node || !wnd) {
      embedErrorRef.current?.(
        new Error('the pane region has no window to sit in'),
      );
      return undefined;
    }
    let host;
    try {
      // `send` is for the windows the pane makes besides its own, which a
      // backend whose pane process cannot show one shows here (Cocoa's)
      host = app.createPaneHost(wnd, { send: (msg) => s.trySend?.(msg) });
    } catch (err) {
      embedErrorRef.current?.(err);
      return undefined;
    }
    s.paneHost = host;

    // The pane's size is this box's laid-out size, told to the pane whenever
    // it changes — the same absolutize hook a <foreign> child window uses
    // (src/foreignnodes.js), because onViewport fires only for scrollers.
    //
    // And where the box is on the screen, in device pixels (`screen`): the
    // pane has no window of its own to ask, and a popup it anchors to one of
    // its nodes is placed against it (`windowOrigin`, src/anchor.js) — a
    // dropdown in a pane opened from the screen's corner without it. It
    // moves when the box does and when the window does, so it is sent on
    // layout, on a scroll that shifts the box, and on every anchor change
    // of the window, which a move of the window is.
    //
    // **The newest rect wins.** A drag sends the host a size a frame, and a
    // pane whose page takes longer than that to lay out was sent them
    // faster than it could take them: a pipe hands a pane process one
    // message a turn of its loop, with a frame in between, so the pane laid
    // out and painted every size the drag passed through, one a frame, and
    // went on resizing seconds after the edge stopped. A pane that says it
    // has painted a size (`pane-sized`) is sent one rect at a time: what
    // the host comes to while one is out replaces what was waiting, and goes
    // when the pane says it has painted the last. A pane that never says so
    // is sent every rect, as before, and one that goes quiet is sent the
    // newest anyway after `PANE_SIZED_WAIT_MS`.
    let sent = null;
    let pending = null;
    let acks = false;
    let inFlight = false;
    let waiting = null;
    // And whether the window is being resized live — AppKit's drag of its
    // edge, from its begin to its end (`liveResizing`) — which the pane
    // has no window to hear. Core defers measuring a content floor for a
    // drag's length and catches it up after it (src/nodes/window/size.js),
    // and an element puts off what it would rather do once the drag ends:
    // a pane measured its floors at every step, a document a pixel wide
    // among them, and laid a document out whole at every rest of the drag.
    // With every rect, and on its own where only that changed — the end
    // of a drag comes after its last size.
    const hostWindow = node.root?.window;
    const liveNow = () => hostWindow?.liveResizing === true;
    const offLive = hostWindow?.on?.('liveresize', (ev) =>
      s.trySend?.({ type: 'pane-live', live: ev?.live === true }),
    );
    const transmit = (rect) => {
      sent = rect;
      s.trySend?.({
        type: 'pane-rect',
        width: rect.width,
        height: rect.height,
        scale: rect.scale,
        displayScale: rect.displayScale,
        live: liveNow(),
        ...(rect.screen && { screen: rect.screen }),
      });
      if (!acks) return;
      inFlight = true;
      if (waiting) clearTimeout(waiting);
      waiting = setTimeout(sized, PANE_SIZED_WAIT_MS);
    };
    const sameRect = (a, b) =>
      !!a &&
      !!b &&
      a.width === b.width &&
      a.height === b.height &&
      a.scale === b.scale &&
      a.displayScale === b.displayScale &&
      a.screen?.x === b.screen?.x &&
      a.screen?.y === b.screen?.y;
    const sized = () => {
      if (waiting) clearTimeout(waiting);
      waiting = null;
      inFlight = false;
      const next = pending;
      pending = null;
      // a drag that came back to where it was sent from waits for nothing
      if (next && !sameRect(next, sent)) transmit(next);
    };
    const syncSize = () => {
      host.setRect(node.abs);
      const sc = node.scale ?? 1;
      const width = Math.max(1, Math.round(node.abs.width / sc));
      const height = Math.max(1, Math.round(node.abs.height / sc));
      const origin = node.root?.window?._screenOrigin;
      const screen = origin
        ? {
            x: Math.round(origin.x + node.abs.x),
            y: Math.round(origin.y + node.abs.y),
          }
        : null;
      // `scale` is the frame's, a `<box scale>` around it included, and
      // says how many device pixels the pane's rect is; `displayScale` is
      // the window's, the one the pane lays out at (see the hello)
      const displayScale = node.root?.scale ?? sc;
      const rect = { width, height, scale: sc, displayScale, screen };
      if (sameRect(rect, pending ?? sent)) return;
      if (inFlight) pending = rect;
      else transmit(rect);
    };
    const origAbsolutize = node.absolutize.bind(node);
    node.absolutize = (ox, oy) => {
      origAbsolutize(ox, oy);
      syncSize();
    };
    const origShift = node._shiftAbs?.bind(node);
    if (origShift) {
      node._shiftAbs = (dx, dy) => {
        origShift(dx, dy);
        syncSize();
      };
    }
    const offAnchor = node.root?.onAnchorChange?.(syncSize);
    if (node.abs?.width) syncSize();

    // The window's focus, which the pane has no window to hear: a menu it
    // keeps open on the strength of the window having it closes when the
    // user goes to another application (`PopupNode._focusLeft`).
    const offFocus = node.root?.onWindowFocusChange?.((focused) =>
      s.trySend?.({
        type: 'pane-event',
        name: focused ? 'focus' : 'blur',
        ev: { buttons: 0, time: Date.now() },
      }),
    );

    // Tab, which goes through the pane as it goes through any subtree. The
    // box is a stop in this window's order, and the pane's own order hangs
    // off it — the chain XEmbed makes for a `<foreign>` with FOCUS_FIRST,
    // FOCUS_LAST and FOCUS_NEXT/PREV (src/foreignnodes.js). Tab arriving
    // at the box goes on into the pane, at its first stop or, for a
    // back-Tab, its last (`tabenter`). Tab while the box has the focus is
    // the pane's, sent on and not cycled here. And the pane running off an
    // end of its order hands Tab back (`pane-tab-out`), which goes on from
    // the box. Without the three, the box took a Tab and the pane the next,
    // which moved the pane's focus a stop and this window's out of the
    // pane, so Tab went between one of the pane's stops and the window's.
    //
    // Keys go over as the box's default action, after the whole tree has
    // had them, so a chord the application answered above the box never
    // reaches the pane: sent from the box's handler, Ctrl+Tab switched the
    // application's tab and moved the focus in the pane. And the pane
    // composes what it is sent, as an embedded client does, rather than
    // this window composing it first.
    const tabInto = (backwards) =>
      s.trySend?.({
        type: 'pane-event',
        name: 'tabenter',
        ev: { backwards, buttons: 0, time: Date.now() },
      });
    const own = {
      defaultFocus: Object.hasOwn(node, 'defaultFocus'),
      defaultKeyDown: Object.hasOwn(node, 'defaultKeyDown'),
      defaultKeyUp: Object.hasOwn(node, 'defaultKeyUp'),
      composes: Object.hasOwn(node, 'composes'),
    };
    const was = {
      defaultFocus: node.defaultFocus,
      defaultKeyDown: node.defaultKeyDown,
      defaultKeyUp: node.defaultKeyUp,
      composes: node.composes,
    };
    const sendKeyDown = forward('keydown', key);
    const sendKeyUp = forward('keyup', key);
    node.defaultFocus = (info) => {
      if (info?.reason === 'key') tabInto(Boolean(info.backwards));
    };
    node.defaultKeyDown = (ev) => {
      sendKeyDown(ev);
      // the pane's order answers it, and hands it back at an end
      if (ev.keysym === XK_TAB) ev.preventDefault();
    };
    node.defaultKeyUp = sendKeyUp;
    node.composes = false;

    const off = s.transport.onMessage((msg) => {
      if (msg?.type === 'pane-tab-out') {
        // Only from focus the box holds: a pane that hands back a Tab it
        // was not given is news that came too late.
        const manager = node.root?.events?.focusManager;
        if (!manager || manager.focused !== node) return;
        const backwards = msg.backwards === true;
        manager._cycleFocus(backwards);
        // the window's only stop: round into the pane again, at the end
        // that Tab comes to next
        if (manager.focused === node) tabInto(backwards);
      } else if (msg?.type === 'pane-window') {
        host.paneWindow?.(msg);
      } else if (msg?.type === 'pane-menu') {
        host.popUpMenu?.(msg);
      } else if (msg?.type === 'pane-menu-cancel') {
        host.cancelMenu?.(msg.menu);
      } else if (msg?.type === 'pane-player') {
        host.player?.(msg);
      } else if (msg?.type === 'pane-capture') {
        host.capture?.(msg);
      } else if (msg?.type === 'pane-present' && msg.window != null) {
        host.presentWindow?.(msg);
      } else if (msg?.type === 'pane-cursor' && msg.window != null) {
        host.windowCursor?.(msg);
      } else if (msg?.type === 'pane-present') {
        host.setRect(node.abs);
        host.present(msg.id, msg);
      } else if (msg?.type === 'pane-layers') {
        // what a frame that presented nothing, or no frame, did to the
        // pane's layers (src/cocoa/panelayers.js)
        host.layers?.(msg);
      } else if (msg?.type === 'pane-sized') {
        // the pane has painted the rect it was last sent: the newest one
        // waiting goes now, and from here on one is out at a time
        acks = true;
        sized();
      } else if (msg?.type === 'pane-cursor') {
        // The pane names its cursor as an element that draws names one for
        // a point: this box is the node the host's pointer is over, so the
        // cursor is its default — a `cursor` style on the <Frame> still
        // wins — and it is shown now, because the motion that changed it
        // was answered in the host before the pane had said
        node.defaultCursor = msg.cursor ?? undefined;
        node.root?.events?.refreshCursor();
      }
    });
    return () => {
      off();
      if (waiting) clearTimeout(waiting);
      waiting = null;
      offAnchor?.();
      offFocus?.();
      if (typeof offLive === 'function') offLive();
      node.defaultCursor = undefined;
      node.root?.events?.refreshCursor();
      node.absolutize = origAbsolutize;
      if (origShift) node._shiftAbs = origShift;
      for (const name of Object.keys(own)) {
        if (own[name]) node[name] = was[name];
        else delete node[name];
      }
      if (s.paneHost === host) s.paneHost = null;
      host.destroy();
    };
  }, [app, session, containerRef]);

  return h('box', {
    ref: containerRef,
    style,
    focusable: focusable ?? true,
    onMouseDown: forward('mousedown', (ev) => ({ keycode: ev.button ?? 1 })),
    onMouseUp: forward('mouseup', (ev) => ({ keycode: ev.button ?? 1 })),
    onMouseMove: forward('mousemove', () => ({})),
    // …and the pointer leaving, which the pane has no window to hear for
    // itself: without it what the pointer last crossed in the pane stayed
    // hovered once it was over the host, or the host was no longer the
    // active window (`EventManager.hoverLive`)
    onMouseLeave: forward('mouseout', () => ({})),
    // The host's event is in pixels — events.js turned each notch into
    // WHEEL_NOTCH_PX of them — and the pane's window turns what it is sent
    // into pixels again, so it is sent notches: sent the pixels, one notch
    // scrolled a page 2304 of them.
    onWheel: forward('wheel', (ev) => ({
      deltaX: (ev.deltaX ?? 0) / WHEEL_NOTCH_PX,
      deltaY: (ev.deltaY ?? 0) / WHEEL_NOTCH_PX,
      deltaMode: ev.deltaMode ?? 'line',
      smooth: Boolean(ev.smooth),
      source: 'forwarded',
    })),
  });
}
