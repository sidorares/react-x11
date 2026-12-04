// Reaching the X connection from a component.
//
// `createRoot()` hands the app back to whoever called it, which is fine for
// an entry point and useless three components down — and a component
// library has no route to it at all without prop-drilling. So `render()`
// wraps the tree in a provider and `useApp()` reads it.
//
// Context rather than the ref walk `useWindowId`/`useAnchor` use: those
// answer *per-node* questions, and the ref is the question. The connection
// is app-scoped, so demanding a host ref to find it would be busywork with
// no information in it. A module-level global would be simpler still and
// wrong — one process can drive several roots on several connections, which
// the test suite does routinely.

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
} from 'react';

import { createClipboard } from './clipboard.js';
import {
  argbVisual,
  compositingActive,
  watchCompositing,
} from './compositing.js';
import { canEmbed } from './embedding.js';
import { canPlayMedia } from './mediaplayback.js';
import { hasDirectGL, watchDirectGL } from './glbackend.js';
import { canOverlay } from './gloverlay.js';

const AppContext = createContext(null);
// What React DevTools calls the provider every tree sits in: unnamed, it is a
// `Context.Provider` above the app that nobody wrote and nothing explains.
AppContext.displayName = 'ReactX11App';

/** Wraps the rendered element; not exported to applications. */
export const AppProvider = AppContext.Provider;

/** `useApp()` without the throw, for components that can still render
 * something useful outside a tree. Not public. */
export function useAppOrNull() {
  return useContext(AppContext);
}

/**
 * The ntk connection this tree is rendering onto.
 *
 * Everything ntk exposes hangs off it — `app.fonts`, `app.cursors`,
 * `app.X` for raw protocol — so this is the escape hatch as much as it is
 * an API. Throws outside a react-x11 tree rather than returning null,
 * because every caller would have had to check.
 */
export function useApp() {
  const app = useContext(AppContext);
  if (!app) {
    throw new Error(
      'react-x11: useApp() must be called inside a tree rendered by createRoot()',
    );
  }
  return app;
}

// 'nativeControls', 'embedding', 'glOverlay' and 'mediaPlayback' are properties of the
// backend — and 'glOverlay' of the X server too, which `createRoot` asks
// before the first render (src/gloverlay.js) — decided before anything
// renders and never changing after, so their subscription has nothing to
// deliver and their snapshot is a property test.
const NEVER_CHANGES = () => () => {};

// What `useSupports` watches and reads, per feature. `read` answers a
// boolean, so the snapshot is stable for a given state — returning the
// visual object for 'transparency' would tear on every render.
const FEATURES = {
  transparency: {
    watch: watchCompositing,
    read: (app) => compositingActive(app) && Boolean(argbVisual(app)),
  },
  shaders: { watch: watchDirectGL, read: hasDirectGL },
  nativeControls: {
    watch: NEVER_CHANGES,
    read: (app) => Boolean(app.nativeBezels),
  },
  embedding: { watch: NEVER_CHANGES, read: canEmbed },
  glOverlay: { watch: NEVER_CHANGES, read: canOverlay },
  mediaPlayback: { watch: NEVER_CHANGES, read: canPlayMedia },
  // Everything here is a property of the **display**: what the server, the
  // compositor and the drawing pipeline can do. A desktop's own surfaces --
  // a tray, a launcher icon and what hangs off it, a notification daemon --
  // are a different question with a different shape, because they can appear
  // and vanish while the process runs and because "available" alone is a lie
  // about them. They go through `desktopCapability()` (src/capabilities.js),
  // which answers `{ available, backend, features }`. Adding one here would
  // flatten that to a boolean and lose the mechanism with it.
};

