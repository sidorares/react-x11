// Layer promotion in a `<Frame>` pane (design/macos.md §"Layer promotion",
// "In a pane"): the layers a pane's promoted nodes and lifted parts stand
// on, made by the host on the pane's behalf.
//
// A pane process runs no AppKit, and its "window" is a ring of shared
// IOSurfaces the host shows on one sublayer (src/cocoa/panewindow.js,
// src/cocoa/panehost.js). So nothing it made with `createLayer` would ever
// be on glass, and every animation in a pane was painted on the CPU at the
// frame rate: a slide deck in the components browser cost 7.5 ms of paint a
// frame at rest, where the same page in a window of its own paints nothing.
//
// Promotion itself needs no AppKit. Which node may go on a layer, the claim
// of the bitmap under it, the hole in the paint walk, the rasters, their
// versions and the keyframes are all decided over the node tree and drawn
// with CoreGraphics, which a pane has. What needs AppKit is the handful of
// layer verbs promotion calls on the bridge — make a layer, hang it, set its
// properties, attach an animation, show a bitmap — and those are what cross
// here: `RemoteLayers` is a bridge for `CocoaPromotion` whose layer verbs
// are recorded into a batch, every other verb the pane's own, and
// `HostedLayers` replays a batch on the host's bridge under the pane's
// layer. Same code deciding, same code animating; the channel is the only
// new thing.
//
// Three things are easy to undo:
//
// - **A batch goes with the present of the frame that made it**, and the
//   host applies both in one transaction (`CocoaPaneHost.present`). A frame
//   that puts a node on a layer also paints the hole under it, and one that
//   takes it off paints it back: shown apart, the first is a hole for a
//   refresh and the second a node drawn twice, one copy of it faded.
//   A batch made outside a frame — an animation cancelled from a handler —
//   goes on its own (`pane-layers`) once the turn is over, and a frame with
//   nothing to paint sends its batch the same way.
// - **A raster crosses as a copy.** A layer's contents in a window are a
//   CGImage of the raster taken in the call (`surfaceToLayer`), so the
//   presenter may draw into it again at once. The host shows a pane's
//   raster by IOSurface id, which shows the memory itself: so the raster is
//   copied into a shared surface written once and never again, and the
//   host's layer retains it. The copy is kept here until the host says it
//   has looked it up (`pane-layers-shown`), because a freed id goes to the
//   next surface anyone makes and the lookup would find that instead.
// - **An animation's id is the pane's.** The bridge reports an animation's
//   end by the id it was added under, and two processes count their ids
//   from the same place: the host adds it under a name of its own and sends
//   the end back by the pane's (`pane-animation-end`).
import { locked } from './panering.js';

/** A layer the host makes for the pane: what the pane's promotion holds in
 *  place of the bridge's handle, and what a batch names it by. */
class RemoteLayer {
  constructor(id) {
    this.id = id;
  }
}

/** The id the pane's own layer — the one its frames are shown on — goes by
 *  in a batch. Everything promotion hangs on "the window root" hangs here. */
export const ROOT_LAYER = 0;

/** How many copies of rasters a host that stopped answering may leave this
 *  side holding before the oldest is let go anyway. */
const SNAPSHOTS_KEPT = 64;

/** The verbs a pane's bridge has but a pane must not use for a promoted
 *  part: a source shows itself on a layer here, and none of these is one
 *  the host has (sprites decline the part, and its element draws it). */
const HIDDEN = new Set([
  'setLayerContentsIOSurface',
  'createVideoSurface',
  'createGradientLayer',
  'presentationValue',
]);

/** Can a pane's bridge copy a raster into a surface the host can look up? */
export function canSendLayers(native) {
  return (
    typeof native?.createSurface === 'function' &&
    typeof native.createSurfaceIOSurface === 'function' &&
    typeof native.copySurfaceRegion === 'function'
  );
}

/** Can a host's bridge make a pane's layers and show a raster by id? */
export function canHostLayers(native) {
  return (
    typeof native?.createLayer === 'function' &&
    typeof native.addSublayer === 'function' &&
    typeof native.setLayerProps === 'function' &&
    typeof native.setLayerContentsIOSurface === 'function'
  );
}

