// The Cocoa application object — what `createRoot({ backend: 'cocoa' })`
// hands the renderer instead of an ntk connection. It answers the same
// contract the headless mock proves closed (src/testing/mock-app.js):
// createWindow / fonts / clipboard / X-stub / close, plus the event pump
// that stands in for the X socket.
//
// Two run loops. By default Node's loop is master and a timer pumps AppKit
// (design/macos.md §"Input and the run loop", option 1): input waits for the
// pump, and AppKit's modal loops (live resize, menu tracking, a drag) stall
// JS timers — but not the delegate callbacks, which is why live resize
// still relayouts: the resize event flushes the frame synchronously on its
// way through (`flushPendingFrames`, the same early-flush a click gets).
// Under the launcher (`node --import react-x11/cocoa-main`, src/cocoa/
// main.js) the app runs on a worker instead, AppKit keeps the main thread
// in a real `[NSApp run]`, and this object is fed by the bridge's batches
// (`_routeBatch`) with no pump at all (design/macos.md §"JS on a worker").
import { isMainThread } from 'node:worker_threads';

import { cssColorStraight } from 'ntk/color';

import { deliverActivate, deliverOpen } from '../application.js';
import { flushPendingFrames } from '../frames.js';
import { flushSyncWork } from '../priority.js';
import { setCompositingForTests } from '../compositing.js';
import { setScreenPolling, setScreensForTests } from '../screens.js';
import { setScaleForTests } from '../scale.js';
import { BezelStore } from './bezels.js';
import { CocoaGLArea, cocoaGLConfig, resolveCocoaGLRuntime } from './glarea.js';
import { CocoaOverlayPane } from './overlay.js';
import { CocoaDockMenu } from './dock.js';
import { CocoaGlobalMenuExport } from './globalmenu.js';
import { CocoaStatusItem } from './statusitem.js';
import { CocoaCalendars } from './calendar.js';
import { CocoaClipboard } from './clipboard.js';
import { CocoaNotifications } from './notifications.js';
import { CocoaPaneHost } from './panehost.js';
import { canHostLayers } from './panelayers.js';
import { CocoaPermissions } from './permissions.js';
import { CocoaPaneSubwindow, CocoaPaneWindow } from './panewindow.js';
import { CocoaColorSampler } from './screencolor.js';
import { CocoaFilePanels } from './filepanels.js';
import { CocoaFontManager } from './fonts.js';
import { lastInputReader } from './idle.js';
import { releaseImageUpload } from '../backend/context2d.js';
import { PanePlayer, canShowPanePlayers } from './paneplayer.js';
import { CocoaPlayer, canPlay } from './player.js';
import { canCapture, CocoaMediaCapture } from './capture.js';
import { canCodeVideo, CocoaVideoCodecs } from './videocodecs.js';
import { PaneMediaCapture, paneCaptureOffer } from './panecapture.js';
import { CocoaSurface } from './surface.js';
import { CocoaSymbols } from './symbols.js';
import { CocoaWindow, FRAME_SLACK_MS } from './window.js';
import { decodeKey, modifierMask } from './keymap.js';
import { loadNative } from './native.js';
import { requestAppKit, threadedChannel } from './threaded.js';

// The frame interval: how often a scheduled frame may paint, in ms. The
// default is the period of the display the window is on — `listScreens`
// reports each panel's `fps` (NSScreen.maximumFramesPerSecond, bridge 0.4),
// so a 120Hz panel paints every 8.3ms and a 60Hz monitor every 16.7 —
// and `createRoot({ cocoa: { frameInterval } })` overrides it for every
// window. 16 stands in where the OS cannot say (`fps: 0`) and under a
// bridge that does not report it: a 60Hz floor every Mac clears.
const RAF_INTERVAL_MS = 16;
const PUMP_INTERVAL_MS = 8;
// Threaded mode's live-resize handshake (windowkit/appkit#53): how long
// AppKit may hold a resize tick for a frame painted at the new size, in ms.
// The edge moves when the delegate returns, so the budget is how long a
// slow frame may hold the drag back. 50 covers what a large tree costs —
// the Cocoa `resize` cell measures 28ms a tick at 3,662 nodes
// (design/macos.md) — with room, where the bridge's own test met every tick
// in 3.1ms against 3ms of layout. Past three 60Hz frames an edge that waits
// reads as the drag stuttering, so a tree slower than that lets the edge
// go first and its frame land after (Flutter's Windows embedder waits up
// to 100, design/windows.md §"Resize: where the threads meet"). `createRoot({ cocoa: { resizeWait } })`
// sets it; 0 is no handshake at all.
const RESIZE_WAIT_MS = 50;
// What `createRoot({ cocoa: { paneStretch } })` and
// REACT_X11_COCOA_PANE_STRETCH take (src/cocoa/panehost.js, `_stretch`).
const PANE_STRETCH = ['behind', 'never', 'always'];
// How often the screen layout is re-read while something is watching it, in
// ms. There is no event to wait for — the bridge keeps its `NSScreen` copy
// current on macOS's notification and emits nothing (#617) — so
// `useScreens()`'s promise to re-render when a monitor is plugged in is
// kept by asking. 500 is half a second behind a replug, which is under the
// time it takes to look at the screen, against one `listScreens()` read a
// second (a lock and a few doubles on a worker, an `NSScreen.screens` walk
// on the main thread). Only while a component is subscribed:
// `createRoot({ cocoa: { screenPoll } })` sets it, 0 turns it off, and
// nothing polls in an app that never calls `useScreens()`.
const SCREEN_POLL_MS = 500;
// The floor under a re-read driven by something that is *not* a clock: a
// window reporting where it is, which a drag reports every frame and a
// display change reports once. A second is far too long to matter to a
// person and short enough that a rearrangement is noticed by the time they
// have finished moving the window (`_recheckScreens`).
const SCREEN_RECHECK_MS = 1000;

/** One frame callback; a throw is reported, not allowed to end the tick. */
function runFrame(entry, now) {
  try {
    entry.cb(now);
  } catch (err) {
    queueMicrotask(() => {
      throw err;
    });
  }
}

