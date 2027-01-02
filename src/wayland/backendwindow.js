// One window as the renderer sees it: the object `app.createWindow()` hands
// back and `src/nodes/window/` drives.
//
// It wears the interface ntk's `Window` has — `getContext`, `on(...)`,
// `width`/`height`, `setTitle`, `requestAnimationFrame`, `destroy` and the
// rest — over a Wayland surface, a GL context and the client-side
// decorations. Where the X11 shape has no Wayland meaning the method is
// there and says so rather than silently doing nothing, because a stub that
// does nothing turns "not implemented" into a rendering bug two layers away.
//
// Two coordinate systems meet here and the rule is fixed: **everything the
// tree sees is content-relative and in device pixels**, as it is on the
// other backends. The surface is bigger than the content by the frame
// (decorations.js), and a compositor speaks logical pixels; the conversions
// happen at this boundary and nowhere else.
//
// The frame loop is the compositor's. `requestAnimationFrame` arms a
// `wl_surface.frame` callback (or paints straight away for the first frame,
// which nothing can pace), the callback runs the renderer's paint into the
// backing target, and the result is copied to a swapchain buffer and
// committed with the next frame request in the same commit. A compositor
// stops answering those for a surface it is not showing, and the loop then
// parks with nothing to say for itself — so it is watched (framewatch.js),
// which is where `presenting` comes from.
//
// The frame is drawn here only as a last resort: where either decoration
// protocol is offered the window asks for server-side decorations (ssd.js)
// and, granted them, switches its own off, which the tree sees as the
// content growing. And a window whose `windowType` is a
// dock, a wallpaper, a notification or a splash is not a toplevel at all
// where the compositor has layer-shell (layershell.js) — same surface, same
// loop, no frame.

import { EventEmitter } from 'node:events';
import { writeSync, writeFileSync } from 'node:fs';
import { snapshotPNG } from './readback.js';
import { WaylandWindow, TOPLEVEL_STATE } from './window.js';
import { WaylandGLContext } from './glcontext.js';
import { FrameWatch } from './framewatch.js';
import { WaylandContext2D } from './context2d.js';
import { Decorations } from './decorations.js';
import { GLTarget } from './target.js';
import { NO_TITLE_BAR, sameTitleBar } from '../titlebar.js';
import { appearanceSnapshot } from '../appearance.js';
import { decorationPolicy } from './ssd.js';
import { layerRoleFor } from './layershell.js';
import { showCursor } from './seat.js';
import { devicePicture } from '../cursor.js';

// What the X11 window has and this one does not — `getProperty`,
// `setProperty`, `selectXI2`, `grabKeyboard`, `setBackgroundPixel`,
// `reparent` — is *absent* rather than stubbed. That is the contract the
// tree already keeps for the cocoa backend: every caller probes
// (`wnd.setProperty?.(…)`, `typeof wnd.selectXI2 === 'function'`) and takes
// the absence as "not on this backend". A method that throws instead turns
// each of those probes into a crash two layers away (`_NET_WM_DESKTOP` was
// the first: src/windowstate.js reads it on every window).

const STATE_NAMES = {
  [TOPLEVEL_STATE.MAXIMIZED]: ['maximized_vert', 'maximized_horz'],
  [TOPLEVEL_STATE.FULLSCREEN]: ['fullscreen'],
  [TOPLEVEL_STATE.ACTIVATED]: ['focused'],
  [TOPLEVEL_STATE.SUSPENDED]: ['hidden'],
};

/** `REACT_X11_WAYLAND_TRACE=1`: a line on stderr per presented frame. */
const TRACE = Boolean(process.env.REACT_X11_WAYLAND_TRACE);
/**
 * `REACT_X11_WAYLAND_SNAPSHOT=<file.png>`: the backing target of the first
 * window, written at its present number `REACT_X11_WAYLAND_SNAPSHOT_AT`
 * (default 30) — what the compositor was handed, read back from the GPU. The
 * one way to see a frame on a desktop that offers no screenshot API.
 */
const SNAPSHOT = process.env.REACT_X11_WAYLAND_SNAPSHOT || null;
const SNAPSHOT_AT = Number(process.env.REACT_X11_WAYLAND_SNAPSHOT_AT) || 30;

let nextId = 1;

const overlaps = (a, b) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