/** Layer handles in a props bag as ids: a mask is a layer. */
function encodeProps(props) {
  let out = props;
  for (const key of Object.keys(props)) {
    const value = props[key];
    if (value instanceof RemoteLayer) {
      if (out === props) out = { ...props };
      out[key] = { $layer: value.id };
    }
  }
  return out;
}

/**
 * The pane's end: a bridge for `CocoaPromotion` whose layer verbs go into a
 * batch, and whose every other verb — the drawing a raster is painted with,
 * above all — is the pane's own bridge's.
 */
export class RemoteLayers {
  /**
   * `host` is what the host said it can do (`layersForPanes`): the
   * transform forms its bridge takes, and whether it has shape layers.
   * `onQueued()` hears that a batch has something in it.
   */
  constructor(native, host, onQueued) {
    this._native = native;
    this._host = host ?? {};
    this._onQueued = onQueued;
    this._seq = 0;
    this._ops = [];
    this._snapshots = []; // copies in this batch, not yet posted
    this._posted = []; // { seq, handle } posted, not yet answered
    this._batch = 0;
    this._shownSeq = 0;
    // a surface's size, which `surfaceToLayer` copies it at
    this._sizes = new Map();
    this.root = new RemoteLayer(ROOT_LAYER);
    this.destroyed = false;
    const own = this._verbs();
    const bound = new Map();
    // over an empty target, so no invariant of the bridge's own object binds
    // what this answers
    this.native = new Proxy(
      {},
      {
        get: (_, key) => {
          if (Object.hasOwn(own, key)) return own[key];
          if (typeof key === 'string' && HIDDEN.has(key)) return undefined;
          const value = native[key];
          if (typeof value !== 'function') return value;
          let fn = bound.get(key);
          if (!fn) bound.set(key, (fn = value.bind(native)));
          return fn;
        },
        has: (_, key) =>
          Object.hasOwn(own, key)
            ? own[key] !== undefined
            : !HIDDEN.has(key) && key in native,
      },
    );
  }

  _op(op) {
    if (this.destroyed) return;
    const first = this._ops.length === 0;
    this._ops.push(op);
    if (first) this._onQueued?.();
  }

  _verbs() {
    const native = this._native;
    const shapes = this._host.shapes === true;
    const verbs = {
      remoteLayers: true,
      createLayer: () => {
        const layer = new RemoteLayer(++this._seq);
        this._op(['create', layer.id, 'layer']);
        return layer;
      },
      addSublayer: (parent, child) => this._op(['add', parent.id, child.id]),
      removeFromSuperlayer: (layer) => {
        if (layer) this._op(['remove', layer.id]);
      },
      setLayerProps: (layer, props) =>
        this._op(['props', layer.id, encodeProps(props)]),
      addAnimation: (layer, keyPath, opts, key) =>
        this._op(['anim', layer.id, keyPath, opts, key]),
      removeAnimation: (layer, key) => this._op(['unanim', layer.id, key]),
      // a batch is one transaction on the host, with actions off
      txBegin: () => {},
      txCommit: () => {},
      transformForms: () => this._host.forms ?? undefined,
      createSurface: (width, height, scale) => {
        const surface = native.createSurface(width, height, scale);
        this._sizes.set(surface, { width, height, scale });
        return surface;
      },
      releaseSurface: (surface) => {
        this._sizes.delete(surface);
        native.releaseSurface?.(surface);
      },
      surfaceToLayer: (surface, layer) => this._contents(surface, layer),
    };
    if (shapes) {
      verbs.createShapeLayer = () => {
        const layer = new RemoteLayer(++this._seq);
        this._op(['create', layer.id, 'shape']);
        return layer;
      };
      verbs.setShapeProps = (layer, props) =>
        this._op(['shape', layer.id, encodeProps(props)]);
    } else {
      verbs.createShapeLayer = undefined;
      verbs.setShapeProps = undefined;
    }
    return verbs;
  }