export class CocoaApp {
  constructor(native, options = {}) {
    this._native = native;
    this.options = options;
    // CocoaWindow._key -> CocoaWindow: the number, or on a worker the handle
    this._windows = new Map();
    this._grabWindow = null;
    this._rafQueue = []; // [{ cb, wnd, surface }]
    // the app's own frame clock, for a frame no window owns (a pane's)
    this._rafLast = 0;
    // an explicit interval applies to every window; null means each
    // window paces itself on its own display (`frameIntervalFor`)
    this._frameInterval = options.cocoa?.frameInterval ?? null;
    this._pumpInterval = PUMP_INTERVAL_MS;
    // src/desktopsettings.js's subscribers to the accessibility display
    // options — "reduce motion" — which arrive as a backend event
    this._a11yListeners = new Set();
    // the layer presenter's animations, by the id the bridge reports their
    // end under (`animation-end`, src/cocoa/presenter.js)
    this._animationEnds = new Map();
    // the one-shot that runs a frame due between two pump ticks, and when
    // it is due (`_armFrameTimer`)
    this._frameTimer = null;
    this._frameTimerAt = 0;
    this._geometryFlushQueued = false;
    this._shadowStale = new Set();
    this._pump = null;
    this._closed = false;
    // the DragSession whose gesture an NSDraggingSession is tracking; a drop
    // on one of our own windows is routed to its live payload
    this._activeDrag = null;
    // set by a quit request; read by close() to end the process
    this._quitting = false;
    // Threaded mode (`start({ channel })`): fed by the bridge's batches
    // instead of a pump. `_batching` is set while one is routed, and what
    // its inputs owe is paid once, at its end (`_routeBatch`).
    this._threaded = false;
    this._batching = false;
    this._inputOwed = false;
    this._wheeled = null;
    this._unsubscribe = null;
    const resizeWait = options.cocoa?.resizeWait ?? RESIZE_WAIT_MS;
    if (!(resizeWait >= 0) || !Number.isFinite(resizeWait)) {
      throw new TypeError(
        'react-x11: cocoa.resizeWait is a number of milliseconds, 0 for ' +
          `none — got ${resizeWait}.`,
      );
    }
    this._resizeWait = resizeWait;
    // How a `<Frame>` pane's last frame is shown while the frame of the
    // size its layer was just given is on its way (src/cocoa/panehost.js,
    // `_stretch`): 'behind' stretches it across once the pane falls behind
    // `resizeWait`, 'never' keeps it at its size however late the pane is,
    // and 'always' stretches it both ways. Apart from `resizeWait`, which
    // is also how long AppKit holds the window's edge for a frame, so a
    // pane that is never to be stretched would otherwise need a budget
    // that held the drag back as long.
    const paneStretch =
      options.cocoa?.paneStretch ??
      (process.env.REACT_X11_COCOA_PANE_STRETCH || 'behind');
    if (!PANE_STRETCH.includes(paneStretch)) {
      throw new TypeError(
        'react-x11: cocoa.paneStretch (REACT_X11_COCOA_PANE_STRETCH) is ' +
          `one of ${PANE_STRETCH.join(', ')} — got ${paneStretch}.`,
      );
    }
    this._paneStretch = paneStretch;

    // The activation policy has to be fixed before the app finishes
    // launching — a Regular launch registers a Dock tile, so an agent app
    // that switched afterwards would already have flashed its icon — and
    // `listScreens` below is the first native call that launches it. So the
    // policy goes first, through `initApp`'s option (bridge >= 0.5), and
    // only when the root asked for one: a bridge without the option, or a
    // fake, is left alone.
    //
    // A `<Frame>` pane asks for one without being told: 'prohibited'. Its
    // pixels are the host's to show, it makes no NSWindow (`createWindow`)
    // and it runs no NSApplication, so nothing of it may be an app the user
    // sees — and launched Regular, the bridge's default, every pane was a
    // `node` tile of its own in the Dock and in ⌘-Tab, one per tab of a
    // browser. Prohibited rather than accessory because a pane must not be
    // activated either: the host window has the focus and forwards it.
    const pane = options.pane ?? process.env.REACT_X11_FRAME === '1';
    const policy =
      options.cocoa?.activationPolicy ?? (pane ? 'prohibited' : undefined);
    // Under the launcher (src/cocoa/main.js) the app launched before this
    // code ran, so the policy is a switch after the fact, and a Regular
    // launch has already registered its Dock tile. The bridge publishes
    // what the app launched as, and takes the launch policy from
    // APPKIT_ACTIVATION_POLICY (windowkit/appkit#67): a mismatch is said,
    // with the variable that fixes it.
    if (policy != null && threadedChannel()) {
      const launched = native.activationPolicy?.();
      if (
        launched &&
        launched !== policy &&
        process.env.NODE_ENV !== 'production'
      ) {
        console.warn(
          `react-x11: cocoa.activationPolicy is '${policy}', but the app ` +
            `launched as '${launched}' — under react-x11/cocoa-main it is up ` +
            'before its code runs. Start it with ' +
            `APPKIT_ACTIVATION_POLICY=${policy} to launch as '${policy}'.`,
        );
      }
    }
    if (policy != null && typeof native.initApp === 'function') {
      native.initApp({ activationPolicy: policy });
    }

    const screens = native.listScreens();
    this.scale = screens[0]?.scale ?? 1;
    this._screens = screens;
    // …and how the layout stays current, because nothing pushes it: the
    // bridge republishes its copy on macOS's own notification but emits no
    // event, so this side asks — before a placement reads the layout, when
    // a window reports a move, and on a clock while `useScreens()` has a
    // subscriber (`refreshScreens`, #617). `_screensAt` is when the last
    // read happened, which is what throttles the ones that are not clocks.
    this._screensAt = performance.now();
    this._screenTimer = null;
    const screenPoll = options.cocoa?.screenPoll ?? SCREEN_POLL_MS;
    if (!(screenPoll >= 0) || !Number.isFinite(screenPoll)) {
      throw new TypeError(
        'react-x11: cocoa.screenPoll is a number of milliseconds, 0 for ' +
          `none — got ${screenPoll}.`,
      );
    }
    this._screenPoll = screenPoll;
    setScreenPolling(this, {
      revalidate: () => this.refreshScreens(),
      watched: (on) => this._pollScreens(on),
    });

    // The name the Dock, ⌘-Tab and the menu bar print. An unbundled
    // process is registered with LaunchServices under its executable —
    // `node` — and this renames that record; a bundle's Info.plist wins
    // (the bridge answers false and leaves it).
    const appName = options.cocoa?.appName;
    if (appName != null && typeof native.setAppName === 'function') {
      native.setAppName(String(appName));
    }

    // The Dock menu (src/cocoa/dock.js), installed by `useLauncherMenu`.
    this._dockMenu = new CocoaDockMenu(this);
    // The tray items (src/cocoa/statusitem.js), by the bridge's handle —
    // which is what a click event names them by.
    this._statusItems = new Map();
    // `<video src>`'s players (src/cocoa/player.js), by the bridge's id — what
    // a `player-*` event names them by. `createPlayer` is there only over a
    // bridge that plays (@windowkit/appkit's player verbs): its presence is
    // what `useSupports('mediaPlayback')` and `<video src>` ask
    // (src/mediaplayback.js), so an app over an older bridge, or a test's
    // fake without them, refuses `src` the way X11 does.
    //
    // A `<Frame>` pane plays nothing itself. It runs no NSApplication, so
    // nothing pumps the bridge's events there: AVFoundation opened the item
    // and its `player-*` events never arrived, and a page's video sat on
    // its poster as a player nobody could start. A host that plays for it
    // says so in the hello, and `attachPaneChannel` puts the pane's player
    // here then (src/cocoa/paneplayer.js); one that does not leaves a pane
    // refusing `src`, its poster shown and `onError` told.
    this._players = new Map();
    if (canPlay(native) && !pane) {
      this.createPlayer = (src, options) => new CocoaPlayer(this, src, options);
    }
    // What a player would play, a type's codecs counted
    // (`canPlayMediaType`): AVFoundation's answer, which needs no
    // NSApplication, so a pane asks its own bridge — the host's player is
    // the same machine's AVFoundation.
    if (typeof native.playerCanPlayType === 'function') {
      this.canPlayType = (type) => native.playerCanPlayType(type);
    }
    // Cameras, microphones, the audio out and screenshots
    // (src/cocoa/capture.js), where the bridge has the capture verbs: the
    // rung src/media/capture.js asks first, and its presence is what
    // `useDesktopCapability('camera')` and the rest answer. Not in a
    // `<Frame>` pane, which has no layers for a camera's preview and must
    // not run a second audio engine beside the host's echo canceller: a host
    // that captures for it says so in the hello, and `attachPaneChannel`
    // puts the host's rung here then (src/cocoa/panecapture.js).
    if (canCapture(native) && !pane) {
      this.mediaCapture = new CocoaMediaCapture(this);
    }
    // H.264 and HEVC coded a frame at a time (src/cocoa/videocodecs.js),
    // where the bridge has VideoToolbox's verbs: the rung
    // src/media/videocodecs.js asks. In a `<Frame>` pane too, unlike capture
    // and players: VideoToolbox needs no AppKit, so a pane codes its own.
    if (canCodeVideo(native)) this.videoCodecs = new CocoaVideoCodecs(native);

    // 'surface' (the measured default) or 'layers' — the retained CALayer
    // presenter, opt-in while design/macos.md's measure-first gate is open.
    this._presenterMode =
      options.cocoa?.presenter ??
      process.env.REACT_X11_COCOA_PRESENTER ??
      'surface';
    // With the surface presenter, whether the nodes that animate get a
    // layer of their own above the bitmap (src/cocoa/promotion.js). On by
    // default — an animation the render server runs survives a busy JS
    // thread, and the bitmap keeps the frame for everything else — where
    // the bridge draws a layer's colour and a rastered one the same, which
    // it says with `colorSpace()` (@windowkit/appkit >= 0.5.1, the range
    // package.json asks for): before it a layer's colour was Generic RGB
    // against sRGB surfaces, and a node moving between its layer and the
    // bitmap changed shade on the way.
    // Off (`cocoa.promote: false`, REACT_X11_COCOA_PROMOTE=0) keeps every
    // animation on the frame clock, which is what the presenter bench's
    // `surface` column measures; on (`true`, `=1`) is on regardless.
    const promoteEnv = process.env.REACT_X11_COCOA_PROMOTE;
    this._promote =
      options.cocoa?.promote ??
      (promoteEnv === '1' ||
        (promoteEnv !== '0' && native.colorSpace?.() === 'sRGB'));

    // the app's own bridge, so an app over a fake one (the tests) needs no
    // real bridge on the machine — the manager's default loads it only when
    // it is built standalone
    this.fonts = new CocoaFontManager(native, { scale: this.scale });
    // `<image src={{ symbol }}>`'s names are SF Symbols here (src/symbols.js)
    this.symbols = new CocoaSymbols(native);

    // Native open/save panels (src/cocoa/filepanels.js). Present exactly
    // when the bridge has them (>= 0.5), and its presence is what puts the
    // top rung on src/filedialog.js's ladder for this app — a fake bridge
    // without `openPanel`, or an older one, leaves the ladder as it was.
    this.filePanels =
      typeof native.openPanel === 'function' &&
      typeof native.savePanel === 'function'
        ? new CocoaFilePanels(this)
        : null;

    // A window that is not the active one does not track the pointer here:
    // no `:hover`, no enter or leave, no motion, until it is the active one
    // again (`EventManager.hoverLive`). The platform's convention and not
    // X11's, where every toolkit hovers in a window without the keyboard.
    this.hoverNeedsActiveWindow = true;

    // Shortcuts are pressed with ⌘ here (src/keysyms.js `primaryModifier`):
    // the text controls' Undo/Cut/Copy/Paste/Select All answer ⌘ rather
    // than ⌃, and the edit menu prints them the way a Mac menu does. The
    // menu bar already read a chord's `Control` as ⌘ (cocoa/globalmenu.js);
    // this is the same rule for everything else that reads one. Text is
    // edited the Mac way with it too: ⌥ moves by word, ⌘ to the ends of a
    // line and the document, ⌃ is Emacs's (src/nodes/textkeys.js).
    this.primaryModifier = 'Super';

    // AppKit-rendered control bezels. Its *presence* is the capability:
    // `useSupports('nativeControls')` and the widget set's `controls:
    // 'auto'` policy both test for this property, so a backend without it
    // (X11, the headless mock) draws the themed controls with no further
    // branching.
    this.nativeBezels = new BezelStore(native, {
      answersLater: () => this._threaded,
    });

    // macOS privacy authorizations (src/cocoa/permissions.js). Present
    // exactly when the bridge has them (>= 0.5), and its presence is the
    // rung src/permissions.js finds for this app.
    this.permissions =
      typeof native.authorizationStatus === 'function' &&
      typeof native.requestAuthorization === 'function'
        ? new CocoaPermissions(native)
        : null;

    // The notification centre (src/cocoa/notifications.js). Present exactly
    // when the bridge has it (>= 0.5); whether it can *deliver* — a bundle
    // id — is its own `available()`, the second gate the ladder asks.
    this.notifications =
      typeof native.postNotification === 'function' &&
      typeof native.notificationSettings === 'function'
        ? new CocoaNotifications(this)
        : null;

    // EventKit (src/cocoa/calendar.js). Present exactly when the bridge has
    // it (>= 0.8), and its presence is the top rung of
    // src/desktopcalendar.js's ladder for this app — an older bridge leaves
    // the ladder to find `osascript` instead, which answers the same
    // questions out of the same framework.
    this.calendars =
      typeof native.calendars === 'function' &&
      typeof native.eventsBetween === 'function'
        ? new CocoaCalendars(this)
        : null;

    // The system colour sampler, `NSColorSampler` (src/cocoa/screencolor.js).
    // Present exactly when the bridge has it (>= 0.9), and its presence is
    // the top rung of src/screencolor.js's ladder for this app — an older
    // bridge leaves that ladder where it was, which on this backend is no
    // rung at all: `useEyedropper().supported` stays false and a picker
    // draws no dropper button.
    this.colorSampler =
      typeof native.sampleScreenColor === 'function'
        ? new CocoaColorSampler(native)
        : null;

    // How long since anybody touched the Mac, which is what `useIdle()`
    // asks of an app with no X server behind it (src/idle.js): the bridge's
    // `lastInputMs` where it has one, `ioreg` where it does not
    // (src/cocoa/idle.js, #938).
    this.lastInputMs = lastInputReader(native);

    // The GL policy, glbackend.js's shape. No GLX exists here, so the
    // default is 'auto' (the direct backend where the runtime loads);
    // useSupports('shaders') stays false until the first <glarea> resolves
    // the runtime and settles _glCapsResolved.
    this.glPolicy = { mode: options.glPolicy ?? 'auto' };
    this._cocoaGL = null;

    // the global-menu exports, newest active: the macOS menu bar is one per
    // app, so the most recent MenuBar owns it (per-focused-window switching
    // is the follow-up — design/macos.md §Menus)
    this._globalMenus = [];
    this._activeGlobalMenu = null;

    // Frame-pane mode: this process renders a pane whose pixels a host
    // composites (REACT_X11_FRAME is what the Frame host sets on the fork).
    this._paneMode = pane;
    this._paneSend = null;
    // the pane's own window, the one the host lays out and forwards to
    this._paneWindow = null;
    // What the pane's other windows said before the host was listening
    // (`_postWindow`), until its first pane-rect.
    this._paneOutbox = [];

    // The X stub: just enough for the modules that carry an X escape hatch
    // to no-op the way they do against the headless mock.
    const listeners = {};
    this.X = {
      display: { screen: [{ root: 1 }] },
      keycode2keysyms: {},
      InternAtom: (onlyIfExists, name, cb) => {
        if (!this._atoms.has(name)) {
          this._atoms.set(name, 1000 + this._atoms.size);
        }
        cb(null, this._atoms.get(name));
      },
      ConfigureWindow() {},
      SendClientMessage() {},
      on(event, fn) {
        (listeners[event] ??= []).push(fn);
      },
      emit(event, ...args) {
        for (const fn of listeners[event] ?? []) fn(...args);
      },
    };
    this._atoms = new Map();

    // ntk's clipboard shape over `NSPasteboard.general`, the one pasteboard
    // and CLIPBOARD's — every other selection is one nobody here can paste
    // from (src/cocoa/clipboard.js says why).
    this.clipboard = new CocoaClipboard(this, native);
  }

  _parseColor(value) {
    return typeof value === 'string' ? cssColorStraight(value) : null;
  }

