/**
 * react-x11 — a React renderer whose host environment is an X11 server.
 *
 * These declarations are hand-written against the JavaScript in `src/`. The
 * host elements (`<window>`, `<box>`, `<text>`, …) are added to React's JSX
 * namespace below, so JSX type-checks with no tsconfig changes beyond
 * `"jsx": "react-jsx"`.
 */

import type { ReactNode, RefObject } from 'react';
import type { DrawnNode, NtkApp, NtkWindow } from './types/nodes.js';
import type { FrameRate, ReactX11Elements } from './types/elements.js';

export * from './types/style.js';
export * from './types/events.js';
export * from './types/nodes.js';
export * from './types/elements.js';
export * from './types/components.js';
export * from './types/frame.js';
export * from './types/globalmenu.js';
export * from './types/dbus.js';
export * from './types/application.js';
export * from './types/filedialog.js';
export * from './drawlist.js';
export * from './types/screencolor.js';
export * from './types/appearance.js';
export * from './types/fonts.js';
export * from './types/system.js';
export * from './types/capabilities.js';
export * from './types/launcher.js';
export * from './types/taskbar.js';
export * from './types/tray.js';
export * from './types/permissions.js';
export * from './types/notifications.js';
export * from './types/desktopcalendar.js';
export * from './types/video.js';
export * from './types/layersurface.js';
export * from './types/media.js';

/**
 * The XID of the X11 window a ref points at, or `null` if there is not one
 * yet. Accepts a `<window>`/`<popup>` ref (whose `current` is the live ntk
 * window), a ref to any drawn node (resolved to the window that owns it),
 * the ref object itself, or a raw XID.
 *
 * This is the walk `transientFor` resolves its prop through, and the one an
 * xdg-desktop-portal `parent_window` handle needs — `x11:` followed by
 * lowercase hex with no `0x` prefix.
 */
export function windowIdOf(
  target:
    | NtkWindow
    | DrawnNode
    | RefObject<NtkWindow | DrawnNode | null>
    | number
    | null
    | undefined,
): number | null;

/**
 * `windowIdOf` bound to a ref. Returns a **getter**, stable across renders,
 * the same shape {@link useAnchor} has — refs attach after the commit that
 * created the window, so a value read during render would be null on the
 * render that matters.
 */
export function useWindowId(
  ref: RefObject<NtkWindow | DrawnNode | null>,
): () => number | null;

/**
 * The handle **another process** embeds to show this window, or `null` where
 * this backend cannot hand one out.
 *
 * The companion to `<window embeddable>`, and deliberately not
 * {@link windowIdOf}: on X11 the two are the same number, and everywhere
 * else they are not.
 *
 * - **X11** — the window's XID, which means the same thing in every process
 *   on the display.
 * - **Windows** — a composition surface handle, already valid in the host
 *   process. A window cannot be embedded here (a composition target stops
 *   presenting once its window is a child), so the *buffer* crosses instead
 *   and the host binds it to a visual of its own. The host is the parent
 *   process unless `createRoot({ win32: { paneHostPid } })` says otherwise.
 * - **Anything else** — `null`, which is the capability rather than a
 *   failure.
 *
 * Pass it to the host out of band, as an XID is passed: argv, an environment
 * variable, a message. What the host does with it differs per platform; what
 * an app writes to get it does not.
 */
export function windowHandleOf(
  target:
    | NtkWindow
    | DrawnNode
    | RefObject<NtkWindow | DrawnNode | null>
    | null
    | undefined,
): number | null;

/**
 * `windowHandleOf` bound to a ref. A **getter**, stable across renders, for
 * {@link useWindowId}'s reason: the window is not realized on the render
 * that declares it.
 */
export function useWindowHandle(
  ref: RefObject<NtkWindow | DrawnNode | null>,
): () => number | null;