export class WaylandBackendWindow extends EventEmitter {
  /**
   * @param {import('./app.js').WaylandApp} app
   * @param {object} attributes what `WindowNode.realize()` built
   */
  constructor(app, attributes = {}) {
    super();
    this.setMaxListeners(0);
    this.app = app;
    this.attributes = attributes;
    this.id = nextId++;
    this.X = app.X;
    this.ownerDocument = null;
    this.isPopup = attributes.overrideRedirect === true;
    // A `<popup dragPreview>` is the picture of a drag, and a popup cannot
    // follow one. It has no shell role here: while it is shown during a drag
    // it draws into the drag's icon surface (`showAsDragIcon`, dnd.js), and
    // otherwise it presents no frame and stays invisible.
    this.isDragPreview = attributes.dragPreview === true;
    /** the live drag's icon, while this window is the one drawing it */
    this._dragIcon = null;
    /** where the tree last put a preview, logical, as the pointer's is */
    this._iconAt =
      this.isDragPreview && attributes.x != null
        ? {
            x: attributes.x / app.scale,
            y: (attributes.y ?? 0) / app.scale,
          }
        : null;
    // A dock, a wallpaper, a notification: a layer surface where the
    // compositor has layer-shell, an ordinary toplevel where it does not.
    this.layerRole =
      !this.isPopup && app.layerShell
        ? layerRoleFor(attributes, { scale: app.scale })
        : null;
    this.isLayer = this.layerRole !== null;
    /** the cursor the tree last asked for over the content */
    this.treeCursor = 'default';
    this._destroyed = false;
    this._contexts = new Map();
    this._raf = [];
    this._frameArmed = false;
    this._everPresented = false;
    this._eagerFired = false;
    this._presentInFlight = false;
    this._frameSize = null;
    this._frameDirty = true;
    this._resized = true;
    this._reactX11Node = null;
    /** `<glarea>`s drawing into this window's target (glarea.js) */
    this._surfaces = new Set();
    /** the panes their children are painted on */
    this._panes = new Set();
    this._surfaceRaf = [];
    /** rects (content px) a surface or pane changed since the last present */
    this._surfaceDamage = [];
    /**
     * The frame loop's liveness (framewatch.js). A compositor is entitled to
     * stop sending frame callbacks to a surface it is not showing, and that
     * silence is the only thing that says so — it is not an error, and
     * nothing above here can see it (#567).
     */
    this._frameWatch = new FrameWatch({
      id: this.id,
      pending: () => this._hasFrameWork(),
      onChange: (presenting) => this.emit('presenting', presenting),
    });

    // Frame and content sizes. `attributes.width/height` are what the tree
    // measured, in device pixels of content; the surface adds the frame.
    // Popups and layer surfaces have none; a toplevel's is switched off once
    // a compositor agrees to draw it (`_setDecorationMode`).
    this._wantsFrame = attributes.decorations;
    this._decorPolicy = decorationPolicy(
      app.options.decorations,
      attributes.decorations,
    );
    this.decor =
      this.isPopup || this.isLayer
        ? null
        : new Decorations({ enabled: this._decorPolicy.draw });
    // `titleBar="overlay"`: the content up into the frame, under its buttons.
    // It takes a frame of this backend's own, so one is asked for rather
    // than the compositor's.
    this._titleBarListeners = new Set();
    this._titleBarState = NO_TITLE_BAR;
    this._dragRegions = null;
    /** what lies under the buttons, and where it was taken from */
    this._underButtons = null;
    if (this.decor && attributes.titleBar === 'overlay') {
      this.decor.overlay = { height: attributes.titleBarHeight };
      if (this._decorPolicy.draw) {
        this._decorPolicy = { ...this._decorPolicy, prefer: 'client' };
      }
    }
    if (this.decor) {
      const decor = this.decor;
      decor.title = attributes.title ?? 'react-x11';
      decor.measure = app.frameText;
      decor.setStyle(app.frameStyle?.value, appearanceSnapshot());
      // the shell window's margins once it exists; the same answer before
      decor.marginsOf = () =>
        this.wl?.margins ?? Decorations.marginsFor(new Set(), decor.enabled);
      decor.onNeedsRepaint = () => {
        if (this._titleRetry) return;
        this._titleRetry = setTimeout(() => {
          this._titleRetry = null;
          this.repaintFrame();
        }, 60);
      };
    }
    const scale = app.scale;
    const insets = this.insets;
    const contentW = Math.max(1, (attributes.width ?? 640) / scale);
    const contentH = Math.max(1, (attributes.height ?? 480) / scale);
    /** the content size the tree asked for, in logical pixels */
    this._contentWish = { width: contentW, height: contentH };
    const surfaceW = Math.round(contentW + insets.left + insets.right);
    const surfaceH = Math.round(contentH + insets.top + insets.bottom);

    if (this.isDragPreview) {
      this.wl = WaylandWindow.createIconSync({
        conn: app.conn,
        compositor: app.compositor,
        width: surfaceW,
        height: surfaceH,
      });
    } else if (this.isPopup) {
      const parent = app.parentFor(attributes);
      const pi = parent?.geometryInsets ?? { left: 0, top: 0 };
      const ps = parent?.scale ?? scale;
      this.wl = WaylandWindow.createPopupSync({
        conn: app.conn,
        compositor: app.compositor,
        wmBase: app.wmBase,
        parent: parent?.wl,
        x: (attributes.x ?? 0) / ps + pi.left,
        y: (attributes.y ?? 0) / ps + pi.top,
        width: surfaceW,
        height: surfaceH,
        // the initial commit waits for the map — see map()
        commit: false,
      });
      this.parentWindow = parent;
      /** where the tree asked for the popup, in its parent's surface
       * coordinates — the compositor's configure may have slid it */
      this._popupAt = {
        x: (attributes.x ?? 0) / ps + pi.left,
        y: (attributes.y ?? 0) / ps + pi.top,
      };
    } else if (this.isLayer) {
      this.wl = WaylandWindow.createLayerSync({
        conn: app.conn,
        compositor: app.compositor,
        layerShell: app.layerShell,
        width: surfaceW,
        height: surfaceH,
        ...this.layerRole,
      });
    } else {
      this.wl = WaylandWindow.createSync({
        conn: app.conn,
        compositor: app.compositor,
        wmBase: app.wmBase,
        title: attributes.title ?? 'react-x11',
        appId:
          attributes.appId ??
          attributes.class ??
          app.options.appId ??
          'react-x11',
        width: surfaceW,
        height: surfaceH,
        parent: app.parentFor(attributes, { toplevelOnly: true })?.wl ?? null,
        decorations:
          app.decorationManager || app.kdeDecorationManager
            ? {
                manager: app.decorationManager,
                kdeManager: app.kdeDecorationManager,
                prefer: this._decorPolicy.prefer,
              }
            : null,
      });
    }
    this.wl.scale = scale;
    this.wl.compositor = app.compositor;
    if (this.decor) {
      const decor = this.decor;
      this.wl.marginsFor = (states) =>
        Decorations.marginsFor(states, decor.enabled);
      this.wl.margins = this.wl.marginsFor(this.wl.states);
    }
    this.wl.useScaling({
      fractionalScaleManager: app.fractionalScale,
      viewporter: app.viewporter,
    });
    // which monitor it is on, its bounds, and the output-scale fallback
    app.outputs?.watchWindow(this.wl);
    this.glctx = WaylandGLContext.createSync({
      conn: app.conn,
      window: this.wl,
      dmabuf: app.dmabuf,
      policy: app.options.glPolicy ?? {},
    });
    this._wire();
    this._publishTitleBar();
  }

  _wire() {
    const wl = this.wl;
    wl.on('resize', () => {
      this._resized = true;
      this._frameDirty = true;
      this.emit('resize', {
        width: this.width,
        height: this.height,
        x: 0,
        y: 0,
      });
    });
    wl.on('configure', ({ states }) => {
      if (this.decor) {
        const before = this.decor.insets().top;
        this.decor.setState(states);
        this._publishTitleBar();
        this._frameDirty = true;
        if (this.decor.insets().top !== before) {
          this._resized = true;
          this.emit('resize', {
            width: this.width,
            height: this.height,
            x: 0,
            y: 0,
          });
        }
      }
      // Adopting a configure needs a frame even when nothing else changed:
      // it is the commit after the ack that applies it. `_fireRaf` ends a
      // frame with nothing due and nothing dirty without committing, so
      // without this a popup's reposition — position only, no decorations
      // to repaint — was never acked, and a tooltip stayed where it was
      // first placed: the parent's top-left corner.
      this._frameDirty = true;
      this._armFrame();
    });
    wl.on('decorationmode', (mode) => this._setDecorationMode(mode));
    wl.on('statechange', () => this.emit('statechange', this.getWmStates()));
    wl.on('close', () => {
      if (this.isPopup) this._dismissedByCompositor();
      else this.requestClose();
    });
    wl.on('scale', () => {
      this._resized = true;
      this._frameDirty = true;
      this.app.noteScale();
      this.emit('resize', {
        width: this.width,
        height: this.height,
        x: 0,
        y: 0,
      });
    });
    wl.on('error', (err) => this.emit('error', err));
  }