  /**
   * A question only AppKit can answer, as a promise: asked in the call on
   * the main thread, and through a callback from a worker — the bridge's
   * rule for every read that has to ask AppKit rather than read what it
   * published (windowkit/appkit#51).
   */
  _ask(verb, ...args) {
    const native = this._native;
    if (!this._threaded) return Promise.resolve(native[verb](...args));
    return new Promise((resolve) => native[verb](...args, resolve));
  }

  findArgbVisual() {
    // every Cocoa window composites; the "visual" is a formality
    return { visual: 1, depth: 32 };
  }

  createWindow(attributes = {}) {
    // A frame pane's window: no NSWindow at all — the pane paints into
    // shared IOSurfaces and the HOST composites them (src/cocoa/
    // panewindow.js). Chosen by the same prop the X11 pane uses.
    if (this._paneMode && attributes.embeddable) {
      const wnd = new CocoaPaneWindow(this, attributes);
      if (!this._paneWindow || this._paneWindow.destroyed) {
        this._paneWindow = wnd;
        // its animations on layers the host makes, where it offered to
        wnd._enableLayers();
      }
      return wnd;
    }
    // Any other window a pane makes — a menu, a tooltip, a dialog — is
    // drawn here and shown by the host, which has the NSApplication this
    // process does not (#824). An NSWindow made here exists and is never on
    // glass.
    if (this._paneMode && !attributes.parent) {
      return new CocoaPaneSubwindow(this, attributes);
    }
    if (attributes.parent) {
      // A parented "window" here is a GL child surface — GlAreaNode's
      // contract, the one child-window consumer this backend has. It is a
      // sublayer, not an NSWindow; nested <window> elements proper are
      // still not supported.
      if (attributes.parent instanceof CocoaWindow) {
        return new CocoaGLArea(this, attributes);
      }
      throw new Error(
        'react-x11: nested <window> elements are not supported on the ' +
          'cocoa backend yet — track docs/macos.md.',
      );
    }
    return new CocoaWindow(this, attributes);
  }

  /**
   * The `<glarea>` config seam (src/glnodes.js): resolve the GL runtime and
   * answer which rung of the API ladder this area draws through. See
   * src/cocoa/glarea.js for the ladder.
   */
  chooseGLConfig(spec) {
    return cocoaGLConfig(this, spec);
  }

  /**
   * The pane a `<glarea>`'s children are drawn on (src/gloverlay.js): one
   * transparent layer above the surface's, which Core Animation composites —
   * so the overlay blends with the GL frame here, where an X11 pane is an
   * opaque child window. Having this at all is how the overlay knows.
   */
  createOverlayPane(attributes) {
    return new CocoaOverlayPane(this, attributes);
  }

  /**
   * That a `<glarea>`'s children each take a pane of their own here, as on
   * X11, rather than one pane over the whole surface: Core Animation stacks
   * the layers (`CocoaOverlayPane.stackAt`), and each is only as big as its
   * child, so a minimap's viewport moving pushes the minimap's pixels and
   * not the surface's (src/gloverlay.js).
   */
  get overlaysPerChild() {
    return true;
  }

  /**
   * The Frame host seam (src/frame/index.js): a pane's composited region
   * in this window. Its presence is what routes <Frame> to the shared-
   * memory pane path instead of the X foreign-window embed. `send` is the
   * pane's channel, for the windows the pane makes besides its own: a pane
   * process runs no AppKit, so they are made here (src/cocoa/panehost.js).
   */
  createPaneHost(wnd, { send } = {}) {
    return new CocoaPaneHost(this, wnd, { send });
  }

  /**
   * Whether this app makes the layers a pane's promoted nodes and lifted
   * parts stand on (src/cocoa/panelayers.js), and what its bridge takes for
   * them: the transform forms, and shape layers. Null where it does not —
   * promotion off here, or a bridge that cannot show a raster by id. What a
   * `<Frame>` tells its pane in the hello.
   */
  get layersForPanes() {
    if (this._paneMode || !this._promote || !canHostLayers(this._native)) {
      return null;
    }
    const native = this._native;
    return {
      forms: native.transformForms?.() ?? null,
      shapes:
        typeof native.createShapeLayer === 'function' &&
        typeof native.setShapeProps === 'function',
    };
  }

  /**
   * Whether this app plays a pane's `<video src>` for it — the pane host
   * makes the player and sends its frames down (src/cocoa/paneplayer.js).
   * What a `<Frame>` tells its pane in the hello.
   */
  get playsForPanes() {
    return !this._paneMode && canPlay(this._native);
  }

  /**
   * What this app captures for a pane — the verbs and features of its
   * capture rung, which the pane host answers from (src/cocoa/panecapture.js)
   * — or null where it has none. Whatever the rung is: a test's
   * `fakeMediaDevices` on the host serves its panes as the bridge's rung
   * does. What a `<Frame>` tells its pane in the hello.
   */
  get capturesForPanes() {
    if (this._paneMode || !this.mediaCapture) return null;
    return paneCaptureOffer(this.mediaCapture);
  }

  /**
   * Whether this backend drops a control's menu as the platform's own — a
   * bridge with `popUpMenu` (@windowkit/appkit 0.20) — rather than a drawn
   * `<popup>` sized as one. What `<Select>` asks before it opens.
   */
  get nativePopUpMenus() {
    return typeof this._native?.popUpMenu === 'function';
  }

  /**
   * The platform's own menu, dropped from a control in one of this app's
   * windows as an NSPopUpButton's drops: the item `spec.selected` placed
   * over `spec.frame` and checked, the menu at least the frame's width.
   * `spec` is the bridge's (`items`, `selected`, `fontSize`, `fontFamily`,
   * `appearance`, `rtl`) with `frame` in the window's device pixels, which
   * every rect on this side is. `onAnswer(id | null)` hears the item chosen,
   * or null for a menu dismissed, once; the frame that answer causes goes
   * out with it. Returns a function that cancels the menu.
   *
   * Opened on a microtask, after the input that asked for it has been
   * answered and painted: in pump mode the menu's tracking holds this thread
   * from the call to the choice, and the press that opened it should be on
   * glass before it does. From a worker the call returns at once.
   *
   * A pane has no NSWindow to drop it from, so in a pane the host does,
   * over the pane's place in its window (`CocoaPaneHost.popUpMenu`).
   */
  popUpMenu(wnd, spec, onAnswer) {
    let answered = false;
    const answer = (id) => {
      if (answered) return;
      answered = true;
      onAnswer(id ?? null);
      this._afterInput();
    };
    if (this._paneMode) return this._paneMenu(wnd, spec, answer);
    let cancelled = false;
    let handle = null;
    queueMicrotask(() => {
      if (cancelled || this._closed || !wnd || wnd.destroyed) {
        answer(null);
        return;
      }
      const s = wnd.scale ?? this.scale;
      handle = this._native.popUpMenu(
        wnd._h,
        { ...spec, frame: spec.frame.map((v) => v / s) },
        (id) => answer(id),
      );
    });
    return () => {
      if (answered) return;
      cancelled = true;
      if (handle) this._native.cancelPopUpMenu?.(handle);
    };
  }

  /** A pane's menu, asked of the host: `pane-menu` with the frame in the
   *  window it is in, `pane-menu-answer` back. */
  _paneMenu(wnd, spec, answer) {
    const menu = (this._paneMenuSeq = (this._paneMenuSeq ?? 0) + 1);
    (this._paneMenus ??= new Map()).set(menu, answer);
    this._paneSend?.({
      type: 'pane-menu',
      menu,
      // the pane's own window is the one the host knows as the pane
      ...(wnd && wnd !== this._paneWindow && { window: wnd.windowId }),
      spec,
    });
    return () => {
      if (this._paneMenus?.has(menu)) {
        this._paneSend?.({ type: 'pane-menu-cancel', menu });
      }
    };
  }

  /**
   * The offscreen-surface seam `react-x11/ntk`'s `Surface` dispatches on:
   * ntk's `Surface` contract over a CG bitmap (src/cocoa/surface.js). Its
   * presence is what makes `new Surface(app, { width, height })` answer a
   * surface here rather than ntk's pixmap, which needs an X connection — a
   * backend without the method gets ntk's, so an X app is never asked.
   */
  createSurface(options) {
    return new CocoaSurface(this, options);
  }

  /**
   * A surface whose pixels a layer can show as they are, for a
   * `LayerSurface` (src/layersurface.js): a CG bitmap over an IOSurface.
   * Null over a bridge that cannot make one, and the `LayerSurface` keeps
   * to an ordinary surface.
   */
  createSharedSurface(options) {
    const n = this._native;
    if (
      typeof n.createSurfaceIOSurface !== 'function' ||
      typeof n.setLayerContentsIOSurface !== 'function'
    ) {
      return null;
    }
    return new CocoaSurface(this, { ...options, shared: true });
  }

  /**
   * The formats a `VideoFrames` sink is cheapest in here, first to last
   * (`preferredFormats`, src/videoframes.js). Over a bridge with video
   * surfaces a YCbCr frame goes onto a layer as it is and into a bitmap
   * through the bridge's own conversion, so NV12 — what a hardware decoder
   * emits — is first; without them every frame is converted in JavaScript on
   * its way to a `putImageData`, and BGRA is the one that costs least.
   */
  videoFormats() {
    if (typeof this._native.writeVideoSurface !== 'function') return ['BGRA'];
    return ['NV12', 'I420', 'BGRA'];
  }

  /**
   * A `<video>`'s frame into `surface` — its drawn presentation, a
   * `CocoaSurface` at the frame's size — in the bridge's code: a copy for
   * BGRA, and for YCbCr a conversion that keeps the colours Core Animation
   * shows the same frame in on a layer (`writeVideoSurface`), so a video
   * moving between the two does not change shade. False over a bridge
   * without the verb, and the frame is converted in JavaScript instead
   * (src/nodes/video.js).
   */
  writeVideoFrame(surface, sink, frame) {
    const native = this._native;
    const handle = surface?._surfaceHandle;
    if (typeof native.writeVideoSurface !== 'function' || !handle) return false;
    native.writeVideoSurface(handle, sink.format, frame.planes, {
      strides: frame.strides,
      width: sink.width,
      height: sink.height,
      colorSpace: sink.colorSpace,
      range: sink.range,
    });
    return true;
  }

  /**
   * The release seam for an `Image`'s upload (`freeImage`, src/imagesource.js).
   * `ctx.drawImage(image)` here composites from a CG bitmap made for the
   * Image on its first draw, which ntk's `Image.destroy()` — written for X,
   * where the upload is a pixmap it tracks itself — cannot see; an owner
   * letting go of an Image calls this too, and the bitmap is freed on the
   * call. An Image nobody releases takes its bitmap with it when collected.
   */
  releaseImage(image) {
    releaseImageUpload(image);
  }

  /**
   * The `useGlobalMenu` transport seam: same owner shape as the D-Bus
   * GlobalMenuExport (start/stop/update), pointed at the macOS menu bar.
   */
  createGlobalMenuExport(options) {
    return new CocoaGlobalMenuExport(this, options);
  }

  _registerGlobalMenu(exporter) {
    this._globalMenus.push(exporter);
    this._activeGlobalMenu = exporter;
  }

  _unregisterGlobalMenu(exporter) {
    this._globalMenus = this._globalMenus.filter((e) => e !== exporter);
    if (this._activeGlobalMenu === exporter) {
      this._activeGlobalMenu = this._globalMenus.at(-1) ?? null;
      if (this._activeGlobalMenu) this._activeGlobalMenu._install();
      else this._native.setMainMenu([{ title: 'App', items: [] }]);
    }
  }