/**
 * Parse a `text/uri-list` payload (RFC 2483): CRLF-separated,
 * percent-encoded, `#` lines are comments. What `DropEvent.files` is made
 * of; exported for handling `getData('text/uri-list')` results yourself.
 * `path` is present only for genuinely local `file:` URIs.
 */
export function parseUriList(
  text: string | Uint8Array,
): Array<{ uri: string; path?: string }>;

/** A semantic group, or any concrete type name the owner offers. */
export type TransferType = 'text' | 'files' | 'uris' | (string & {});

export interface ClipboardOptions {
  /** Selection atom name; `'CLIPBOARD'` by default, `'PRIMARY'` for the
   * middle-click buffer. Any name works on X11. On the Cocoa backend only
   * `'CLIPBOARD'` is the pasteboard: every other name is a selection nobody
   * can paste from — writes resolve and change nothing, reads find it
   * empty. */
  selection?: string;
  /** ms to wait for the owner at each protocol step. */
  timeout?: number;
  /** The server timestamp of the event behind this (ICCCM 2.1 / 2.4).
   * Defaults to the last input event seen on this connection, which is
   * almost always what you want. */
  time?: number;
}

export interface SelectionChange {
  selection: string;
  /** Window now owning it, or `0` when nothing does — the case an edit
   * menu wants. On the Cocoa backend no window owns the pasteboard: `-1`
   * when it holds anything, `0` when it was left empty. */
  owner: number;
  timestamp?: number;
  selectionTimestamp?: number;
  reason?: 'new-owner' | 'destroyed' | 'closed';
  /** Cocoa only: `NSPasteboard.changeCount` after the change, which every
   * write bumps — what a clipboard history tells one copy from the next
   * by. */
  changeCount?: number;
}

/** What `useClipboard()` returns. See docs/clipboard.md. */
export interface Clipboard {
  /** Offer several flavours of one thing: type name to string or bytes. */
  write(
    data: string | Record<string, string | Uint8Array>,
    options?: ClipboardOptions,
  ): Promise<void>;
  writeText(text: string, options?: ClipboardOptions): Promise<void>;
  /** Stop owning the selection, so nothing is served for it any more. */
  clear(selection?: string): Promise<void>;
  /** What the current owner can convert to; `[]` when nothing owns it.
   * On the Cocoa backend, the pasteboard's types: MIME names where there is
   * one (`image/png`), text as both its X and MIME names, and any other
   * type under its own identifier (`org.nspasteboard.ConcealedType`). */
  targets(options?: ClipboardOptions): Promise<string[]>;
  /** Plain text, via the owner's `UTF8_STRING`/`STRING` targets. Rejects
   * when there is no owner or it offers neither — `read('text')` is the
   * interop-hardened version. */
  readText(options?: ClipboardOptions): Promise<string>;
  /** One type, decoded, or `null` when the owner has nothing of that kind.
   * Text-ish types resolve to a string, anything else to bytes. */
  read(
    type: TransferType,
    options?: ClipboardOptions,
  ): Promise<string | Uint8Array | null>;
  /** Files copied in a file manager, parsed; `[]` when there are none. */
  readFiles(
    options?: ClipboardOptions,
  ): Promise<Array<{ uri: string; path?: string }>>;
  /** Called whenever the selection changes hands. Resolves to an
   * unsubscribe function. Rejects on a server without XFixes. On the Cocoa
   * backend it is the pasteboard's change count, asked four times a second
   * while something is watching: copies closer together than that are one
   * change. */
  watch(handler: (change: SelectionChange) => void): Promise<() => void>;
  watch(
    selection: string,
    handler: (change: SelectionChange) => void,
  ): Promise<() => void>;
}

/**
 * The ntk connection this tree renders onto — `app.fonts`, `app.cursors`,
 * `app.X` and the rest. Throws outside a tree rendered by `createRoot()`.
 *
 * The same type {@link Root.app} has, so what `createRoot()` hands back and
 * what a component reaches for are one thing; ntk's own surface is behind an
 * index signature rather than declared here.
 */
export function useApp(): NtkApp;