  /**
   * The compositor's answer to who draws the frame. 'server' switches the
   * client-side frame off: the insets go to zero, no titlebar is painted,
   * and the content grows into the whole surface — a resize, as far as the
   * tree is concerned, and `set_window_geometry` already covers the buffer.
   * Before the first frame, where the compositor has not imposed a size,
   * the surface is refitted to the content the tree asked for instead, so a
   * floating window comes up the size it was declared rather than a
   * titlebar taller. The answer can change later (a compositor's setting
   * flips) and the same switch runs the other way.
   */
  _setDecorationMode(mode) {
    if (!this.decor) return;
    const enabled = this._decorPolicy.draw && mode !== 'server';
    if (this.decor.enabled === enabled) return;
    this.decor.enabled = enabled;
    // no frame, no shadow: the margin goes with it, and the surface round
    // the window with the margin
    this.wl.setMargins(this.wl.marginsFor?.(this.wl.states));
    if (!this._everPresented && !this.wl.sizeImposed) {
      const i = this.insets;
      const wish = this._contentWish;
      this.wl.width = Math.max(1, Math.round(wish.width + i.left + i.right));
      this.wl.height = Math.max(1, Math.round(wish.height + i.top + i.bottom));
    }
    this._resized = true;
    this._frameDirty = true;
    this._publishTitleBar();
    this.emit('resize', { width: this.width, height: this.height, x: 0, y: 0 });
  }

  // ---- the title bar ----------------------------------------------------

  /** Whether the tree is drawing in the bar: a frame of ours, and asked. */
  get _overlaid() {
    return Boolean(this.decor?.enabled && this.decor.overlay);
  }

  /** `<window titleBar titleBarHeight>`, changed on a live window. */
  setTitleBar(overlay, height) {
    const decor = this.decor;
    if (!decor || this._destroyed) return;
    const before = this.insets.top;
    decor.overlay = overlay ? { height } : null;
    const policy = decorationPolicy(
      this.app.options.decorations,
      this._wantsFrame,
    );
    this._decorPolicy =
      overlay && policy.draw ? { ...policy, prefer: 'client' } : policy;
    this.wl.decoration?.prefer(this._decorPolicy.prefer);
    this._insetsMoved(before);
  }

  /** What `useTitleBar()` reads, the same object until it changes. */
  titleBarState() {
    return this._titleBarState;
  }

  onTitleBarChange(fn) {
    this._titleBarListeners.add(fn);
    return () => this._titleBarListeners.delete(fn);
  }

  /** The bar's height in device pixels, or null with no overlay. */
  titleBarBand() {
    return this._overlaid && !this._destroyed
      ? Math.round(this.decor.barHeight * this.wl.scale)
      : null;
  }

  /** Where a press moves the window (nodes/window/dragregions.js). */
  setDragRegions(regions) {
    this._dragRegions = regions;
  }

  /** Whether a press at this content point, device pixels, moves the window. */
  dragsAt(x, y) {
    if (!this._overlaid || this.decor.fullscreen) return false;
    const regions = this._dragRegions;
    if (!regions) return false;
    for (let i = regions.length - 1; i >= 0; i--) {
      const r = regions[i];
      if (x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height) {
        return r.drag;
      }
    }
    return false;
  }

  _publishTitleBar() {
    const next = this._overlaid ? this.decor.titleBarState() : NO_TITLE_BAR;
    if (sameTitleBar(next, this._titleBarState)) return;
    this._titleBarState = next;
    for (const fn of [...this._titleBarListeners]) fn();
  }

  /**
   * The frame's top inset moved: the content keeps its size where the
   * compositor lets it and the surface grows or shrinks round it, and the
   * tree hears a resize where it does not.
   */
  _insetsMoved(before) {
    const delta = this.insets.top - before;
    this._frameDirty = true;
    if (delta) {
      if (!this.wl.sizeImposed) this.wl.height += delta;
      this._resized = true;
    }
    this._publishTitleBar();
    if (delta) {
      this.emit('resize', {
        width: this.width,
        height: this.height,
        x: 0,
        y: 0,
      });
    }
    this._armFrame();
  }

  // ---- geometry ---------------------------------------------------------

  /** The frame's insets in logical pixels. */
  get insets() {
    return this.decor
      ? this.decor.insets()
      : { top: 0, left: 0, right: 0, bottom: 0 };
  }

  /**
   * The content's offset inside the window geometry: the insets without the
   * shadow's margin. What a popup's position is relative to — xdg-shell
   * places popups in their parent's window geometry, not its surface.
   */
  get geometryInsets() {
    const i = this.insets;
    const m = this.wl?.margins ?? { left: 0, top: 0, right: 0, bottom: 0 };
    return {
      top: i.top - m.top,
      left: i.left - m.left,
      right: i.right - m.right,
      bottom: i.bottom - m.bottom,
    };
  }

  get scale() {
    return this.wl.scale;
  }

  /**
   * The monitor this window is on — the output the surface has entered
   * (the densest one when it straddles two), as a `screens.js`-shaped
   * record with the output's `name`, `description`, `scale` and
   * `refreshRate`; null before the first present, when no compositor has
   * said yet.
   */
  get output() {
    return this.app.outputs?.monitorFor(this.wl.outputs) ?? null;
  }

  /** Content width in device pixels — what the tree lays out to. */
  get width() {
    const i = this.insets;
    return Math.max(
      1,
      Math.round((this.wl.width - i.left - i.right) * this.wl.scale),
    );
  }

  get height() {
    const i = this.insets;
    return Math.max(
      1,
      Math.round((this.wl.height - i.top - i.bottom) * this.wl.scale),
    );
  }

  get x() {
    return Math.round(this.wl.x * this.wl.scale);
  }

  get y() {
    return Math.round(this.wl.y * this.wl.scale);
  }

  /** Content origin inside the buffer, in device pixels. */
  get contentOrigin() {
    const i = this.insets;
    const s = this.wl.scale;
    return { x: Math.round(i.left * s), y: Math.round(i.top * s) };
  }

  getClientRects() {
    return [
      { x: 0, y: 0, left: 0, top: 0, width: this.width, height: this.height },
    ];
  }

  measure(callback) {
    callback?.(0, 0, this.width, this.height, 0, 0);
    return { width: this.width, height: this.height };
  }

  // ---- contexts ---------------------------------------------------------