/**
 * Can this **display** do something, as a value a component can branch on?
 *
 * ```jsx
 * const canBlend = useSupports('transparency');
 * // a shadow has to be painted into a margin the popup owns, so the
 * // decision has to be made before the window is sized
 * const margin = canBlend ? 26 : 0;
 * ```
 *
 * `'transparency'` is true when the server has a 32-bit visual to draw on
 * *and* a compositor is running to blend it. It re-renders when a compositor
 * starts or stops. `REACT_X11_NO_TRANSPARENCY=1` answers false whatever the
 * display can do, so the fallback design can be looked at without stopping
 * the compositor for the whole session.
 *
 * The companion is the `'@supports transparency'` style block, and the two
 * answer deliberately different questions. This one is about the display, so
 * it can be asked before any window exists — which is what a caller sizing a
 * popup needs. The style block is about the window the node is actually in,
 * so a component nested in a plain `<window>` gets the opaque design there
 * and the translucent one inside a `<popup transparent>`, without being
 * told which it is. Reach for the style block first; this is for decisions
 * that are not styling.
 *
 * `'shaders'` is true when 3D can run your own GLSL — that is, when this
 * connection draws through the **direct** rendering backend. It is the
 * question to ask before rendering a `<shaderMaterial>`, which throws where
 * there is no pipeline to compile it:
 *
 * ```jsx
 * const shaders = useSupports('shaders');
 * <mesh>
 *   <boxGeometry args={[1, 1, 1]} />
 *   {shaders ? <shaderMaterial {...glsl} /> : <meshPhongMaterial color="#e0533d" />}
 * </mesh>
 * ```
 *
 * It needs `createRoot({ glPolicy: 'auto' })`: the default policy is the
 * indirect backend, which has no shaders at all, so this is false under it
 * whatever the machine could do. That is the line between this and
 * `app.glCapabilities()` — the hook answers which backend *this connection*
 * got, the capabilities answer what the machine could offer, and they
 * disagree exactly when the policy did not ask. The capabilities also say
 * *why* this is false; see docs/gl.md.
 *
 * `'nativeControls'` is true when this backend renders the platform's own
 * control bezels — today the Cocoa backend, never X11. The widget set
 * already branches on it through the theme's `controls: 'auto'` policy, so
 * this hook is for application code composing its own controls that wants
 * to sit beside native ones. It is a property of the backend and never
 * changes over the app's life.
 *
 * Unlike `'transparency'`, which comes and goes with the compositor, this
 * settles once and then holds still: under a policy that could pick direct,
 * `createRoot()` waits for ntk's probe before handing the app back, so the
 * first render already reads the final answer. A policy raised after
 * connecting has missed that probe, and re-renders its readers when it
 * settles rather than leaving them with two different answers.
 *
 * `'embedding'` is true when this connection can take another process's
 * window into its own — the X11 backend; never Cocoa, which has no such
 * primitive, and never the headless mock. It is the question to ask before
 * rendering a `<foreign>`, which refuses with one `onError` where the answer
 * is no:
 *
 * ```jsx
 * const embedding = useSupports('embedding');
 * <box style={{ flexGrow: 1 }}>
 *   {embedding ? <foreign onReady={spawnInto} /> : <text>X11 only</text>}
 * </box>
 * ```
 *
 * Like `'nativeControls'`, it is a property of the backend and never changes.
 *
 * `'glOverlay'` is true when the children of a `<glarea>` are drawn above its
 * GL surface on this connection — laid out in its box, painted on panes over
 * the surface, hit before it. Both backends draw them; what differs is
 * translucency, composited by Core Animation on the Cocoa backend and opaque
 * on X11 (docs/elements.md says exactly how). The exception is XQuartz,
 * where it is false: the macOS window server composites every GL surface
 * above everything the X server draws, so nothing can be drawn over one, and
 * the children are laid out but never drawn. It is the question to ask
 * before handing a surface its HUD rather than drawing that some other way:
 *
 * ```jsx
 * const overlay = useSupports('glOverlay');
 * <glarea onDraw={drawMap}>{overlay && <Legend />}</glarea>
 * ```
 *
 * A property of the backend and the display, settled before the first
 * render, and it never changes.
 *
 * `'mediaPlayback'` is true when this display plays a file or URL itself —
 * a platform player, AVFoundation on macOS — which is what `<video src>`
 * needs. It is false on X11 and Wayland for good, where no display-server
 * player exists, and the question to ask before rendering a `<video src>`,
 * which refuses with one `onError` and shows its poster where the answer is
 * no. `<video frames>`, a sink the application decodes into, needs no
 * capability: it works everywhere, at a cost that differs.
 *
 * ```jsx
 * const playback = useSupports('mediaPlayback');
 * {playback ? <video src={file} autoPlay /> : <video frames={decoded} />}
 * ```
 */
export function useSupports(feature) {
  const app = useApp();
  const spec = Object.hasOwn(FEATURES, feature) ? FEATURES[feature] : null;
  if (!spec) {
    throw new Error(
      `react-x11: useSupports(${JSON.stringify(feature)}) — unknown feature ` +
        `(expected one of ${Object.keys(FEATURES).join(', ')})`,
    );
  }
  // Every feature goes through the same store, so the hooks below run in the
  // same order whatever is being asked about. Where compositing comes and
  // goes for as long as the app runs, the backend settles at most once — and
  // watching that one moment is what keeps two components rendered either
  // side of it from disagreeing (see watchDirectGL).
  const subscribe = useCallback(
    (onChange) => spec.watch(app, onChange),
    [app, spec],
  );
  const snapshot = useCallback(() => spec.read(app), [app, spec]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * The clipboard, scoped to this tree's connection.
 *
 * ```jsx
 * const clipboard = useClipboard();
 * await clipboard.writeText(selection);        // stamped with the keystroke
 * const files = await clipboard.readFiles();   // parsed, or []
 * ```
 *
 * Stable for as long as the app is, so it is safe in a dependency array.
 */
export function useClipboard() {
  const app = useApp();
  return useMemo(() => createClipboard(app), [app]);
}