/** The clipboard, scoped to this tree's connection. */
export function useClipboard(): Clipboard;

/**
 * Features `useSupports()` can be asked about.
 *
 * `'shaders'` is whether 3D can run your own GLSL — that is, whether this
 * connection draws through the direct rendering backend. Ask it before
 * rendering a `<shaderMaterial>`, which throws where there is no pipeline to
 * compile it. It needs `createRoot({ glPolicy: 'auto' })`: under the default
 * policy it is false whatever the machine could do, because the indirect
 * backend is what draws. `app.glCapabilities()` is the machine's answer, and
 * says why.
 *
 * `'nativeControls'` is whether this backend renders the platform's own
 * control bezels — the Cocoa backend, never X11. The widget set already
 * branches on it through the theme's `controls: 'auto'` policy; this is for
 * application code composing its own controls to sit beside native ones. It
 * is a property of the backend and never changes over the app's life.
 *
 * `'embedding'` is whether this connection can take another process's window
 * into its own — X11, never Cocoa or the headless mock. Ask it before
 * rendering a `<foreign>`, which refuses with one `onError` where it is
 * false. Also a property of the backend, and it never changes either.
 *
 * `'glOverlay'` is whether the children of a `<glarea>` are drawn above its
 * GL surface — laid out in its box, painted on panes stacked over it, hit
 * before it. Both backends draw them; translucency is the difference,
 * composited by Core Animation on Cocoa and opaque on X11, where what a
 * child leaves unpainted shows the surface's `clearColor` (docs/elements.md).
 * False on XQuartz, whose GL surfaces the macOS window server composites
 * above everything the X server draws: nothing can be drawn over one there.
 * Ask it before handing a surface its HUD. A property of the backend and the
 * display, settled before the first render.
 *
 * `'mediaPlayback'` is whether this display plays a file or URL itself — a
 * platform player, AVFoundation on macOS over a bridge with its player verbs
 * — which `<video src>` and `<audio src>` need. False on X11 and Wayland for
 * good; ask it before rendering either, which refuses with one `onError`
 * where it is false — a `<video>` showing its poster, an `<audio>` heard by
 * nobody. `<video frames>` needs no capability. A property of the backend,
 * and it never changes.
 */
export type SupportsFeature =
  | 'transparency'
  | 'shaders'
  | 'nativeControls'
  | 'embedding'
  | 'glOverlay'
  | 'mediaPlayback';

/**
 * Can this **display** do something? `'transparency'` is true when the
 * server has a 32-bit visual to draw on *and* a compositor is running to
 * blend it; it re-renders when a compositor starts or stops.
 *
 * The companion is the `'@supports transparency'` style block, which asks
 * about the window a node is actually in. Reach for that first — this is
 * for decisions that are not styling, and that have to be made before a
 * window exists (sizing a popup to hold a client-drawn shadow, say).
 */
export function useSupports(feature: SupportsFeature): boolean;

/** What React reports alongside an error it caught. */
export interface ErrorInfo {
  componentStack?: string;
}