  /**
   * The rendering context, by name. `'2d'` is the GPU context drawing into
   * this window's backing target; `'gles'` is the raw GL entry points a
   * `<glarea>` wants, with the backing target bound.
   */
  getContext(name = '2d') {
    if (this._contexts.has(name)) return this._contexts.get(name);
    let ctx;
    if (name === '2d') {
      if (!this.glctx.backing) this.glctx.beginFrame();
      ctx = new WaylandContext2D(this.glctx.gl, {
        fontManager: this.app.fonts,
        target: this.glctx.backing,
      });
      this.app.makeCurrent();
      ctx.init();
      // The renderer creates its context lazily, inside its first paint —
      // by which time this frame has begun, so the context is caught up.
      if (this._frameSize) {
        ctx.begin(
          this._frameSize.width,
          this._frameSize.height,
          this._frameSize.time,
        );
        this._enterContent(ctx);
      }
    } else if (name === 'gles' || name === 'opengl' || name === 'webgl') {
      ctx = this.glctx.gl;
    } else {
      throw new Error(
        `react-x11 (wayland): no '${name}' rendering context — this backend has '2d' and 'gles'`,
      );
    }
    this._contexts.set(name, ctx);
    return ctx;
  }

  // ---- the frame loop ---------------------------------------------------

  /**
   * The frame clock in the shape the renderer uses. On X11 this is Present
   * completions plus an estimator; here it is the compositor's own
   * `wl_surface.frame`, which is both simpler and honest about occlusion —
   * an invisible window stops being called back, and so stops painting.
   */
  requestAnimationFrame(fn) {
    this._raf.push(fn);
    this._armFrame();
    return this._raf.length;
  }

  /** Ask for a repaint of the decorations at the next frame. */
  /**
   * A `<glarea>`'s frame: after the tree's paint, in the same frame of this
   * window, so the GL goes over the 2D and out with the same present.
   */
  requestSurfaceFrame(fn) {
    this._surfaceRaf.push(fn);
    this._armFrame();
  }

  /** A surface drew: its rect is owed to the compositor. */
  _surfaceDrew(area) {
    this._surfaceDamage.push({ ...area.rect });
  }

  /** A pane was painted: it is composited over its surface this frame. */
  _paneDrew(pane) {
    this._surfaceDamage.push({ ...pane.rect });
  }

  repaintFrame() {
    this._frameDirty = true;
    this._armFrame();
  }

  /** Is there a repaint waiting on the next frame? The three ways there can
   *  be one: the renderer's callbacks, a `<glarea>`'s, and the frame the
   *  decorations ask for. */
  _hasFrameWork() {
    return (
      this._raf.length > 0 || this._surfaceRaf.length > 0 || this._frameDirty
    );
  }

  /**
   * Get a frame in flight.
   *
   * Three rules, each learned from a spin:
   *
   * - **A frame stays armed from its callback until its present has been
   *   handed over.** A callback that asks for the next frame (every
   *   animation does) queues it for the next vsync, as in a browser; it does
   *   not re-fire. The first version cleared the flag before running the
   *   callback, and an animation re-entered itself from inside the frame.
   * - **The first frame cannot be paced**, because a compositor only
   *   schedules frame callbacks for a surface it is showing — so until the
   *   first buffer has been presented, frames run from a *timer*. Never from
   *   a microtask: presenting that first buffer needs the event loop (the
   *   dma-buf import is a round trip), and a microtask chain that keeps
   *   painting never yields to it. That was 100% of a core, nothing on
   *   screen, and Ctrl+C ignored.
   * - **Post-present, an empty frame re-arms through the compositor**, so
   *   a renderer that keeps asking without drawing costs a commit per
   *   refresh, not a spin.
   */
  _armFrame() {
    // A drag preview presents only while it draws a drag's icon (see the
    // constructor); the rest of the time no buffer is committed.
    if (this.isDragPreview && !this._drawsIcon()) return;
    // A closed connection arms nothing: a frame request on it rejects at
    // once, the rejection re-arms, and that loop never yields.
    if (this._destroyed || this.app.conn?.destroyed) return;
    if (this._frameArmed) {
      // The repaint rides the frame already in flight — unless that flight is
      // the compositor's silence, in which case this is the moment the app
      // started drawing for nobody (framewatch.js).
      this._frameWatch.workArrived();
      return;
    }
    this._frameArmed = true;
    this.wl.whenConfigured
      .then(() => {
        if (this._destroyed) return;
        if (this._presentInFlight) return; // its vsync runs the next frame
        if (!this._everPresented) {
          const delay = this._eagerFired ? 16 : 0;
          this._eagerFired = true;
          setTimeout(() => this._fireRaf(0), delay);
          return;
        }
        const vsync = this.wl.scheduleFrame();
        this.wl.surface.$.commit();
        this._frameWatch.waiting();
        vsync.then(
          (t) => {
            this._frameWatch.arrived();
            this._fireRaf(t);
          },
          () => this._frameIdle(),
        );
      })
      .catch(() => this._frameIdle());
  }

  /** The frame is over with nothing presented; run again only if asked. */
  _frameIdle() {
    this._frameArmed = false;
    // Nothing is outstanding now — which is not the same as being shown, so
    // the watch stops counting rather than declaring anything.
    this._frameWatch.idle();
    if (!this._destroyed && (this._raf.length || this._frameDirty)) {
      this._armFrame();
    }
  }

  /**
   * Is the compositor still scheduling frames for this surface?
   *
   * False once a frame callback has gone unanswered for long enough to mean
   * the surface is not being shown (framewatch.js) — the app's own animation
   * and simulation are drawing for nobody until this is true again. The tree
   * reads it through `useWindowState().presenting`, which also folds it into
   * `visible`; this is the window-object half of that.
   */
  get presenting() {
    return this._frameWatch.presenting;
  }

  /** Subscribe to it. The X11 and Cocoa windows have no such signal, and
   *  `windowstate.js` takes the absence of this method as "always true". */
  onPresentingChange(fn) {
    this.on('presenting', fn);
    return () => this.off('presenting', fn);
  }

  /** Translate into the content area and clip to it. */
  _enterContent(ctx) {
    const o = this.contentOrigin;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.beginPath();
    // A floating window's bottom corners are rounded like its top ones, and
    // the content is what fills them — the top ones too under an overlay,
    // where there is no headerbar above it.
    const r = this.decor?.enabled ? this.decor.radius * this.wl.scale : 0;
    const top = this._overlaid ? r : 0;
    if (r > 0) ctx.roundRect(0, 0, this.width, this.height, [top, top, r, r]);
    else ctx.rect(0, 0, this.width, this.height);
    ctx.clip();
  }