  /**
   * What the machine can do, `useSupports('shaders')`'s slow half: ntk
   * settles this during its connect handshake, and here it settles on the
   * first ask — watchDirectGL calls it exactly when a component subscribes
   * before any <glarea> forced the probe (src/glbackend.js).
   */
  glCapabilities() {
    return resolveCocoaGLRuntime(this).then(
      () => this._glCapsResolved,
      () => this._glCapsResolved,
    );
  }

  _registerWindow(wnd) {
    this._windows.set(wnd._key, wnd);
  }

  /**
   * Re-read the screen layout and publish it if the desk has changed — the
   * answer to a monitor plugged in, unplugged, rearranged, woken or made
   * primary (#617). Returns whether anything moved.
   *
   * **`listScreens()` is always current; this side's copy was not.** The
   * bridge republishes its `NSScreen` snapshot on
   * `NSApplicationDidChangeScreenParametersNotification` and answers a
   * pump-mode call from AppKit live — what was read once and kept forever
   * is `_screens`, taken in the constructor. So the whole fix is to ask
   * again, and the read is cheap enough to ask on demand: before a
   * placement clamps a popup to a monitor (`availableArea` through
   * `setScreenPolling`), when a window reports a move (`_recheckScreens`),
   * and on a clock while `useScreens()` is mounted (`_pollScreens`).
   *
   * Public, and the seam for an app that knows before any of those do —
   * `app.refreshScreens()` publishes whatever the OS says right now.
   *
   * **The app's scale is not re-derived.** Every rect this backend speaks
   * in is points × `app.scale`, fixed at startup, and a window's origin,
   * an event's coordinates and a surface's pixels all already exist in
   * that space; moving it under them is a different and much larger change
   * than re-reading a layout. The layout is converted at the scale the rest
   * of the app uses, which is what keeps `monitorAt()` answering with the
   * head a window is actually on (see `screenLayout`).
   */
  refreshScreens() {
    if (this._closed) return false;
    this._screensAt = performance.now();
    let screens = null;
    try {
      screens = this._native.listScreens?.();
    } catch {
      // a bridge going away, or a fake with nothing to say
      return false;
    }
    // An empty answer is "could not tell", never "no displays": a Mac with
    // the lid shut and no panel attached still has the desk it had, and
    // publishing nothing would take every monitor out from under
    // `availableArea` and size the next window against the void.
    if (!screens?.length) return false;
    if (sameScreens(screens, this._screens)) return false;
    this._screens = screens;
    setScreensForTests(this, screenLayout(screens, this.scale));
    // A monitor's refresh rate can change under a window that never moved —
    // a mode switch, a panel woken at 60Hz — and a window's clock is read
    // from this list rather than kept by the display (`frameIntervalFor`).
    for (const wnd of this._windows.values()) {
      if (!wnd.destroyed) wnd._refreshFrameInterval?.();
    }
    return true;
  }

  /**
   * The layout, re-read at most once every `SCREEN_RECHECK_MS`.
   *
   * For the signals that mean "something about the desk may have moved"
   * rather than "it did": a window reporting its position, which a drag
   * reports every frame and a display change reports once. Plugging a
   * monitor in moves the windows that were on it, so this is the one place
   * the OS does tell us something — it just does not say what.
   */
  _recheckScreens() {
    if (performance.now() - this._screensAt < SCREEN_RECHECK_MS) return false;
    return this.refreshScreens();
  }

  /**
   * The layout on a clock, while something is subscribed to it.
   *
   * `useScreens()` says it re-renders when a monitor is plugged in or
   * unplugged and when the arrangement changes. On X11 that is a RandR
   * event; here there is nothing to wait for, so while a component is
   * watching, this asks every `cocoa.screenPoll` ms — on an unref'd timer,
   * which never holds the process open and never wakes an app that is
   * waiting on nothing else. An app that never calls `useScreens()` pays
   * nothing at all: the paths where a stale layout is visible ask for
   * themselves.
   *
   * Started and stopped by the session as the first subscriber arrives and
   * the last one leaves (`setScreenPolling`), so a hook that unmounts takes
   * the clock with it.
   */
  _pollScreens(on) {
    if (this._screenTimer) {
      clearInterval(this._screenTimer);
      this._screenTimer = null;
    }
    if (!on || this._closed || !(this._screenPoll > 0)) return;
    this._screenTimer = setInterval(
      () => this.refreshScreens(),
      this._screenPoll,
    );
    this._screenTimer.unref?.();
  }

  /**
   * How often `wnd` may paint, in ms: the explicit `frameInterval` when the
   * root was given one, else the period of the screen under the window's
   * centre — the display's own rate is the only honest cadence, and on a
   * desk with a 120Hz panel and a 60Hz monitor the two windows differ. A
   * window on no screen (mid-drag between two, or off the edge) and a
   * screen the OS reports no rate for take the primary's, then 16ms.
   */
  frameIntervalFor(wnd) {
    if (this._frameInterval != null) return this._frameInterval;
    const s = this.scale;
    const screens = this._screens ?? [];
    let screen = null;
    if (wnd) {
      const cx = (wnd.x + wnd.width / 2) / s;
      const cy = (wnd.y + wnd.height / 2) / s;
      screen =
        screens.find(
          (sc) =>
            cx >= sc.x &&
            cx < sc.x + sc.width &&
            cy >= sc.y &&
            cy < sc.y + sc.height,
        ) ?? null;
    }
    const fps = screen?.fps || screens[0]?.fps || 0;
    return fps > 0 ? 1000 / fps : RAF_INTERVAL_MS;
  }

  /**
   * Bring this app and one of its windows to the front — the cocoa answer to
   * `activateWindow()` (src/activate.js), the raise a deep link's
   * `useAppOpen`/`useAppActivate` handler performs.
   *
   * There is no window manager here and no `_NET_ACTIVE_WINDOW` to send:
   * `activateApp()` is `NSApp.activate` and `showWindow(h, true)` re-issues
   * `makeKeyAndOrderFront:`, which is the whole of a raise on this backend.
   * The X11 path weighs a launch timestamp against focus-stealing
   * prevention; macOS has no such negotiation from a client, so the
   * timestamp is not a parameter here.
   *
   * `target` is whatever `activate.js` resolved — a `CocoaWindow`, the
   * `WindowNode` that owns one, or nothing when there is no window to raise.
   * Returns whether a window was actually raised, matching the X path's
   * "was the request issued" contract (and so *not* the false success the
   * no-op `X.SendClientMessage` stub would report).
   */
  raiseWindow(target) {
    if (this._closed) return false;
    const wnd = target && target._h != null ? target : (target?.window ?? null);
    if (!wnd || wnd.destroyed || wnd._h == null) return false;
    this._native.activateApp();
    this._native.showWindow(wnd._h, true);
    return true;
  }

  // --- the Dock tile ---------------------------------------------------------

  /**
   * The badge on the Dock tile — `setBadge()`'s first rung (src/launcher.js),
   * which finds it by this method's presence. `null` clears.
   */
  setDockBadge(label) {
    this._native.setDockBadge(label == null ? null : String(label));
  }

  /**
   * The menu behind a right-click on the launcher icon — `useLauncherMenu()`.
   * Here the launcher is the Dock, which is why the AppKit call below keeps
   * its own name: `_native.setDockMenu` *is* what Apple calls it.
   */
  setLauncherMenu(items) {
    this._dockMenu.update(items);
  }

  /**
   * Bounce the Dock icon until the app is activated — the cocoa answer to a
   * window's `demands_attention` state (src/cocoa/window.js `setWmState`).
   * AppKit ignores the request while the app is already active, which is
   * the same outcome a window manager gives a focused window's urgency.
   */
  requestAttention() {
    return this._native.requestUserAttention('critical');
  }

  cancelAttention(requestId) {
    this._native.cancelUserAttention(requestId);
  }

  // --- the tray --------------------------------------------------------------

  /**
   * An `NSStatusItem` — `useTray()`'s mechanism, found by this method's
   * presence (the X11 backend has none, and the hook says so). Returns the
   * item; `remove()` on it is the whole of its teardown.
   */
  createStatusItem(options) {
    const item = new CocoaStatusItem(this, options);
    this._statusItems.set(item.handle, item);
    const remove = item.remove.bind(item);
    item.remove = () => {
      this._statusItems.delete(item.handle);
      remove();
    };
    return item;
  }

  /** A `menu-activate` tagged `status`: the item whose menu owns the id. */
  _routeStatusMenu(id) {
    for (const item of this._statusItems.values()) {
      if (item.owns(id)) return item.activate(id);
    }
  }

  /**
   * The pane's end of the frame channel (childmain hands it over,
   * feature-detected so the X11 pane path never notices): geometry, input
   * and the host's word that it has looked a present up come in,
   * pane-present and pane-cursor go out. `players` is the
   * host's word that it plays the pane's `<video src>`s, which makes
   * `createPlayer` here — before the pane's first render, which asks.
   * `capture` is the host's offer to capture for the pane
   * (`capturesForPanes`), which makes `mediaCapture` here, for the same
   * reason. `displayScale` is the scale the host's window is drawn at,
   * taken here for the same reason again (`adoptPaneScale`).
   */
  attachPaneChannel(
    channel,
    { players = false, capture = null, displayScale, layers = null } = {},
  ) {
    if (!this._paneMode) return;
    this.adoptPaneScale(displayScale);
    // the host's offer to make this pane's layers (`layersForPanes`)
    this._paneLayers = layers;
    this._paneSend = (msg) => {
      try {
        channel.send(msg);
      } catch {
        // the host is going away; its shutdown owns the rest
      }
    };
    if (players && canShowPanePlayers(this._native)) {
      this.createPlayer = (src, options) => new PanePlayer(this, src, options);
    }
    if (capture) this.mediaCapture = new PaneMediaCapture(this, capture);
    if (layers) this._paneWindow?._enableLayers();
    channel.onMessage((msg) => {
      // an animation on a layer the host made for this pane ran out
      // (`HostedLayers`): the end the bridge reports for one of ours
      if (msg?.type === 'pane-animation-end') {
        this._animationEnds.get(msg.id)?.(msg.ev ?? { id: msg.id });
        return;
      }
      // and so is capture
      if (
        typeof msg?.type === 'string' &&
        msg.type.startsWith('pane-capture')
      ) {
        this.mediaCapture?._fromHost?.(msg);
        return;
      }
      // a player is the app's, not a window's
      if (msg?.type === 'pane-player-event') {
        this._players.get(msg.player)?._event(msg.ev);
        return;
      }
      if (msg?.type === 'pane-player-frame') {
        this._players.get(msg.player)?._frame(msg);
        return;
      }
      const pane = this._paneWindow ?? [...this._windows.values()][0];
      if (!pane) return;
      if (msg?.type === 'pane-shown') {
        // the host has looked up this window's presents to `seq`, so the
        // buffers they named may go (`CocoaPaneWindow._releaseRing`)
        const wnd = msg.window != null ? this._windows.get(msg.window) : pane;
        wnd?._shown?.(msg.seq);
      } else if (msg?.type === 'pane-layers-shown') {
        pane._layersShown?.(msg.seq);
      } else if (msg?.type === 'pane-rect') {
        this.adoptPaneScale(msg.displayScale);
        pane.setPaneSize(msg.width, msg.height, msg.scale, msg.screen);
        if (typeof msg.live === 'boolean') pane.setLive(msg.live);
        this._flushPaneOutbox();
        this._afterInput();
      } else if (msg?.type === 'pane-live') {
        pane.setLive(msg.live === true);
      } else if (msg?.type === 'pane-menu-answer') {
        const answer = this._paneMenus?.get(msg.menu);
        this._paneMenus?.delete(msg.menu);
        answer?.(msg.id ?? null);
      } else if (msg?.type === 'pane-event') {
        // input on one of the windows the host shows for this pane names
        // it; the pane's own is the one that names none
        const wnd = msg.window != null ? this._windows.get(msg.window) : pane;
        if (!wnd || wnd.destroyed) return;
        if (msg.name === 'resize') wnd._hostGeometry?.(msg.ev);
        // a close request answers with `preventDefault`, which did not
        // survive the channel
        else if (msg.name === 'close')
          wnd.emit('close', { ...msg.ev, preventDefault() {} });
        else wnd.emit(msg.name, msg.ev);
        this._afterInput();
      }
    });
  }