export interface RootOptions {
  /**
   * Which display system a root that opens its own connection talks to.
   * `'auto'` (the default) uses the native Core Animation backend on macOS
   * and X11 via `$DISPLAY` everywhere else; on a mac without the
   * `@windowkit/appkit` bridge installed it falls back to X11. Naming
   * `'cocoa'` makes the bridge required. `REACT_X11_BACKEND` overrides.
   * Ignored when {@link RootOptions.app} is passed — a connection already
   * is a backend.
   */
  backend?: 'auto' | 'x11' | 'cocoa';
  /**
   * The Cocoa backend's knobs (docs/macos.md). `presenter` picks the frame
   * path: `'surface'` (the measured default — one bitmap per window, the
   * X11 paint machinery over an IOSurface swapchain) or `'layers'` (one
   * CALayer per drawn node, opt-in while it is measured). `promote` is the
   * surface presenter's layer promotion: a plain `<box>` with a transition
   * or a loop on its colour, border or radius gets a CALayer of its own
   * above the bitmap for as long as it animates, and the render server
   * draws the motion — no frames, and it keeps moving while the JS thread
   * is busy. On by default where the bridge draws a layer's colour and a
   * rastered one alike (`@windowkit/appkit` >= 0.5.1, which says so with
   * `colorSpace()`; off on 0.5.0, where the two shades differed); `true`
   * turns it on regardless, `false` keeps every animation on the frame
   * clock.
   * `REACT_X11_COCOA_PROMOTE=1` / `=0` say the same from the environment.
   * `frameInterval` is how often a scheduled frame may paint, in ms. By
   * default each window paces itself on the display it is on — 8.3ms on
   * a 120Hz panel, 16.7 on a 60Hz monitor, the screen's own refresh rate
   * as the bridge reports it, 16 where the OS cannot say. A number here
   * applies to every window instead. `pumpInterval` is the AppKit event
   * pump's cadence, in ms (8 by default), which is the floor under input
   * latency; an app started under `react-x11/cocoa-main` has no pump.
   * `resizeWait` is how long, in ms, AppKit may hold a live-resize tick for
   * the app's frame at the new size under `react-x11/cocoa-main`, where
   * the frame is painted on another thread (50 by default; 0 lets the edge
   * move without waiting). A `<Frame>` pane's frames of a new size are held
   * to it as well: within it, the pane's last frame stays at its size while
   * the next comes, and past it, it is stretched across to the pane's new
   * width and stays at its size down it; at 0 every one is stretched both
   * ways.
   * `paneStretch` says when a `<Frame>` pane's last frame is stretched
   * instead, whatever `resizeWait` is: `'behind'` (the default) as above,
   * `'never'` keeps it at its size however late the pane's next frame is,
   * and `'always'` stretches it both ways. `REACT_X11_COCOA_PANE_STRETCH`
   * says the same from the environment.
   * `screenPoll` is how often the screen layout is re-read while a
   * {@link useScreens} subscriber is mounted, in ms — 500 by default, 0 for
   * never. macOS has no event for a display plugged in, unplugged or
   * rearranged that reaches a client, so a component watching the layout is
   * kept current by asking; an app that never calls `useScreens` never
   * polls, and the paths where a stale layout would misplace a window ask
   * for themselves whatever this says.
   * `appName` is what the Dock, ⌘-Tab and the app menu print for
   * an unbundled process (a bundle's Info.plist wins); `activationPolicy`
   * is `'regular'` (a Dock tile, a ⌘-Tab entry — the default),
   * `'accessory'` (a menu-bar app: windows but no tile) or `'prohibited'`,
   * fixed before the app finishes launching — under `react-x11/cocoa-main`
   * the app launches before its code runs, so there the launch policy is
   * `APPKIT_ACTIVATION_POLICY`'s, and this one a switch once the code
   * runs. `exitOnQuit` (default `true`)
   * ends the process once a quit request — the Dock's Quit, ⌘Q, a logout —
   * has closed the app: the request routes through the primary window's
   * close request first, so `onCloseRequest` there is where an app
   * intercepts it; `false` is for an embedder that owns the process's
   * lifetime. Ignored off macOS and when {@link RootOptions.app} is passed.
   */
  cocoa?: {
    presenter?: 'surface' | 'layers';
    promote?: boolean;
    frameInterval?: number;
    pumpInterval?: number;
    resizeWait?: number;
    paneStretch?: 'behind' | 'never' | 'always';
    screenPoll?: number;
    appName?: string;
    activationPolicy?: 'regular' | 'accessory' | 'prohibited';
    exitOnQuit?: boolean;
  };
  /**
   * The size, in logical pixels, under which a `<text>` is painted as a
   * strip of its ink where its lines are instead of as glyphs — a
   * zoomed-out view's labels, which nobody can read and which cost a glyph
   * run each. 6 by default; 0 paints glyphs at every size.
   */
  textStripBelow?: number;
  /**
   * How this root's windows pace their frames when their content changes
   * faster than the display refreshes — the default for every `<window>`
   * and `<glarea>` that names no `frameRate` of its own. `'display'` (every
   * frame the clock gives) unless said otherwise; `'adaptive'` holds paints
   * to a quarter of the time under a flood. `REACT_X11_FRAME_RATE` overrides
   * it, and the props, from the environment. See {@link FrameRate}.
   */
  frameRate?: FrameRate;
  /** `':1'`, `'host:0.0'`, or a unix socket path. Defaults to `$DISPLAY`. */
  display?: string;
  /**
   * Render into a connection you already have — tests, embedding, a client
   * built with options this bag does not carry. A borrowed connection is
   * never closed by {@link Root.unmount}.
   */
  app?: NtkApp;
  /** An already-connected duplex stream, instead of dialling `$DISPLAY`. */
  stream?: unknown;
  /** Pluggable system-font lookup; see ntk's docs/fonts.md. */
  fontSource?: unknown;
  /** A visual id for `getContext('opengl')`, instead of querying for one. */
  glxVisual?: unknown;
  /**
   * Which OpenGL backend `<glarea>` draws through — see
   * docs/gl.md. `'indirect'` (the default) is indirect GLX; `'auto'` prefers
   * the GPU where it is available, which is what `<shaderMaterial>` needs.
   * It has to be set here rather than later: ntk probes for the direct
   * backend during the connection handshake.
   */
  glPolicy?:
    | 'auto'
    | 'direct'
    | 'indirect'
    | 'off'
    | {
        mode?: 'auto' | 'direct' | 'indirect' | 'off';
        /**
         * Wayland: the DRM node to render on. Defaults to
         * `REACT_X11_GL_DEVICE`, then the first render node, then, on a
         * machine with no render node, each card node in turn.
         */
        devicePath?: string | null;
        maxInFlight?: number;
        linearFallback?: boolean;
      };
  /**
   * Device pixels per logical pixel — the display scale (docs/scale.md).
   *
   * `'auto'` (the default) resolves it from the connection: environment
   * overrides (`REACT_X11_SCALE`, `GDK_SCALE`, `QT_SCALE_FACTOR`), then the
   * desktop's own configuration (XSETTINGS `Gdk/WindowScalingFactor` and
   * `Xft/DPI`, `Xft.dpi` from `RESOURCE_MANAGER`), then the panel's RandR
   * millimetres under mutter's viewing-distance model — with EDIDs that lie
   * (every virtual machine's does) audited out — and finally the resolution
   * class of the pixel grid itself. A number pins it; `REACT_X11_SCALE` in
   * the environment outranks even that, as the user's accessibility escape
   * hatch.
   *
   * Every length the app writes stays logical — styles, `fontSize`, window
   * geometry, event coordinates, `getClientRects`, `useScreens` — and the
   * renderer multiplies exactly once on the way to the server. Resolved
   * before the first window realizes and static for the life of the root.
   */
  scale?: 'auto' | number;
  /** X protocol errors no request callback claimed. Default warns. */
  onXError?: (err: Error) => void;
  onUncaughtError?: (error: unknown, errorInfo: ErrorInfo) => void;
  onCaughtError?: (error: unknown, errorInfo: ErrorInfo) => void;
  onRecoverableError?: (error: unknown, errorInfo: ErrorInfo) => void;
  /**
   * The X connection ended without being asked to — server exit, ssh drop,
   * kill. Not called for a connection this root closed itself.
   *
   * A reconnect is not a reconnect: every window id, pixmap, glyph set and
   * font is invalidated with the connection. Tear the root down and build a
   * new one; nothing survives.
   */
  onDisconnect?: (reason: 'closed' | 'error', err?: Error) => void;
  /**
   * Startup notification (freedesktop), on by default. Reads
   * `DESKTOP_STARTUP_ID`, sets `_NET_STARTUP_ID` and `_NET_WM_USER_TIME` on
   * the first toplevel before it maps, and ends the launcher's startup
   * sequence when the app is up — which stops the busy cursor and gives
   * focus-stealing prevention the evidence it asks for.
   *
   * `false` turns it off entirely, for an app that runs its own sequence or
   * an embedder that owns the toplevel. A string supplies the id for a
   * launch where it did not arrive in the environment.
   *
   * See {@link StartupNotificationOptions.completeOn} for *when* the app
   * counts as up, and docs/desktop.md.
   */
  startupNotification?: boolean | string | StartupNotificationOptions;
  /**
   * Dead keys and the Compose key — what `dead_acute` then `e` types, and
   * what `Compose o c` does (docs/events.md).
   *
   * The default is a built-in table: every dead key composed through
   * Unicode, so it covers every base letter in every script, plus the
   * `Multi_key` symbol sequences. It needs no configuration and reads
   * nothing from disk.
   *
   * - `'system'` adds this machine's Compose file — `$XCOMPOSEFILE`, a
   *   personal `~/.XCompose`, or the locale's file under
   *   `/usr/share/X11/locale`. There is usually none on macOS.
   * - `{ file }` adds one you name, `{ sequences }` adds or overrides
   *   individual ones; later definitions win.
   * - `false` turns composition off, for an app doing its own.
   */
  compose?: false | 'system' | ComposeOptions;
  /**
   * Which keysym `ev.keysym` reports, and so which one a shortcut matches
   * (docs/events.md, issue #85).
   *
   * `'latin'`, the default: the Latin keysym for the key, taken from the
   * Latin group when the keymap has one and from the physical position when
   * it does not — so Ctrl+Z keeps undoing while the user types Russian, on
   * Linux and under XQuartz alike. Typing is unaffected: `ev.key` and
   * `ev.codepoint` always follow the active layout.
   *
   * - `'layout'` reports the keysym the layout actually put on the key, for
   *   an application matching shortcuts its own way.
   * - An object is a keycode→Latin keysym table of your own, for a server
   *   whose keycodes are neither evdev's nor macOS's. Values may be given as
   *   a character: `{ 52: 'z' }`.
   */
  accelerators?: 'latin' | 'layout' | Record<number, number | string>;
  /**
   * Whether a subtree coming back out of hiding takes the keyboard back with
   * it (docs/events.md, "Focus and visibility"). Default `true`.
   *
   * Hiding a subtree — `<Suspense>` showing its fallback, `<Activity
   * mode="hidden">`, a `display: 'none'` — always releases focus inside it,
   * since keys must not land on a control nobody can see. Revealing it puts
   * focus back where it was, but only when nothing else has taken the
   * keyboard in the meantime.
   *
   * `false` is the browser's answer: focus that fell to nothing stays there,
   * and coming back is the user's own Tab.
   */
  restoreFocusOnReveal?: boolean;
  /**
   * Run the tree under React's StrictMode, set on the root itself
   * (docs/react-features.md, "StrictMode"): every component renders twice,
   * and every effect is set up, cleaned up and set up again as it mounts —
   * the app's top component included, which a `<StrictMode>` element it
   * renders could not reach. The checks exist only in React's development
   * build; in production the flag does nothing.
   *
   * Unset, `REACT_X11_STRICT_MODE=1` turns it on and `0` off; with neither
   * it is off, which is React's own default for a root. `react-x11 dev` sets
   * the variable to `1` unless it is set already or `--no-strict` is given.
   * An explicit value here wins over all of that.
   */
  strictMode?: boolean;
  /**
   * Whether this process talks to the desktop over D-Bus. On by default, and
   * `false` turns off all three things react-x11 starts for you (#417,
   * docs/desktop.md):
   *
   * | | |
   * | --- | --- |
   * | `appearance` | following the desktop's light/dark, accent, contrast and reduced motion (docs/appearance.md) |
   * | `a11y` | the AT-SPI bridge that makes the app reachable by a screen reader (docs/accessibility.md) |
   * | `globalMenu` | a `MenuBar` handing its menu to the panel instead of drawing it (docs/globalmenu.md) |
   *
   * ```js
   * await createRoot({ desktop: false });                  // none of it
   * await createRoot({ desktop: { appearance: false } });  // just that one
   * ```
   *
   * For an embedder that owns those integrations itself, a kiosk or daemon
   * that must not fork a subprocess to find the bus, and a test that wants
   * one answer on every machine. With all three off nothing dials the
   * session bus at startup.
   *
   * **Off is process-wide and it latches.** There is one desktop and one
   * D-Bus identity per process, so a second root cannot turn back on what
   * another turned off — and a feature already started stays started, so
   * pass this on the first root.
   */
  desktop?: boolean | DesktopIntegrationOptions;
}