  /**
   * Run the frame: open the GL frame, paint the decorations, let the
   * renderer paint the content, close, and present.
   *
   * On X11 none of this is needed — an ntk 2d context is an XRender encoder
   * writing straight at the window, so a paint *is* a present. Here a frame
   * has a beginning and an end, and this is where they go, because the
   * renderer's own paint is the callback in the middle.
   */
  _fireRaf(time) {
    if (this._destroyed) return;
    // the drag ended, or the preview was hidden, with this frame on its way
    if (this.isDragPreview && !this._drawsIcon()) {
      this._frameArmed = false;
      return;
    }
    const due = this._raf.splice(0);
    const frameDirty = this._frameDirty;
    if (due.length === 0 && !frameDirty && this._surfaceRaf.length === 0) {
      this._frameArmed = false;
      return;
    }

    const size = this.glctx.beginFrame();
    if (!size) return this._frameIdle();
    // This window's GBM surface is current now, and stays the app's notion of
    // "current" for the frame: an offscreen render, a pane, a context made
    // lazily inside the paint — each asks `app.makeCurrent()` — must not
    // switch to another window's surface mid-frame, or the blit lands on
    // that window and `eglSwapBuffers` on this one is EGL_BAD_SURFACE (the
    // popup crash: its first frame made its context, and `makeCurrent`
    // reached for the toplevel's surface it had cached).
    if (this.glctx.chain?.gbm) this.app._currentSurface = this.glctx.chain.gbm;
    const resized = size.resized || this._resized;
    this._resized = false;
    this._frameSize = { width: size.width, height: size.height, time };
    // the tree paints, and scrolls, pixels with no button drawn on them
    this._uncoverButtons(resized);
    const ctx = this._contexts.get('2d');
    if (ctx) {
      ctx.begin(size.width, size.height, time);
      this._paintFrame(ctx);
      this._enterContent(ctx);
    }

    // `_frameArmed` stays set: a callback that asks for the next frame is
    // queued for the vsync after this present, not run again now.
    for (const fn of due) {
      try {
        fn(time);
      } catch (err) {
        this.emit('error', err);
      }
    }
    // The input method hears about the focused field now, after the paint
    // has laid the tree out and the caret rectangle is current (textinput.js).
    this.app.textInput?.sync(this);

    const painted = this._contexts.get('2d');
    if (this._surfaces.size || this._surfaceRaf.length || this._panes.size) {
      this._runSurfaces(painted, time, resized || frameDirty);
    }
    let treeDrew = false;
    if (painted) {
      painted.restore();
      treeDrew = painted.drew;
      this._coverButtons(painted);
      painted.end();
    }
    this._frameSize = null;

    const drew =
      treeDrew || frameDirty || resized || this._surfaceDamage.length > 0;
    if (!drew) return this._frameIdle();
    this._frameDirty = false;
    void this._present(resized || frameDirty ? 'all' : this._damageFor());
  }

  /**
   * The `<glarea>`s' turn, after the tree has painted: flush the 2D under
   * them, let each draw into its rect, put the 2d context's GL state back,
   * and blend the children's panes over the surfaces.
   *
   * One thing a shared target needs that a child window never did: where
   * the tree repainted *under* a surface that has no frame of its own this
   * time — a background fill reaching under a static scene — the surface's
   * pixels are gone with the repaint, so its node is asked for the frame
   * now, before the present, rather than showing the fill for a frame.
   *
   * `restoreGLState()` is here for the foreign GL specifically: a
   * `<glarea>` draws with entry points nobody is tracking, so the state it
   * left has to be assumed lost. An *offscreen* surface painted in the
   * middle of the frame needs nothing said about it — its context and this
   * one hand the device back and forth on their own (device.js), so a node
   * that drew into one does not have to know the window has GL state.
   */
  _runSurfaces(ctx, time, wholeFrame) {
    ctx?.flush();
    for (const area of this._surfaces) area.drewThisFrame = false;
    this._drainSurfaceFrames(time);
    if (this._surfaces.size) {
      const damage = wholeFrame ? null : this._reactX11Node?._lastDamageRects;
      for (const area of this._surfaces) {
        if (area.drewThisFrame || !area.mapped || area.destroyed) continue;
        if (damage && !damage.some((r) => overlaps(r, area.rect))) continue;
        area._reactX11Node?.requestFrame?.();
      }
      this._drainSurfaceFrames(time);
    }
    if (!ctx) return;
    ctx.restoreGLState();
    if (this._surfaceDamage.length === 0) return;
    for (const pane of this._panes) {
      if (pane.hidden || !pane.presented || pane.destroyed) continue;
      ctx.drawImage(pane.target, pane.rect.x, pane.rect.y);
    }
  }

  _drainSurfaceFrames(time) {
    // a callback may queue the next frame; that one is for the next present
    const due = this._surfaceRaf.splice(0);
    for (const fn of due) {
      try {
        fn(time);
      } catch (err) {
        this.emit('error', err);
      }
    }
  }

  /** Put back what the buttons were painted over. */
  _uncoverButtons(resized) {
    const under = this._underButtons;
    if (!under?.rects.length) return;
    // a resized backing holds nothing of the last frame
    if (!resized) {
      for (const r of under.rects) {
        under.target.copyRect(
          this.glctx.backing,
          { x: r.at, y: 0, width: r.width, height: r.height },
          r.x,
          r.y,
        );
      }
      this.glctx.bindBacking();
    }
    under.rects = [];
  }

  /** Keep what the overlay's buttons are about to cover, and paint them. */
  _coverButtons(ctx) {
    const decor = this.decor;
    const backing = this.glctx.backing;
    if (!this._overlaid || decor.fullscreen || !backing) return;
    const s = this.wl.scale;
    const m = decor.margins();
    const rects = [];
    let at = 0;
    let tall = 0;
    for (const b of decor.buttonRects(this.wl.width - m.left - m.right)) {
      const x = Math.max(0, Math.floor((m.left + b.x) * s));
      const y = Math.max(0, Math.floor((m.top + b.y) * s));
      const width =
        Math.min(backing.width, Math.ceil((m.left + b.x + b.width) * s)) - x;
      const height =
        Math.min(backing.height, Math.ceil((m.top + b.y + b.height) * s)) - y;
      if (width <= 0 || height <= 0) continue;
      rects.push({ x, y, width, height, at });
      at += width;
      tall = Math.max(tall, height);
    }
    if (!rects.length) return;
    ctx.flush();
    let under = this._underButtons;
    if (!under) {
      under = this._underButtons = {
        target: new GLTarget(this.glctx.gl, {
          width: at,
          height: tall,
          stencil: false,
        }),
        rects: [],
      };
    } else {
      under.target.resize(at, tall);
    }
    for (const r of rects) backing.copyRect(under.target, r, r.at, 0);
    under.rects = rects;
    this.glctx.bindBacking();
    ctx.save();
    ctx.scale(s, s);
    decor.paintButtons(ctx, this.wl.width);
    ctx.restore();
    ctx.flush();
  }