  /** A raster on a layer: a copy of it, written once, by id. */
  _contents(surface, layer) {
    const size = this._sizes.get(surface);
    if (!size || this.destroyed) return;
    const native = this._native;
    const made = native.createSurfaceIOSurface(
      size.width,
      size.height,
      size.scale,
      true,
    );
    locked(native, made.handle, () =>
      native.copySurfaceRegion(surface, made.handle, null),
    );
    this._snapshots.push(made.handle);
    this._op(['contents', layer.id, made.iosurfaceId, size.scale]);
  }

  /** Whether a batch is waiting to go. */
  get pending() {
    return this._ops.length > 0;
  }

  /** The batch so far, numbered, and a fresh one begun — or null. */
  take() {
    if (this._ops.length === 0) return null;
    const seq = ++this._batch;
    const ops = this._ops;
    this._ops = [];
    for (const handle of this._snapshots.splice(0)) {
      this._posted.push({ seq, handle });
    }
    while (this._posted.length > SNAPSHOTS_KEPT) {
      this._native.releaseSurface?.(this._posted.shift().handle);
    }
    return { seq, ops };
  }

  /** The host has applied every batch to `seq`: the copies they named are
   *  its layers' now, and ours go. */
  shown(seq) {
    if (!(seq > this._shownSeq)) return;
    this._shownSeq = seq;
    const release = this._native.releaseSurface;
    this._posted = this._posted.filter((p) => {
      if (p.seq > seq) return true;
      release?.call(this._native, p.handle);
      return false;
    });
  }

  /** Everything let go: the pane's window is going, and its layers with
   *  it. A batch still waiting is the caller's to post first. */
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    const release = this._native.releaseSurface;
    for (const handle of this._snapshots.splice(0)) {
      release?.call(this._native, handle);
    }
    for (const p of this._posted.splice(0)) {
      release?.call(this._native, p.handle);
    }
    this._ops = [];
  }
}

let hostSeq = 0;