/** Which desktop integrations run. See {@link CreateRootOptions.desktop}. */
export interface DesktopIntegrationOptions {
  /** Follow the desktop's light/dark, accent, contrast and reduced motion. */
  appearance?: boolean;
  /** The AT-SPI bridge — whether a screen reader can see this app. */
  a11y?: boolean;
  /** Whether a `MenuBar` hands its menu to the panel. */
  globalMenu?: boolean;
}

export interface ComposeOptions {
  /** A Compose file to load on top of the built-ins, or `'system'` to look
   * for this machine's. */
  file?: string | 'system';
  /** Sequences to add or override: `[[keysyms], text]`, where a keysym may
   * be given as a character. */
  sequences?: Array<[Array<number | string>, string]>;
}

export interface StartupNotificationOptions {
  /** The launch id, when it did not come from `DESKTOP_STARTUP_ID`. */
  id?: string;
  /**
   * What counts as "started". Default `'paint'`.
   *
   * - `'paint'` — the first frame that actually drew. This renderer maps a
   *   window and paints it a frame later, so the map is an empty rectangle;
   *   ending there stops the busy cursor over a blank window.
   * - `'map'` — the first toplevel mapping, which is what GTK does. Earlier,
   *   and right for an app whose first frame is expensive enough that it
   *   would rather the cursor stopped before it.
   * - `'manual'` — nothing automatic; call {@link notifyStartupComplete}.
   *   For an app that is not up until it says so, such as one restoring a
   *   session behind a splash.
   *
   * A backstop timer ends the sequence regardless, so an app that never
   * paints — or never calls — cannot leave the cursor spinning.
   */
  completeOn?: 'paint' | 'map' | 'manual';
}