  _paintFrame(ctx) {
    if (!this.decor) return;
    const s = this.wl.scale;
    ctx.save();
    ctx.scale(s, s);
    this.decor.paint(ctx, this.wl.width, this.wl.height, this.app.frameText);
    ctx.restore();
  }

  /**
   * What the renderer repainted, as buffer-space rectangles. The window node
   * keeps the rects its last flush painted; `null` means all of it.
   */
  _damageFor() {
    const node = this._reactX11Node;
    const rects = node?._lastDamageRects;
    const extra = this._surfaceDamage.splice(0);
    if (!rects) return 'all';
    const o = this.contentOrigin;
    return [...rects, ...extra].map((r) => ({
      x: r.x + o.x,
      y: r.y + o.y,
      width: r.width,
      height: r.height,
    }));
  }

  /** Hand the painted buffer to the compositor and re-arm the clock. */
  async _present(damage) {
    if (this._destroyed) return;
    this._presentInFlight = true;
    if (SNAPSHOT && (this._presents ?? 0) + 1 === SNAPSHOT_AT) {
      try {
        this.glctx.bindBacking();
        const { width, height } = this.glctx.backing;
        writeFileSync(SNAPSHOT, snapshotPNG(this.glctx.gl, width, height));
        writeSync(2, `react-x11 wayland: wrote ${SNAPSHOT}\n`);
      } catch (err) {
        writeSync(2, `react-x11 wayland: snapshot failed: ${err.message}\n`);
      }
    }
    let vsync;
    try {
      vsync = await this.glctx.endFrame(damage);
    } catch (err) {
      this._presentInFlight = false;
      // The connection going away rejects the frame request this present was
      // waiting on (the library aborts in-flight callbacks on close). That is
      // the app closing, not this window failing — and an 'error' nobody
      // listens for throws: closing a window with a frame in flight, which is
      // any window just resized, crashed with "wl_surface.frame: display
      // closed".
      if (this._destroyed || this.app.conn?.destroyed) return;
      this.emit('error', err);
      return this._frameIdle();
    }
    this._everPresented = true;
    this.wl.mapped = true;
    this._presents = (this._presents ?? 0) + 1;
    if (TRACE) {
      // a synchronous write: Bun buffers process.stderr to a file, and a
      // buffer is what a SIGINT leaves behind
      writeSync(
        2,
        `react-x11 wayland: window ${this.id} present #${this._presents} ` +
          `${damage === 'all' ? 'full' : damage.length + ' rect(s)'}\n`,
      );
    }
    // The frame request `endFrame` put in this commit is the loop's only
    // liveness from here on: the compositor answers it when it next shows
    // this surface, and never if it stops (framewatch.js).
    this._frameWatch.waiting();
    Promise.resolve(vsync).then(
      (t) => {
        this._presentInFlight = false;
        this._frameWatch.arrived();
        if (!this._destroyed) this._fireRaf(t);
      },
      () => {
        this._presentInFlight = false;
        this._frameIdle();
      },
    );
  }

  // ---- window operations -------------------------------------------------

  setTitle(title) {
    if (this.decor) {
      this.decor.title = String(title ?? '');
      this.repaintFrame();
    }
    this.wl.setTitle(title);
    return this;
  }

  setClass() {
    // app_id is fixed at creation; xdg-shell has no later change
    return this;
  }

  /**
   * A size or a state. The renderer's size tracking calls this with
   * `{ width, height }` (device pixels of content); a string is a WM state.
   *
   * A Wayland client *can* pick its own size — it simply commits a buffer
   * that big — unless the compositor is imposing one (maximised, tiled, or
   * mid-resize), in which case the wish is recorded and not acted on.
   */
  setState(state) {
    if (state && typeof state === 'object') {
      if (this.isDragPreview) {
        this._placeDragIcon(state);
        return this;
      }
      // A popup's rect is one placement: the tree places a popup through
      // here whenever the window has a `setState`, and a tooltip that
      // measured itself hidden at (0, 0) is moved to its trigger this way.
      // Dropping `x`/`y` left it in its parent's corner.
      if (this.isPopup && ('x' in state || 'y' in state)) {
        this._placePopup(state);
        return this;
      }
      if ('width' in state || 'height' in state)
        this.resize(state.width ?? this.width, state.height ?? this.height);
      return this;
    }
    if (state === 'maximized') this.wl.maximize(true);
    else if (state === 'fullscreen') this.wl.fullscreen(true);
    else if (state === 'minimized' || state === 'iconic') this.wl.minimize();
    else if (state === 'normal') {
      this.wl.maximize(false);
      this.wl.fullscreen(false);
    }
    return this;
  }

  resize(width, height) {
    if (this.isDragPreview) {
      this._placeDragIcon({ width, height });
      return this;
    }
    const st = this.wl.states;
    const imposed =
      st.has(TOPLEVEL_STATE.MAXIMIZED) ||
      st.has(TOPLEVEL_STATE.FULLSCREEN) ||
      st.has(TOPLEVEL_STATE.RESIZING) ||
      [...st].some(
        (s) =>
          s >= TOPLEVEL_STATE.TILED_LEFT && s <= TOPLEVEL_STATE.TILED_BOTTOM,
      );
    if (imposed && this.wl.configured) {
      this._wanted = { width, height };
      return this;
    }
    const i = this.insets;
    const s = this.wl.scale;
    let w = Math.max(1, Math.round(width / s + i.left + i.right));
    let h = Math.max(1, Math.round(height / s + i.top + i.bottom));
    if (this.isPopup) {
      this.wl.reposition(this.app.wmBase, {
        x: this._popupAt.x,
        y: this._popupAt.y,
        width: w,
        height: h,
      });
    }
    if (this.isLayer) {
      // A stretched axis is the compositor's; the wish on it is not granted.
      const role = this.wl.layer;
      if (role.stretchX) w = this.wl.width;
      if (role.stretchY) h = this.wl.height;
      if (w !== this.wl.width || h !== this.wl.height) role.resize(w, h);
    }
    if (w === this.wl.width && h === this.wl.height) return this;
    this.wl.width = w;
    this.wl.height = h;
    this._resized = true;
    this._frameDirty = true;
    this._armFrame();
    return this;
  }