/** An event as data, for the channel. */
function plain(ev) {
  const out = {};
  for (const key in ev ?? {}) {
    const value = ev[key];
    if (
      value === null ||
      (typeof value !== 'object' && typeof value !== 'function')
    ) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * The host's end: the pane's layers, made here under a box of their own on
 * the pane's layer — above the bitmap the pane presents, as a window's are
 * above its own — and every batch replayed on this bridge.
 */
export class HostedLayers {
  /** `parent` is the pane's layer; `send` the pane's channel. */
  constructor(app, parent, send) {
    this.app = app;
    this._native = app._native;
    this._send = send;
    this._prefix = `pane${++hostSeq}:`;
    this._ends = new Set(); // our names for the animations still running
    this.box = this._native.createLayer();
    this._native.addSublayer(parent, this.box);
    this._boxProps = {};
    // id -> { layer, parent: id | null, kids: Set<id> }
    this._layers = new Map([
      [ROOT_LAYER, { layer: this.box, parent: null, kids: new Set() }],
    ]);
    this.destroyed = false;
  }

  /**
   * Where the pane's layers may show, in points of the pane's layer: as much
   * of it as the frame on it covers, from the top left, as a frame there is
   * shown at its size. `hidden` while the frame is stretched across the
   * layer instead, which the layers would not be (`PaneLayer._anchoredNow`).
   */
  setBox(width, height, hidden) {
    if (this.destroyed) return;
    const next = {
      frame: [0, 0, Math.max(0, width), Math.max(0, height)],
      masksToBounds: true,
      hidden,
    };
    const was = this._boxProps;
    if (
      was.hidden === next.hidden &&
      was.frame?.every((v, i) => v === next.frame[i])
    ) {
      return;
    }
    this._boxProps = next;
    this._native.setLayerProps(this.box, next);
  }

  /**
   * One batch of the pane's (`RemoteLayers.take`), applied — in the caller's
   * transaction, which for a batch that came with a present is the one the
   * present flips in — and answered.
   */
  apply(batch) {
    if (this.destroyed || !batch) return;
    const native = this._native;
    const removed = new Set();
    native.txBegin?.({ disableActions: true });
    try {
      for (const op of batch.ops ?? []) {
        try {
          this._applyOp(op, removed);
        } catch (err) {
          // a raster freed before it got here: the layer keeps what it had
          if (!/IOSurfaceLookup/.test(err?.message ?? '')) throw err;
        }
      }
    } finally {
      native.txCommit?.();
    }
    // a layer taken down and not hung again in the same batch is gone for
    // good — the pane never hangs a layer again once it lets one go — and
    // so is everything under it
    for (const id of removed) {
      const entry = this._layers.get(id);
      if (entry && entry.parent === null && id !== ROOT_LAYER) this._free(id);
    }
    this._send?.({ type: 'pane-layers-shown', seq: batch.seq });
  }

  _decode(props) {
    let out = props;
    for (const key of Object.keys(props ?? {})) {
      const value = props[key];
      if (value && typeof value === 'object' && '$layer' in value) {
        if (out === props) out = { ...props };
        out[key] = this._layers.get(value.$layer)?.layer ?? null;
      }
    }
    return out;
  }

  _applyOp(op, removed) {
    const native = this._native;
    const [verb, id] = op;
    if (verb === 'create') {
      if (this._layers.has(id)) return;
      const layer =
        op[2] === 'shape' && typeof native.createShapeLayer === 'function'
          ? native.createShapeLayer()
          : native.createLayer();
      this._layers.set(id, { layer, parent: null, kids: new Set() });
      return;
    }
    if (verb === 'add') {
      const parent = this._layers.get(id);
      const child = this._layers.get(op[2]);
      if (!parent || !child) return;
      if (child.parent !== null)
        this._layers.get(child.parent)?.kids.delete(op[2]);
      child.parent = id;
      parent.kids.add(op[2]);
      removed.delete(op[2]);
      native.addSublayer(parent.layer, child.layer);
      return;
    }
    const entry = this._layers.get(id);
    if (!entry) return;
    switch (verb) {
      case 'remove':
        if (id === ROOT_LAYER) return;
        if (entry.parent !== null) {
          this._layers.get(entry.parent)?.kids.delete(id);
        }
        entry.parent = null;
        removed.add(id);
        native.removeFromSuperlayer(entry.layer);
        return;
      case 'props':
        native.setLayerProps(entry.layer, this._decode(op[2]));
        return;
      case 'shape':
        native.setShapeProps?.(entry.layer, this._decode(op[2]));
        return;
      case 'anim': {
        const [, , keyPath, opts, key] = op;
        const paneId = opts?.id;
        const ours = paneId != null ? `${this._prefix}${paneId}` : undefined;
        if (ours) {
          this._ends.add(ours);
          (this.app._animationEnds ??= new Map()).set(ours, (ev) => {
            this.app._animationEnds.delete(ours);
            this._ends.delete(ours);
            if (this.destroyed) return;
            this._send?.({
              type: 'pane-animation-end',
              id: paneId,
              ev: { ...plain(ev), id: paneId },
            });
          });
        }
        native.addAnimation(
          entry.layer,
          keyPath,
          ours ? { ...opts, id: ours } : opts,
          key,
        );
        return;
      }
      case 'unanim':
        native.removeAnimation(entry.layer, op[2]);
        return;
      case 'contents':
        native.setLayerContentsIOSurface(entry.layer, op[2]);
        native.setLayerProps(entry.layer, { contentsScale: op[3] });
        return;
      default:
        return;
    }
  }

  /** A layer and everything under it, out of the books. */
  _free(id) {
    const entry = this._layers.get(id);
    if (!entry) return;
    this._layers.delete(id);
    for (const kid of entry.kids) this._free(kid);
  }

  /** The pane is going, and its layers with it. */
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const id of this._ends) this.app._animationEnds?.delete(id);
    this._ends.clear();
    this._native.removeFromSuperlayer(this.box);
    this._layers.clear();
  }
}