/**
 * The X server timestamp of the user action that launched this app, from
 * the startup id, or `null` when there was none.
 *
 * `null` is a real answer rather than a failure: an app started from a
 * shell has no launch timestamp and never will. It is the "when" that a
 * legitimate request to come forward is weighed against, and `0` is not a
 * substitute — EWMH gives zero its own meaning.
 */
export function launchTimestamp(): number | null;

/**
 * End the startup sequence now. Idempotent, and a no-op when there is none,
 * so it may be called unconditionally. The seam behind
 * `startupNotification: { completeOn: 'manual' }`.
 */
export function notifyStartupComplete(): void;

/**
 * The server timestamp of the last input event this connection saw, or
 * `undefined` when none has arrived yet.
 *
 * ICCCM's "the timestamp of the event that caused this" and EWMH's
 * `_NET_WM_USER_TIME`, which is what a selection acquired *because the user
 * did something* has to be stamped with. Never substitute `0` for the
 * `undefined`: that is `CurrentTime`, which ICCCM 2.1 forbids and which
 * leaves two clients racing for one selection unable to be ordered. Where
 * there is no user action to name, {@link serverTime} is the answer.
 */
export function lastInputTime(app: NtkApp): number | undefined;

/**
 * A current timestamp from this connection's server, for an operation no
 * user action caused — a tray taking its manager selection at startup, say.
 *
 * One round trip: there is no request that asks for the time, so this
 * appends zero bytes to a property on a 1x1 window of ours and reads the
 * time off the resulting `PropertyNotify`. Resolves `0` (`CurrentTime`) if
 * the server has not answered within five seconds; never rejects.
 */