  move(x, y) {
    if (this.isDragPreview) {
      this._placeDragIcon({ x, y });
      return this;
    }
    if (this.isPopup) {
      this._placePopup({ x, y });
      return this;
    }
    // A toplevel cannot place itself. Not an error: the tree asks on every
    // controlled position, and the compositor's answer is final.
    return this;
  }

  /**
   * Place a popup: `x`/`y` in its parent's content device pixels, `width`/
   * `height` in its own, any of them omitted to keep what it has. One
   * reposition for the whole rect, from the position the tree asked for —
   * not the one the compositor reported, which it may have slid to keep the
   * popup on screen, and which drifted further with every resize.
   */
  _placePopup({ x, y, width, height }) {
    const p = this.parentWindow;
    const pi = p?.geometryInsets ?? { left: 0, top: 0 };
    const ps = p?.scale ?? this.scale;
    if (x != null) this._popupAt.x = x / ps + pi.left;
    if (y != null) this._popupAt.y = y / ps + pi.top;
    const s = this.wl.scale;
    const w =
      width != null ? Math.max(1, Math.round(width / s)) : this.wl.width;
    const h =
      height != null ? Math.max(1, Math.round(height / s)) : this.wl.height;
    this.wl.reposition(this.app.wmBase, {
      x: this._popupAt.x,
      y: this._popupAt.y,
      width: w,
      height: h,
    });
    if (w !== this.wl.width || h !== this.wl.height) {
      this.wl.width = w;
      this.wl.height = h;
      this._resized = true;
      this._frameDirty = true;
      this._armFrame();
    }
  }

  // ---- a drag preview ----------------------------------------------------

  _drawsIcon() {
    return this._dragIcon !== null && this._wantMapped === true;
  }

  /**
   * Draw the live drag's icon (src/wayland/dnd.js). `icon` holds the
   * surface the compositor was given at `start_drag` and the offset it has
   * been given so far. The surface is a new one every drag, so the window's
   * wrapper and the swapchain are pointed at it.
   */
  showAsDragIcon(icon, scale) {
    const app = this.app;
    const old = this.wl;
    const wl = WaylandWindow.createIconSync({
      conn: app.conn,
      compositor: app.compositor,
      surface: icon.surface,
      width: old.width,
      height: old.height,
    });
    wl.scale = scale ?? old.scale;
    wl.compositor = app.compositor;
    wl.useScaling({
      fractionalScaleManager: app.fractionalScale,
      viewporter: app.viewporter,
    });
    app.outputs?.watchWindow(wl);
    old.destroy();
    this.wl = wl;
    this.glctx.window = wl;
    this.glctx.chain.surface = wl.surface;
    this._wire();
    if (app.windows.get(old.surface.id) === this) {
      app.windows.delete(old.surface.id);
      app.windows.set(wl.surface.id, this);
    }
    this._dragIcon = icon;
    this._restartFrames();
    this._resized = wl.scale !== old.scale;
    if (this._resized) {
      this.emit('resize', {
        width: this.width,
        height: this.height,
        x: 0,
        y: 0,
      });
    }
    this._offsetDragIcon();
    this.repaintFrame();
  }

  /** A surface showing nothing is sent no frame callback, so the loop starts
   *  as a new window's does. */
  _restartFrames() {
    this._frameArmed = false;
    this._presentInFlight = false;
    this._everPresented = false;
    this._eagerFired = false;
  }

  /** The drag is over: nothing to draw into until the next one. */
  dragIconDone() {
    this._dragIcon = null;
    this._frameWatch.idle();
  }

  /** The tree placing a preview, as it places any popup. */
  _placeDragIcon({ x, y, width, height }) {
    const ps = this.scale;
    if (x != null || y != null) {
      this._iconAt = {
        x: x != null ? x / ps : (this._iconAt?.x ?? 0),
        y: y != null ? y / ps : (this._iconAt?.y ?? 0),
      };
    }
    if (width != null || height != null) {
      const w = width != null ? Math.round(width / ps) : this.wl.width;
      const h = height != null ? Math.round(height / ps) : this.wl.height;
      if (w !== this.wl.width || h !== this.wl.height) {
        this.wl.width = Math.max(1, w);
        this.wl.height = Math.max(1, h);
        this._resized = true;
        this._frameDirty = true;
      }
    }
    this._offsetDragIcon();
    this._armFrame();
  }

  /**
   * An icon is placed by its offset from the pointer, so what the tree asked
   * for is taken from where the pointer was last known to be — the position
   * the tree itself was given.
   */
  _offsetDragIcon() {
    const icon = this._dragIcon;
    const pointer = this.app.dnd?.dragPointer;
    if (!icon || !pointer || !this._iconAt) return;
    const x = Math.round(this._iconAt.x - pointer.x);
    const y = Math.round(this._iconAt.y - pointer.y);
    const dx = x - icon.x;
    const dy = y - icon.y;
    if (dx === 0 && dy === 0) return;
    icon.x = x;
    icon.y = y;
    // double-buffered, and relative to where the surface is: it lands with
    // the next frame's buffer. Before wl_surface 5 the attach carries it.
    if (this.wl.surface.version >= 5) this.wl.surface.$.offset(dx, dy);
    else this.glctx.chain.nudge(dx, dy);
    this._frameDirty = true;
  }

  getWmStates() {
    const out = [];
    for (const s of this.wl.states)
      for (const n of STATE_NAMES[s] ?? []) out.push(n);
    return out;
  }

  setWmState(state, on = true) {
    if (
      state === 'maximized_vert' ||
      state === 'maximized_horz' ||
      state === 'maximized'
    )
      this.wl.maximize(on);
    else if (state === 'fullscreen') this.wl.fullscreen(on);
    else if (state === 'hidden' && on) this.wl.minimize();
    return this;
  }

  setWindowType() {
    return this;
  }

  setSizeHints(hints = {}) {
    if (this.isPopup) return this;
    const s = this.wl.scale;
    const i = this.insets;
    if (hints.minWidth || hints.minHeight) {
      this.wl.setMinSize(
        (hints.minWidth ?? 0) / s + i.left + i.right,
        (hints.minHeight ?? 0) / s + i.top + i.bottom,
      );
    }
    if (hints.maxWidth || hints.maxHeight) {
      this.wl.setMaxSize(
        (hints.maxWidth ?? 0) / s + i.left + i.right,
        (hints.maxHeight ?? 0) / s + i.top + i.bottom,
      );
    }
    return this;
  }

  setTransientFor(id) {
    if (this.isPopup) return this;
    const parent = id == null ? null : this.app.windowById(id);
    this.wl.setParent(parent?.wl ?? null);
    return this;
  }