  /**
   * The scale of the window a pane is shown in, as the host says it — in
   * the hello and in every pane-rect — made this process's. Returns whether
   * it moved.
   *
   * A pane process reads the screens when it starts, and the host read
   * them when it did. Across a change of the desk between the two the
   * answers differ: a browser's tabs drawn at 2x and a page forked for a
   * new tab after the desk went to 1x — a mirror set for a projector — was
   * laid out at 1x in a frame the host showed at 2x, every length in it
   * half what it is beside the tabs, and every click it was sent landing
   * at twice the distance. A pane has no window on a screen of its own;
   * the host's window is its display, and its scale is the one everything
   * here multiplies by: the layout, the fonts, the windows the pane opens,
   * the screen layout their popups are placed against.
   *
   * From the hello that is all, before anything is laid out. A tree
   * already laid out is restyled in the new unit, as a `scale` prop that
   * moved restyles a subtree. The pane's own window keeps the scale its
   * pane-rect gives it (`setPaneSize`): that one is the frame's, a
   * `<box scale>` around the `<Frame>` included, and says how many device
   * pixels the rect is.
   */
  adoptPaneScale(scale) {
    if (!this._paneMode || !(scale > 0) || !Number.isFinite(scale)) {
      return false;
    }
    if (scale === this.scale) return false;
    this.scale = scale;
    setScaleForTests(this, scale, 'frame');
    setScreensForTests(this, screenLayout(this._screens, scale));
    this.fonts?.setScale?.(scale);
    for (const wnd of this._windows.values()) {
      if (wnd.destroyed) continue;
      if (wnd !== this._paneWindow) wnd.scale = scale;
      wnd._reactX11Node?._rescaleSubtree();
    }
    return true;
  }

  /**
   * A message about one of the pane's other windows (`CocoaPaneSubwindow`),
   * held until the host's first pane-rect. The host hears a pane's messages
   * from the moment it has a `<Frame>`, and knows what to do with these
   * only once the pane is laid out in it — a menu or a dialog open in the
   * pane's first commit was made, and announced to nobody. That pane-rect
   * is also where the pane learns where it is on the screen, so a popup
   * anchored before it is placed again before anyone shows it.
   */
  _postWindow(msg) {
    if (this._paneOutbox) this._paneOutbox.push(msg);
    else this._paneSend?.(msg);
  }

  /**
   * The host is listening, and the pane knows where it is — `setPaneSize`
   * has just moved what is anchored to it. Everything held goes out in
   * order, but a window is announced where it is now: a held move or resize
   * is where it was before, and sent in order it came after a present the
   * host showed at the old place.
   */
  _flushPaneOutbox() {
    const held = this._paneOutbox;
    if (!held) return;
    this._paneOutbox = null;
    for (const msg of held) {
      if (msg.type === 'pane-window') {
        if (msg.op === 'move' || msg.op === 'resize') continue;
        const wnd = msg.op === 'create' && this._windows.get(msg.window);
        if (wnd) {
          msg.x = wnd.x;
          msg.y = wnd.y;
          msg.width = wnd.width;
          msg.height = wnd.height;
        }
      }
      this._paneSend(msg);
    }
  }

  _unregisterWindow(wnd) {
    this._windows.delete(wnd._key);
    if (this._grabWindow === wnd) this._grabWindow = null;
    // a popup that took the keyboard and closed is not where keys go next
    if (this._lastKeyWindow === wnd) this._lastKeyWindow = null;
  }

  // --- the pump ------------------------------------------------------------

  start({ pumpInterval = PUMP_INTERVAL_MS, channel = null } = {}) {
    if (this._pump || this._threaded) return;
    this._pumpInterval = pumpInterval;
    const native = this._native;
    // A pane process has no NSApplication to pump — no windows, no events,
    // no dock presence. Its loop is frames and presents only.
    if (this._paneMode) {
      this._pump = setInterval(() => {
        this._tickFrames();
        this._presentAll();
      }, pumpInterval);
      return;
    }
    if (channel) {
      this._startThreaded(channel);
      return;
    }
    native.initApp();
    native.setBackendEventCallback((ev) => this._route(ev));
    this._pump = setInterval(() => {
      native.pump2(); // flushes the previous tick's CATransaction
      if (this._shadowStale.size) {
        for (const wnd of this._shadowStale) {
          if (!wnd.destroyed) native.invalidateWindowShadow(wnd._h);
        }
        this._shadowStale.clear();
      }
      this._tickFrames();
      this._presentAll();
    }, pumpInterval);
  }

  /**
   * Threaded mode: the launcher's channel is open (src/cocoa/threaded.js),
   * the main thread is in `[NSApp run]`, and this app is on a worker. There
   * is no pump. Events arrive in the bridge's batches whenever AppKit has
   * them, from inside its modal loops too, and the frame clock arms a timer
   * for every frame it is owed, at whatever distance (`_armFrameTimer`).
   */
  _startThreaded(channel) {
    this._threaded = true;
    this._pumpInterval = Infinity;
    this._native.initApp();
    this._unsubscribe = channel.subscribe((batch) => this._routeBatch(batch));
  }

  /**
   * `requestAnimationFrame`, for a window or for the app's own clock. A
   * frame asked for between two pump ticks used to wait for the next tick
   * to look at it — up to a pump interval on top of whatever the clock
   * owed. Now, while the pump runs, the first request into an empty queue
   * arms the same one-shot a tick arms for a frame it just missed
   * (`_armFrameTimer`), at the moment the clock is due; a request for a
   * clock due after the next tick leaves it to the tick, as before. What
   * a frame is and how many there are does not change — the clock still
   * gates every one — only when it is looked at, which is what makes a
   * paced claim (src/pacing.js) land at its wait rather than at its wait
   * rounded up to the pump.
   */
  _requestFrame(cb, wnd = null, surface = false) {
    this._rafQueue.push({ cb, wnd, surface });
    if ((this._pump || this._threaded) && this._rafQueue.length === 1) {
      const now = performance.now();
      this._armFrameTimer(Math.max(1, this._frameWait(wnd ?? this, now)), now);
    }
    return this._rafQueue.length;
  }

  /**
   * Whether `clock` — a window, or the app for a frame no window owns —
   * is due a frame at `now`, and if so, stamps it.
   *
   * The clock keeps the display's period, not the pump's: a frame that ran
   * is stamped one interval after the last one was due rather than at the
   * moment it happened to run, so a tick that took it a little early or a
   * timer that fired a little late moves nothing — the next frame is still
   * due where the display's next refresh is. A frame that arrives more than
   * an interval late (a slow one) re-anchors the clock instead of owing the
   * frames it missed.
   *
   * The gate is a millisecond of slack under the interval, which is a
   * timer's drift and no more. It used to be half a pump, so that a frame
   * would land on the first tick at or after the interval instead of
   * alternating between the tick before and the one after; that quantized
   * the period to the pump — a 75Hz monitor's 13.3ms gate of 9.3 fell on
   * the 16ms tick, and the window painted at 62.5fps. A frame due between
   * two ticks now gets a timer of its own (`_armFrameTimer`), and the
   * period is the display's whatever the pump's cadence.
   */
  _frameDue(clock, now) {
    const interval =
      clock === this ? this.frameIntervalFor(null) : clock._frameInterval;
    const since = now - clock._rafLast;
    if (since < interval - FRAME_SLACK_MS) return false;
    clock._rafLast = since < 2 * interval ? clock._rafLast + interval : now;
    return true;
  }

  /** How long until `clock` is due, from `now`. */
  _frameWait(clock, now) {
    const interval =
      clock === this ? this.frameIntervalFor(null) : clock._frameInterval;
    return interval - FRAME_SLACK_MS - (now - clock._rafLast);
  }

  /**
   * A frame that falls between two pump ticks gets a tick of its own: a
   * one-shot timer at the moment it is due, which runs the frame queue and
   * presents what it painted. Only when the next pump tick would be late
   * for it — a frame due after that tick waits for the tick, which decides
   * again. One timer at a time, at the soonest of what is owed; a pump tick
   * that comes first runs whatever is due and re-arms for the rest.
   *
   * The timer costs the frame nothing the tick does not: a present commits
   * its own transaction (the bridge flushes on the flip), so what is
   * painted here is on glass without waiting for the next pump. What the
   * tick alone still does is pump AppKit's events, which is what
   * `pumpInterval` stays the cadence of. With no pump at all — threaded
   * mode, where `_pumpInterval` is Infinity — every frame is one of these.
   *
   * The wait is rounded **up** to whole milliseconds, because `setTimeout`
   * only counts those: a 120Hz panel's 8.333ms gate rounded to 8 fired
   * before the clock would take the frame, which cost a second timer per
   * frame to cover the last third of a millisecond. Rounding up costs the
   * grid nothing — `_frameDue` anchors the next slot to the last one, not
   * to when the frame ran — and lands on the first tick the clock accepts.
   */
  _armFrameTimer(wait, now) {
    if (!(wait > 0 && wait < this._pumpInterval)) return;
    const at = now + wait;
    if (this._frameTimer) {
      if (at >= this._frameTimerAt) return;
      clearTimeout(this._frameTimer);
    }
    this._frameTimerAt = at;
    this._frameTimer = setTimeout(
      () => {
        this._frameTimer = null;
        if (this._closed) return;
        this._tickFrames();
        this._presentAll();
      },
      Math.max(1, Math.ceil(wait)),
    );
  }