export function serverTime(app: NtkApp): Promise<number>;

/** A mounted tree, as returned by {@link createRoot}. */
export interface Root {
  /** The ntk `App` this root renders through. */
  readonly app: NtkApp;
  render(element: ReactNode, callback?: () => void): void;
  /** Unmounts, then closes the connection unless `app` was passed in. */
  unmount(): Promise<void>;
}

/**
 * Connect to the X server and make a root:
 *
 * ```tsx
 * const root = await createRoot();                 // connects via $DISPLAY
 * const other = await createRoot({ display: ':1' });
 * root.render(<App />);
 * await root.unmount();
 * ```
 *
 * Each root without `app` opens its own connection and owns it, so two
 * roots are two independent trees.
 */
export function createRoot(options?: RootOptions): Promise<Root>;

/**
 * Say something through the screen reader without moving focus — the
 * explicit counterpart of an ARIA live region ("saved", "3 results").
 * Returns `true` when an AT-SPI bridge was live to carry it; `false` means
 * nobody was listening and a visible fallback may be warranted.
 */
export function announce(text: string, opts?: { assertive?: boolean }): boolean;

/**
 * The verbs the standard edit menu is opened with — what a target can do,
 * and what each of those is worth right now.
 *
 * **A verb left out is a row that is not there**, rather than a greyed one:
 * a password field passes no `copy` and no `cut`, a read-only surface passes
 * only `copy` and `selectAll`, and neither shows a dead row explaining
 * itself. Enablement is not the caller's to decide row by row — Cut and Copy
 * follow `hasSelection`, Paste follows what the server says about the
 * clipboard — which is the point of sharing the implementation.
 */