  /**
   * The drop side (src/wayland/dnd.js): the window node hands over its
   * DropSession at realize (`_initDnd`), and from then on the app-wide
   * `WaylandDnd` routes this surface's data-device events into it. The
   * method's presence is what tells the tree this backend has drop machinery
   * of its own.
   */
  attachDropTransport(session, node) {
    this.app.dnd?.attach(this, session, node);
    return this;
  }

  /**
   * The source side: hand a `DragSession`'s gesture to a `wl_data_source`
   * (see src/wayland/dnd.js). Called by `DragSession._start` once the
   * threshold is crossed; returns at once, and the session reports back on
   * the source's own events.
   */
  beginDrag(session, native) {
    return this.app.dnd?.beginDrag(this, session, native) ?? null;
  }

  /** The tree's cursor over the content: a name, or `{ picture, scale }`. */
  setCursor(name) {
    this.treeCursor = name ?? 'default';
    if (
      this.app.input?.pointerWindow === this &&
      !this.app.input._frameCursor
    ) {
      showCursor(this.app.seat, this.treeCursor);
    }
    return this;
  }

  /** The tree's cursor as a picture. */
  setCursorImage(image, displayScale) {
    const picture = devicePicture(image, displayScale);
    this.treeCursor = { picture, scale: displayScale };
    if (
      this.app.input?.pointerWindow === this &&
      !this.app.input._frameCursor
    ) {
      return showCursor(this.app.seat, this.treeCursor);
    }
    return true;
  }

  /**
   * A popup's grab: the press outside it that should dismiss it arrives
   * here rather than at whatever is under the pointer. Must precede the
   * popup's first buffer, which is why the request is sent now and the
   * callback answers on the next tick.
   */
  grabPointer(_opts, callback) {
    let error = null;
    if (this.isPopup) {
      const serial = this.app.seat.lastPressSerial || this.app.seat.lastSerial;
      try {
        // Recorded for the initial commit, and false once that is over: a
        // grab taken then holds for as long as the popup is mapped, and
        // there is no second one to take.
        this.wl.takeGrab(this.app.seat.seat, serial);
      } catch (err) {
        error = err;
      }
    }
    queueMicrotask(() => callback?.(error));
    return this;
  }

  ungrabPointer() {
    // a popup's grab ends when the popup does
    return this;
  }

  raise() {
    return this;
  }

  lower() {
    return this;
  }

  map() {
    const wasHidden = this._wantMapped === false;
    this._wantMapped = true;
    if (this.isDragPreview) {
      if (wasHidden && this._dragIcon) this._restartFrames();
      this.app.dnd?.addPreview(this);
      this.repaintFrame();
      return this;
    }
    // A popup's initial commit waits for its map. The grab the tree takes
    // straight after mapping (`PopupNode._mapNow`) must reach the compositor
    // before that commit, and a popup the tree never maps — born `hidden`,
    // or anchored off screen — should never be configured, let alone shown.
    // A microtask, so that grab lands first.
    if (this.wl.initialCommitPending) {
      queueMicrotask(() => this.wl.commitInitial());
    }
    this._armFrame();
    return this;
  }

  unmap() {
    // A hidden preview keeps the icon it was drawing, with nothing on it,
    // and is not one a later drag should pick.
    if (this.isDragPreview) {
      this._wantMapped = false;
      this.app.dnd?.hidePreview(this);
    }
    this.wl.unmap();
    return this;
  }

  /**
   * `xdg_popup.popup_done`: the compositor has dismissed this popup — a
   * press outside it, Escape, the parent losing focus — and already hidden
   * it. On X11 the grab brings that press here, outside the window, and the
   * event manager answers it with `onDismiss` (`_dismissOutside`); here the
   * compositor keeps the press, so the same press is made up, outside, for
   * the same answer. Without it the tree still thought the menu open while
   * the screen showed it gone, and the next click on its button closed
   * nothing.
   */
  _dismissedByCompositor() {
    this.emit('mousedown', {
      x: -1,
      y: -1,
      rootx: -1,
      rooty: -1,
      button: 1,
      buttons: 0,
      time: Date.now() >>> 0,
      dismissed: true,
    });
  }

  /**
   * Where this popup's surface lies in the surface of the toplevel its chain
   * hangs from, in logical pixels: each configure's offset from its parent's
   * window geometry down the chain, plus the toplevel's shadow margin (a
   * popup's geometry is its whole surface). What turns a rectangle in the
   * toplevel into one in the popup — the text-input caret, when mutter has
   * given a grabbing popup the keyboard.
   */
  offsetInRoot() {
    let x = 0;
    let y = 0;
    let w = this;
    for (let i = 0; w?.isPopup && w.parentWindow && i < 16; i++) {
      x += w.wl?.x ?? 0;
      y += w.wl?.y ?? 0;
      w = w.parentWindow;
    }
    const m = w?.wl?.margins ?? { left: 0, top: 0 };
    return { x: x + m.left, y: y + m.top, root: w };
  }

  /**
   * The desktop's frame style or its colours changed (app.js). The frame
   * repaints; if the titlebar's height moved with the title's font, the
   * content keeps its size where the compositor lets it and the surface
   * grows or shrinks round it, and the tree hears a resize where it does
   * not.
   */
  _frameStyleChanged() {
    if (!this.decor) return;
    const before = this.insets.top;
    this.decor.setStyle(this.app.frameStyle?.value, appearanceSnapshot());
    this._insetsMoved(before);
  }

  /** The compositor (or the frame's close button) asked; the tree decides. */
  requestClose() {
    let prevented = false;
    this.emit('close', {
      preventDefault() {
        prevented = true;
      },
      get defaultPrevented() {
        return prevented;
      },
    });
    if (!prevented) this.app.emit('closeRequest', this);
  }

  focus() {
    // Focus is the compositor's to give. xdg-activation can ask, with a token
    // from a recent interaction; without one the request is ignored.
    this.app.activate(this);
    return this;
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._raf.length = 0;
    this._frameWatch.stop();
    this.app.dnd?.detach(this);
    // a preview unmounted mid-drag leaves the drag its icon surface, empty
    const keepSurface = this.app.dnd?.removePreview?.(this) === true;
    this.app.makeCurrent();
    for (const ctx of this._contexts.values()) ctx.destroy?.();
    this._contexts.clear();
    this._underButtons?.target.destroy();
    this.glctx.destroy();
    this.app._forgetWindow(this);
    if (keepSurface) this.wl.unmap();
    this.wl.destroy({ keepSurface });
    this.emit('_destroyed');
  }
}