  /**
   * Run every frame that is due at `now`. The pump tick and the frame
   * timer read the clock; a test names the moment, so that what a tick
   * decides is a fact about that moment and not about how long the test
   * took to ask — a shared runner stalls for milliseconds between two
   * lines.
   */
  _tickFrames(now = performance.now()) {
    if (!this._rafQueue.length) return;
    // Each window keeps its own clock, so a window on a 120Hz panel paints
    // every refresh while one on a 60Hz monitor paints every other pump
    // tick. Decided once per clock per tick: every frame a window queued
    // runs when it is due, not just the first.
    const due = new Map();
    const queue = this._rafQueue;
    this._rafQueue = [];
    let soonest = Infinity;
    // A `<glarea>`'s frames, due in this tick, run after every window's
    // own: its children are laid out, painted and presented in the window's
    // flush, so a GL frame drawn ahead of that flush reached the screen
    // under the overlay of the frame before — for as long as the flush took,
    // which is more than a display frame when the change costs layout
    // (issue #641). The Wayland backend orders them the same way
    // (`requestSurfaceFrame`).
    const frames = [];
    const surfaces = [];
    for (const entry of queue) {
      // A window whose last flip has not reached its layer yet (threaded
      // mode's fence, `CocoaWindow.frameHeld`), or a pane with no buffer the
      // host is done with (`CocoaPaneWindow.frameHeld`), waits before its
      // clock is asked, or the clock would count a frame that did not run.
      // The release is an event — a batch, a `pane-shown` — and it ticks
      // again.
      if (entry.wnd?.frameHeld?.()) {
        this._rafQueue.push(entry);
        continue;
      }
      const clock = entry.wnd ?? this;
      if (!due.has(clock)) due.set(clock, this._frameDue(clock, now));
      if (!due.get(clock)) {
        this._rafQueue.push(entry);
        soonest = Math.min(soonest, this._frameWait(clock, now));
        continue;
      }
      // A window nobody can see owes no frame: its callback waits here until
      // it is back on glass, and the damage it answers accumulates on the
      // node — one catch-up frame then, instead of a full paint per tick
      // into a backing store no one reads. `_visible` is the window's own
      // rule (mapped, not ordered out, not miniaturized, not entirely
      // behind another application's window).
      if (entry.wnd && !entry.wnd._visible()) {
        this._rafQueue.push(entry);
        continue;
      }
      (entry.surface ? surfaces : frames).push(entry);
    }
    // …and in one commit with them. The overlay and the GL frame are two
    // layers, each flipped in a transaction of its own — the overlay's in
    // the window's flush, the GL frame's after its draw — and the draw came
    // between the two commits: a frame that rebuilt its scene let the
    // overlay reach the screen a refresh or more before the frame it was
    // painted for. So a window with a surface drawing in this tick has its
    // frame and theirs inside one transaction, which puts every layer the
    // two changed on glass at once; committed with the window's size, as
    // the frame a worker's resize handshake waits for (`_flip`).
    const joined = new Set();
    for (const entry of surfaces) if (entry.wnd) joined.add(entry.wnd);
    for (const entry of frames) {
      if (!joined.has(entry.wnd)) runFrame(entry, now);
    }
    for (const wnd of joined) {
      this._native.txBegin({ disableActions: true });
      try {
        for (const entry of frames) {
          if (entry.wnd === wnd) runFrame(entry, now);
        }
        for (const entry of surfaces) {
          if (entry.wnd === wnd) runFrame(entry, now);
        }
      } finally {
        this._native.txCommit(wnd._frameSize?.());
      }
    }
    for (const entry of surfaces) if (!entry.wnd) runFrame(entry, now);
    this._armFrameTimer(soonest, now);
  }

  _presentAll() {
    for (const wnd of this._windows.values()) wnd.present();
  }

  /**
   * After any synchronously dispatched input: land React's half of the
   * response, paint it (the same early flush a discrete event gets on X11 —
   * `discrete` in events.js) and put it on glass.
   *
   * `flushSyncWork` is not belt and braces. A discrete-priority update is
   * committed on a **microtask**, and a microtask does not run until the
   * call that dispatched the event returns to Node — which, inside one of
   * AppKit's modal loops (a live resize, menu tracking, a dragging
   * session), is after the whole gesture. Without it a handler's own
   * `setState` reaches the screen when the gesture ends, and the gesture is
   * exactly when it was worth showing.
   */
  _afterInput() {
    // threaded mode pays it once, for the whole batch (`_routeBatch`)
    if (this._batching) {
      this._inputOwed = true;
      return;
    }
    flushSyncWork();
    flushPendingFrames();
    this._presentAll();
  }

  /**
   * Threaded mode's delivery: every event the bridge emitted since the
   * last wake, in order. Each is routed as the pump routes it, but what an
   * input owes — React's half, the paint, the present (`_afterInput`) — is
   * paid once, when the batch is done: ten moves and a click that crossed
   * while this thread was busy are one frame, not eleven. Then what a pump
   * tick does: the frames that are due, and the ones a window's visibility
   * or its last flip was holding, which an occlusion change or a
   * `surface-released` in this very batch may just have freed.
   */
  _routeBatch(batch) {
    if (this._closed) return;
    const started = performance.now();
    this._batching = true;
    try {
      for (const ev of batch) this._route(ev);
    } finally {
      this._batching = false;
    }
    if (this._closed) return;
    if (this._inputOwed) {
      this._inputOwed = false;
      this._afterInput();
    }
    // a frame that answered the wheel is this refresh's (`_routeWheel`)
    if (this._wheeled) {
      for (const wnd of this._wheeled) {
        if (wnd._presentedAt >= started) wnd._rafLast = wnd._presentedAt;
      }
      this._wheeled = null;
    }
    this._tickFrames();
    this._presentAll();
  }

  // --- event routing -------------------------------------------------------

  _route(ev) {
    if (this._closed) return;
    switch (ev.type) {
      case 'mousedown':
      case 'mouseup':
        return this._routeButton(ev);
      case 'mousemove':
        return this._routeMotion(ev, 'mousemove');
      case 'mouseleave':
        return this._routeMotion(ev, 'mouseout');
      case 'mouseenter':
        return this._routeMotion(ev, 'mousemove');
      case 'wheel':
        return this._routeWheel(ev);
      case 'keydown':
      case 'keyup':
        return this._routeKey(ev);
      case 'window-resize':
      case 'window-move':
        return this._routeGeometry(ev);
      case 'window-close-request':
        return this._routeClose(ev);
      case 'window-focus':
        return this._routeFocus(ev, 'focus');
      case 'window-blur':
        return this._routeFocus(ev, 'blur');
      case 'window-occlusion':
        return this._routeOcclusion(ev);
      case 'menu-activate':
        // `menu` says which tree the id belongs to (bridge >= 0.5): the
        // Dock menu and the menu bar allocate ids independently. Absent on
        // an older bridge, where only the bar exists.
        if (ev.menu === 'dock') this._dockMenu.activate(ev.id);
        else if (ev.menu === 'status') this._routeStatusMenu(ev.id);
        else this._activeGlobalMenu?.activate(ev.id);
        return this._afterInput();
      case 'status-item-click':
        this._statusItems.get(ev.statusItem)?.click(ev);
        return this._afterInput();
      case 'ax-action':
        return this._a11y?.route(ev, this._window(ev));
      case 'ax-wanted':
        return this._a11y?.wantedFor(this._window(ev));
      case 'accessibility-display-changed':
        return this._routeAccessibility(ev);
      case 'drag-enter':
      case 'drag-over':
      case 'drag-exit':
      case 'drag-perform':
        return this._routeDrop(ev);
      case 'drag-session-began':
        // `draggingSession:willBeginAtPoint:`, dispatched from inside
        // `beginDrag` — before the `onDragStart` handler's own render has
        // been asked for, so there is nothing to flush yet. The frame that
        // shows the drag beginning goes out from `CocoaWindow.beginDrag`,
        // on the way back past it.
        return undefined;
      case 'drag-session-moved':
        return this._routeDragMoved(ev);
      case 'drag-session-ended':
        return this._routeDragEnded(ev);
      case 'app-open-urls':
        return this._routeAppOpen(ev);
      case 'app-reopen':
        return this._routeAppReopen(ev);
      case 'app-quit-request':
        return this.requestQuit();
      case 'notification-action':
      case 'notification-dismissed':
        this.notifications?.route(ev);
        return this._afterInput();
      case 'calendar-store-changed':
        // EventKit's own notification, which names nothing that changed. A
        // watcher's answer is to query again, and that query's result is a
        // render, so the frame goes out the way an input's does.
        this.calendars?.route(ev);
        return this._afterInput();
      case 'animation-end':
        // the presenter that added the animation registered for its id; an
        // id nobody knows is an animation already forgotten (cancelled, or
        // its layer dropped), and the bridge's report is just late
        return this._animationEnds.get(ev.id)?.(ev);
      case 'window-live-resize':
        return this._routeLiveResize(ev);
      case 'window-fullscreen':
      case 'window-miniaturize':
        return this._routeWindowState(ev);
      case 'window-titlebar':
        return this._routeTitleBar(ev);
      case 'window-drag-press':
        return this._routeDragPress(ev);
      case 'window-created':
        // a worker's window, made on the UI thread after the call that
        // answered its handle
        return this._window(ev)?._created(ev);
      case 'surface-released':
        return this._routeSurfaceReleased(ev);
      case 'player-metadata':
      case 'player-state':
      case 'player-time':
      case 'player-ended':
      case 'player-error':
        return this._players.get(ev.id)?._event(ev);
      case 'capture-devices':
      case 'camera-started':
      case 'camera-error':
      case 'camera-frame':
      case 'camera-muted':
      case 'camera-ended':
      case 'microphone-started':
      case 'microphone-error':
      case 'microphone-muted':
      case 'microphone-ended':
      case 'system-audio-started':
      case 'system-audio-error':
      case 'system-audio-ended':
      case 'audio-processes':
      case 'audio-input':
      case 'audio-output-low':
      case 'display-started':
      case 'display-error':
      case 'display-frame':
      case 'display-muted':
      case 'display-configured':
      case 'display-ended':
        return this.mediaCapture?._route(ev);
      default:
        return undefined;
    }
  }

  /** The window an event is about. On a worker every window event names
   * the bridge's handle, which is what windows are keyed by there; in pump
   * mode the events name the number. */
  _window(ev) {
    const key = ev.handle ?? ev.windowNumber;
    return key != null ? (this._windows.get(key) ?? null) : null;
  }

  /**
   * The grab rule, X-shaped: while a popup holds the "pointer grab", a press
   * in any other window of ours is delivered to the grab holder in the grab
   * holder's coordinates — landing outside its bounds, which is what its
   * event manager reads as a dismissal (events.js `_pressOutside`).
   */
  _grabTarget(ev, wnd) {
    const grab = this._grabWindow;
    if (!grab || grab.destroyed || grab === wnd) return null;
    const s = this.scale;
    return {
      wnd: grab,
      x: Math.round(ev.gx * s) - grab._screenOrigin.x,
      y: Math.round(ev.gy * s) - grab._screenOrigin.y,
    };
  }

  _routeButton(ev) {
    const wnd = this._window(ev);
    if (!wnd) return;
    const s = this.scale;
    const buttons = modifierMask(ev);
    const redirect = ev.type === 'mousedown' ? this._grabTarget(ev, wnd) : null;
    const target = redirect?.wnd ?? wnd;
    // what stands pressed, for a release AppKit's tracking loop may take
    // (`_routeLiveResize`)
    if (ev.type === 'mousedown') target._pressed = { button: ev.button, wnd };
    else if (target._pressed?.button === ev.button) target._pressed = null;
    target.emit(ev.type, {
      x: redirect ? redirect.x : Math.round(ev.x * s),
      y: redirect ? redirect.y : Math.round(ev.y * s),
      rootx: Math.round(ev.gx * s),
      rooty: Math.round(ev.gy * s),
      keycode: ev.button,
      buttons,
      time: ev.time,
    });
    this._afterInput();
  }