export interface EditMenuActions {
  /** Whether there is a selection: what Cut and Copy are enabled by. */
  hasSelection?: boolean;
  /** Whether there is anything to undo. Undo is greyed without it. */
  canUndo?: boolean;
  undo?(): void;
  canRedo?: boolean;
  redo?(): void;
  cut?(): void;
  copy?(): void;
  paste?(): void;
  /** Defaults to `true`. `false` greys Select All — the surface is empty, or
   * all of it is selected already. */
  canSelectAll?: boolean;
  selectAll?(): void;
}

/**
 * Open the standard Undo / Redo / Cut / Copy / Paste / Select All menu on a
 * node, for a target that speaks {@link EditMenuActions}.
 *
 * This is `<textinput>`'s own right-click menu, exported because everything
 * about it except the verbs is worth having once: the enablement rules,
 * Paste watching selection ownership rather than asking the server on the
 * way to opening a menu, the arrow keys and Escape, the pointer grab that
 * dismisses it, and handing the keyboard back afterwards. See
 * [extending.md](../docs/extending.md).
 *
 * `at` is where the pointer was, in the **owner window's** coordinates —
 * `ev.x`/`ev.y` from the event that asked for the menu, which is what a
 * surface with no caret of its own already has.
 */
export function openEditMenu(
  node: DrawnNode,
  at: { x: number; y: number },
  actions: EditMenuActions,
): void;

/** Whether `node` has the standard edit menu open. An element that paints a
 * selection asks: the popup holds the keyboard, so the element is not
 * focused, and the text the menu is about to act on has to stay lit. */
export function editMenuOpen(node: DrawnNode): boolean;

/** Close it, if it is open. The menu already closes itself on a choice, a
 * press outside and Escape; this is for an element that has decided the menu
 * no longer applies — its content changed underneath it, or it scrolled. */
export function closeEditMenu(node: DrawnNode): void;

/** The react-reconciler instance. Escape hatch; not a stable API. */
export const Renderer: any;

declare const ReactX11: {
  createRoot: typeof createRoot;
};
export default ReactX11;

export type { ReactX11Elements };