  _routeMotion(ev, name) {
    const wnd = this._window(ev);
    if (!wnd) return;
    const s = this.scale;
    wnd._lastPointer = {
      x: Math.round(ev.x * s),
      y: Math.round(ev.y * s),
      rootx: Math.round(ev.gx * s),
      rooty: Math.round(ev.gy * s),
    };
    wnd.emit(name, {
      x: Math.round(ev.x * s),
      y: Math.round(ev.y * s),
      rootx: Math.round(ev.gx * s),
      rooty: Math.round(ev.gy * s),
      buttons: modifierMask(ev),
      time: ev.time,
    });
    // motion is paced on the frame clock, not flushed per event
  }

  _routeWheel(ev) {
    const wnd = this._window(ev);
    if (!wnd) return;
    const s = this.scale;
    // AppKit: positive deltas scroll toward the top (natural direction
    // already folded in); the renderer's notches are the X convention,
    // positive = content advancing downward. Precise deltas are points —
    // 48 device pixels is one notch, so a swipe maps 1:1 onto pixels.
    const toNotches = (delta) =>
      ev.precise
        ? (-delta * s) / 48
        : -Math.sign(delta) * Math.ceil(Math.abs(delta));
    const deltaX = toNotches(ev.dx);
    const deltaY = toNotches(ev.dy);
    if (!deltaX && !deltaY) return;
    wnd.emit('wheel', {
      name: 'wheel',
      x: Math.round(ev.x * s),
      y: Math.round(ev.y * s),
      rootx: Math.round(ev.gx * s),
      rooty: Math.round(ev.gy * s),
      buttons: modifierMask(ev),
      deltaX,
      deltaY,
      deltaMode: 'line',
      smooth: Boolean(ev.precise),
      source: ev.precise ? 'valuator' : 'button',
    });
    // Painted now, like a press. On X11 the wheel is paced on the frame
    // clock because ntk coalesces a touchpad's dozens of reports per frame
    // into one event; AppKit mostly delivers scroll events at the display's
    // rate, so answering each one is answering once per refresh — and
    // answering it on the next frame tick instead was a 15ms median between
    // the notch and the scroll, most of a refresh period of nothing.
    //
    // Mostly: a trackpad's momentum lands two in one tick often, and a
    // second flip inside the refresh is a frame the display never shows
    // (`CocoaWindow._flippedRecently` says what it cost). So the rest of a
    // burst lands React's half and leaves the
    // paint to the paced frame the scroll already asked for — the model
    // has scrolled, and the next refresh shows all of it.
    if (wnd._flippedRecently()) {
      flushSyncWork();
      return;
    }
    // in a batch the frame goes out when the batch is done, and the clock
    // restarts from it there (`_routeBatch`)
    if (this._batching) {
      (this._wheeled ??= new Set()).add(wnd);
      this._inputOwed = true;
      return;
    }
    const started = performance.now();
    this._afterInput();
    // …and a frame that answered the wheel is this refresh's frame: the
    // window's clock restarts from it, or a pump tick a few milliseconds
    // later finds the clock due and flips again.
    if (wnd._presentedAt >= started) wnd._rafLast = wnd._presentedAt;
  }

  _routeKey(ev) {
    // keys go to the key window; without one (all popups) the last focused
    // toplevel keeps the keyboard, which matches the focus model upstairs
    const wnd = this._window(ev) ?? this._lastKeyWindow;
    if (!wnd) return;
    const decoded = decodeKey(ev);
    wnd.emit(ev.type, {
      keycode: ev.keyCode,
      keysym: decoded.keysym,
      baseKeysym: decoded.baseKeysym,
      codepoint: decoded.codepoint,
      // more than one character, which no code point carries (keymap.js)
      text: decoded.text,
      buttons: modifierMask(ev),
      group: 0,
      time: ev.time,
    });
    this._afterInput();
  }

  _routeGeometry(ev) {
    const wnd = this._window(ev);
    if (!wnd || wnd.destroyed) return;
    // Before the window re-paces itself against the screen list below: a
    // display plugged in or removed moves the windows that were on it, and
    // this is the only thing the bridge says about it (`_recheckScreens`).
    this._recheckScreens();
    wnd._nativeResized(ev);
    // AppKit says nothing of a zoom but the resize it makes
    if (ev.type === 'window-resize') wnd._refreshStates();
    wnd.emit('resize', {
      width: wnd.width,
      height: wnd.height,
      x: wnd.x,
      y: wnd.y,
      moved: true,
      resized: ev.type === 'window-resize',
    });
    // During a live resize AppKit's modal loop owns the thread and Node
    // timers stall; flushing here is what keeps layout tracking the drag.
    this._afterInput();
    // On a worker no modal loop holds this thread: a microtask queued here
    // runs as soon as the batch returns, and what it commits schedules its
    // frame like any other.
    if (this._threaded) return;
    // The React HALF of the response — an anchored popup following the
    // window, an onResize setState — commits on a microtask AFTER this
    // handler returns, and the pump that would paint it is the thing the
    // modal loop stalled. A second flush queued BEHIND that commit is what
    // lets an open menu resize with the drag instead of on release.
    //
    // One, not one per event: inside the modal loop no microtask runs until
    // the drag ends, so a drag's every tick queued another — and they all
    // ran on the release, each finding the frame the previous one had just
    // paid. Coalesced, the release owes at most one flush.
    if (!this._geometryFlushQueued) {
      this._geometryFlushQueued = true;
      queueMicrotask(() => {
        this._geometryFlushQueued = false;
        if (!this._closed) this._afterInput();
      });
    }
  }

  /**
   * `windowDidChangeOcclusionState`: `visible` is "some pixel of the window
   * is on glass". Off, the window's frames wait in the queue and its
   * present waits with them (`CocoaWindow._visible`); on, the next pump
   * tick runs the catch-up frame and puts it on glass — no early flush,
   * since nothing was asked for and the pump is at most one interval away.
   * On a worker the end of the batch the event came in is that tick.
   */
  _routeOcclusion(ev) {
    const wnd = this._window(ev);
    if (!wnd || wnd.destroyed) return;
    wnd._occluded = ev.visible === false;
  }

  /**
   * `windowWillStartLiveResize:` / `windowDidEndLiveResize:`, as the bridge
   * brackets the drag AppKit's tracking loop runs (windowkit/appkit#63).
   * Between the two a tick lays out with the floors it has; the end is the
   * catch-up frame's cue (nodes/window/size.js), which the next frame tick
   * runs — in pump mode the tick after the loop lets go, on a worker the
   * end of this batch.
   */
  _routeLiveResize(ev) {
    const wnd = this._window(ev);
    if (!wnd || wnd.destroyed) return;
    wnd.liveResizing = ev.phase === 'begin';
    // A press that landed in the window and began the resize (a corner grip
    // over content) has its release taken by AppKit's tracking loop, which
    // never reaches the app: core is left with a press standing, and a
    // selection or a drag follows the pointer with the button up. The end
    // of the live resize is where the pointer is known to be up.
    if (ev.phase === 'end' && wnd._pressed) {
      const { button } = wnd._pressed;
      wnd._pressed = null;
      const at = wnd._lastPointer ?? { x: 0, y: 0, rootx: 0, rooty: 0 };
      wnd.emit('mouseup', {
        x: at.x,
        y: at.y,
        rootx: at.rootx,
        rooty: at.rooty,
        keycode: button,
        buttons: 0,
        time: ev.time ?? 0,
      });
    }
    // and what lives in the window without being it hears: a `<Frame>`'s
    // pane, which has no window of its own to be resized live
    wnd.emit('liveresize', { live: wnd.liveResizing });
  }

  /**
   * `window-fullscreen { fullscreen, phase }` and `window-miniaturize`
   * (@windowkit/appkit 0.30.0): the title bar's green button, the Dock, and
   * the same asked for through `setWmState`. The bridge has published the
   * state already — a full-screen transition's target from its `begin`,
   * before the animation, which is the moment an app takes its chrome away
   * — so the window reads it back and says `statechange` if it moved. A
   * user's own act, so it is input: its render goes out like a click's.
   */
  _routeWindowState(ev) {
    const wnd = this._window(ev);
    if (!wnd || wnd.destroyed) return;
    wnd._refreshStates();
    this._afterInput();
  }

  /**
   * `surface-released`: a worker's frame took an IOSurface off a layer and
   * the frame that replaced it has committed (windowkit/appkit#52). The
   * window whose buffer that was stops waiting on it, and may draw into it
   * again once the WindowServer lets go of it too
   * (`CocoaWindow._surfaceReleased`); the tick at the end of this batch
   * runs the frame it was holding.
   *
   * A buffer that is no window's is a `<glarea>`'s, which waits on it the
   * same way (`watchSurfaceRelease`).
   */
  _routeSurfaceReleased(ev) {
    for (const wnd of this._windows.values()) {
      if (wnd._surfaceReleased(ev.id)) return;
    }
    const watcher = this._surfaceWatchers?.get(ev.id);
    if (!watcher) return;
    this._surfaceWatchers.delete(ev.id);
    watcher();
  }

  /**
   * Call `fn` once `surface-released` names IOSurface `id`: a buffer a
   * worker's flip took off a layer that no window owns. The returned
   * function stops watching.
   */
  watchSurfaceRelease(id, fn) {
    (this._surfaceWatchers ??= new Map()).set(id, fn);
    return () => {
      if (this._surfaceWatchers?.get(id) === fn) {
        this._surfaceWatchers.delete(id);
      }
    };
  }

  /**
   * The VoiceOver bridge (src/cocoa/a11y.js), which `startA11y()` finds on
   * the app and prefers to climbing toward an AT-SPI bus that is not there.
   * The import is deferred so a process with accessibility turned off never
   * loads it. A frame pane has no window of its own to describe — its host
   * draws it — so it starts none.
   */
  async startAccessibility() {
    if (this._paneMode) return null;
    // an older bridge without the verbs: the module says so, when asked to
    const { startCocoaAccessibility } = await import('./a11y.js');
    return startCocoaAccessibility(this);
  }

  _routeAccessibility(ev) {
    for (const fn of [...this._a11yListeners]) fn(ev);
  }

  /**
   * System Settings › Accessibility › Display, as the bridge reports it —
   * `{ reduceMotion, reduceTransparency, increaseContrast,
   * differentiateWithoutColor, invertColors }` — or null over a bridge (or
   * a test fake) that does not answer. The seam src/desktopsettings.js reads
   * "reduce motion" through; `watchAccessibilityDisplay` is its other half.
   */
  accessibilityDisplayOptions() {
    return this._native.accessibilityDisplayOptions?.() ?? null;
  }

  /** Subscribe to the options changing while the app runs. */
  watchAccessibilityDisplay(fn) {
    this._a11yListeners.add(fn);
    return () => this._a11yListeners.delete(fn);
  }

  /**
   * AppKit's four destination questions, answered inside the callback: the
   * window's transport (src/cocoa/dnd.js) drives its DropSession and sets
   * the response before this returns. A frame is flushed on the way out,
   * like a click's — `:drag-over` is a repaint.
   */
  _routeDrop(ev) {
    const wnd = this._window(ev);
    if (!wnd || wnd.destroyed) return;
    wnd._dropTransport?.handle(ev);
    this._afterInput();
  }

  /**
   * `draggingSession:movedToPoint:` — the source's own view of the gesture,
   * and the only thing that arrives while AppKit tracks it: the pointer's
   * `mousemove` stops, `pump2` does not return until the drop, and no timer
   * or microtask of ours runs in between. So the frame belongs to the
   * callback, like the destination's (`_routeDrop`) — that is what lets a
   * `<popup dragPreview>` follow the pointer, and an `onDrag` that moves an
   * insertion marker move it during the drag rather than on the release.
   */
  _routeDragMoved(ev) {
    this._activeDrag?.nativeMoved(ev);
    this._afterInput();
  }

  /** The release of a drag AppKit was tracking for us. */
  _routeDragEnded(ev) {
    const drag = this._activeDrag;
    this._activeDrag = null;
    drag?.nativeEnded(ev);
    this._afterInput();
  }

  /**
   * `window-titlebar`: where the window buttons are in a window that draws in
   * its title bar (`useTitleBar`), which full screen takes away and gives
   * back.
   */
  _routeTitleBar(ev) {
    const wnd = this._window(ev);
    if (!wnd || wnd.destroyed) return;
    wnd._titleBarSaid(ev.titleBar);
    this._afterInput();
  }

  /**
   * `window-drag-press`: a press on a drag area, which AppKit takes to move
   * the window, so it is no press of the app's. A menu open over the window
   * still goes, as for any press outside it.
   */
  _routeDragPress(ev) {
    const wnd = this._window(ev);
    if (!wnd) return;
    const outside = this._grabTarget(ev, wnd);
    outside?.wnd._reactX11Node?.events?._dismissOutside({
      x: outside.x,
      y: outside.y,
      rootx: Math.round(ev.gx * this.scale),
      rooty: Math.round(ev.gy * this.scale),
      keycode: 1,
      buttons: modifierMask(ev),
      time: ev.time,
    });
    this._afterInput();
  }

  _routeClose(ev) {
    const wnd = this._window(ev);
    if (!wnd) return;
    wnd.emit('close', {
      preventDefault() {},
    });
    this._afterInput();
  }

  _routeFocus(ev, name) {
    const wnd = this._window(ev);
    if (!wnd) return;
    if (name === 'focus') this._lastKeyWindow = wnd;
    wnd._refreshStates();
    wnd.emit(name, { buttons: 0, time: ev.time });
    this._afterInput();
  }

  // --- the application as a whole ------------------------------------------
  //
  // What the OS asks the app rather than one of its windows, through the
  // NSApplicationDelegate the bridge installs (>= 0.5). The bridge decides
  // nothing — it answers `applicationShouldHandleReopen:` NO and
  // `applicationShouldTerminate:` Cancel and hands the question over — so
  // each of these is the renderer's decision, and the decisions are the ones
  // the freedesktop transport already made (src/application.js): a URL is an
  // `Open`, a second launch is an `Activate`, and quitting is what closing
  // the app's primary window means. Anything that arrived before the
  // callback was installed — the launching Apple Event lands inside
  // `initApp()` — the bridge holds and replays on the first pump.

  /**
   * `application:openURLs:` — a URL for a scheme the bundle's `Info.plist`
   * registers, or a document the Finder handed over as `file://`. Delivered
   * through the same filter, buffer and replay a D-Bus `Open` takes, so
   * `useAppOpen` fires the same way here.
   */
  _routeAppOpen(ev) {
    const urls = Array.isArray(ev.urls)
      ? ev.urls.filter((u) => typeof u === 'string')
      : [];
    deliverOpen(urls, {});
  }

  /**
   * `applicationShouldHandleReopen:` — the user launched the app again while
   * it was running (a Dock click, `open -a`). AppKit has already brought
   * the windows forward by the time this arrives; what a second launch
   * *means* is the app's, through `useAppActivate`, and `has-visible-windows`
   * on the context is the one fact the OS adds.
   */
  _routeAppReopen(ev) {
    deliverActivate({ 'has-visible-windows': ev.hasVisibleWindows === true });
  }

  /**
   * Quit, from wherever macOS says it: the Dock's Quit, ⌘Q on the app menu, a
   * logout. One route for all of them, and it is the **primary window's
   * close request** — `onCloseRequest` where the app wrote one (a "save your
   * work?" dialog is a veto until it decides), the default otherwise, which
   * unmounts the tree. Quit means what closing the app's window means on
   * every desktop, rather than a second, faster exit that skips the same
   * question.
   *
   * With no window to ask — an accessory app between windows — the tree
   * unmounts directly.
   *
   * The bridge has already answered `applicationShouldTerminate:` with
   * Cancel, so the process outliving the tree is this side's to end: when a
   * quit request leads to the app closing, `close()` exits the process
   * (`cocoa.exitOnQuit`, on by default — a Regular-policy process that is
   * still alive is still in the Dock, and a Dock tile for an app whose
   * windows are all gone is what a user calls a hang).
   */
  requestQuit() {
    if (this._closed) return;
    this._quitting = true;
    const windows = [...this._windows.values()].filter(
      (w) => !w.destroyed && !w._popup,
    );
    const primary =
      windows.find((w) => w._reactX11Node?._isPrimaryWindow?.()) ??
      windows[0] ??
      null;
    if (primary) {
      primary.emit('close', { preventDefault() {} });
    } else {
      Promise.resolve(this._reactX11Root?.unmount?.()).catch((err) => {
        this.options?.onXError?.(err);
      });
    }
    this._afterInput();
  }

  // --- teardown ------------------------------------------------------------

  close() {
    if (this._closed) return Promise.resolve();
    this._closed = true;
    if (this._pump) clearInterval(this._pump);
    this._pump = null;
    if (this._frameTimer) clearTimeout(this._frameTimer);
    this._frameTimer = null;
    this._pollScreens(false);
    // no camera light, and no capture holding the process, after the app
    this.mediaCapture?.close?.();
    this.clipboard.close();
    this._cocoaGL?.destroy();
    this._cocoaGL = null;
    this._unsubscribe?.();
    this._unsubscribe = null;
    if (!this._threaded) this._native.setBackendEventCallback(null);
    for (const wnd of [...this._windows.values()]) wnd.destroy();
    // A quit the app accepted: the tree is down and the connection closed,
    // and macOS is still waiting on the Cancel the bridge answered with. End
    // the process on the next turn — after the unmount's own microtasks —
    // rather than leaving a Dock tile with nothing behind it. `exitOnQuit:
    // false` is the seam for an embedder that owns the process's lifetime.
    if (this._quitting && this.options?.cocoa?.exitOnQuit !== false) {
      setImmediate(() => process.exit(0));
    }
    return Promise.resolve();
  }
}

/**
 * `listScreens()` turned into the screen layout `src/screens.js` publishes.
 *
 * **One scale for every screen, and it is the app's.** macOS lays all the
 * displays out in a single global point space, and `app.scale` is this
 * app's points-to-device-pixels factor for the whole of it — window
 * origins, event coordinates, these rects. Converting a 1x external
 * display by *its own* 1 while windows on it still report `points * 2`
 * would put the monitor somewhere no window ever is, and `monitorAt()`
 * would answer with the wrong head. (What backing scale a window on a
 * mixed-DPI desk should raster at is a real and separate question; the
 * layout is not where it is answered.)
 *
 * **A usable rect per monitor.** `NSScreen.visibleFrame` is per screen —
 * that display's own menu bar and Dock taken off — so each monitor carries
 * its `visible` and `usable()` takes it as a rect. Publishing only the
 * primary's, the way `_NET_WORKAREA` forces on X11, applied the primary's
 * *width* as a bound to every other head: a second display wider than the
 * built-in had its right edge pulled in by the difference, and every
 * anchored popup that reached past it was clamped back (issue #453).
 *
 * **Everything the bridge says about a screen comes through**, not only its
 * rects. `primary` and the panel's refresh rate were dropped here, so
 * `useScreens().primary` read null on macOS — every entry `primary: false`
 * — and `refreshRate` null beside a `frameIntervalFor` that was pacing
 * windows on that very number (#617).
 */
export function screenLayout(screens, scale) {
  const rect = (r) => ({
    x: Math.round(r.x * scale),
    y: Math.round(r.y * scale),
    width: Math.round(r.width * scale),
    height: Math.round(r.height * scale),
  });
  const primary = screens?.[0];
  return {
    monitors: (screens ?? []).map((screen, i) => ({
      ...rect(screen),
      ...(screen.visible ? { visible: rect(screen.visible) } : null),
      // `NSScreen.screens[0]` **is** the primary — the screen with the menu
      // bar, which is where macOS puts a window that names no position —
      // and the bridge flags it as well; the index is the same fact for a
      // bridge that does not.
      primary: screen.primary ?? i === 0,
      // `NSScreen.maximumFramesPerSecond`, as `fps`. 0 is the OS declining
      // to say (before macOS 12), which is `useScreens()`'s null.
      refreshRate: screen.fps > 0 ? screen.fps : null,
    })),
    // Still published for `useScreens().workArea`, which is one rect for
    // the desktop by definition; the primary's is the closest macOS has.
    workArea: primary?.visible ? rect(primary.visible) : null,
  };
}

/**
 * Whether two `listScreens()` answers describe the same desk.
 *
 * Every field the layout is built from, in the order they arrived — which
 * is `NSScreen.screens`, so the order is the arrangement and the primary,
 * and a change in it is a change. `fps` counts because a window's frame
 * clock is read from it, and `scale` because a screen that switched mode
 * is not the screen it was even at the same size.
 *
 * Pure, and exported for that reason: it decides whether a re-read
 * re-renders every `useScreens()` subscriber, and a poll that publishes an
 * unchanged layout twice a second is a render loop rather than a fix.
 */
export function sameScreens(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.x !== y.x ||
      x.y !== y.y ||
      x.width !== y.width ||
      x.height !== y.height ||
      x.scale !== y.scale ||
      x.fps !== y.fps ||
      x.primary !== y.primary ||
      !sameRect(x.visible, y.visible)
    ) {
      return false;
    }
  }
  return true;
}

/** Two `visible` rects, either of which a bridge may not have reported. */
function sameRect(a, b) {
  if (!a || !b) return !a === !b;
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}

/**
 * Build the app and seed the platform stores the way the mock seeds them —
 * `beginScale`/`beginScreens`/`beginCompositing` find a session already
 * open and leave it alone, so `createRoot`'s shared flow runs unchanged.
 */
export async function createCocoaApp(options = {}) {
  const native = loadNative();
  // The launcher's channel, when the app is on its worker. A worker without
  // it has no thread running AppKit: the pump cannot run off the main
  // thread (the bridge refuses), and a window asked for would never be made.
  const channel = threadedChannel();
  if (!channel && !isMainThread) {
    throw new Error(
      'react-x11: the cocoa backend runs on a worker thread only under its ' +
        'launcher, which keeps AppKit on the main thread — start the app ' +
        'with `node --import react-x11/cocoa-main app.js`, or create the ' +
        'root on the main thread.',
    );
  }
  // AppKit is launched on the first cocoa root, not before — an app on a
  // worker that never makes one gets no Dock tile (src/cocoa/relaunch.js)
  if (channel) await requestAppKit(native);
  const app = new CocoaApp(native, options);

  setScaleForTests(app, app.scale, 'cocoa');
  setScreensForTests(app, screenLayout(app._screens, app.scale));
  setCompositingForTests(app, true);

  app.start({ ...options.cocoa, channel });
  // On a worker a control's bezel is measured and drawn on the UI thread
  // and answered later (windowkit/appkit#54), so the metrics layout reads
  // synchronously are asked for now, beside the rest of startup — the yoga
  // load `createRoot` runs alongside takes longer.
  if (channel) await app.nativeBezels.prefetch(app.scale);
  return app;
}
