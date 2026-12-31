// A part's raster that its layer shows as it is: IOSurfaces handed over by id
// (`setLayerContentsIOSurface`), for a sprite (src/cocoa/sprites.js).
//
// `surfaceToLayer` hands a layer a CGImage of a bitmap, which Core Animation
// copies as it commits, and the bitmap is copied again when it is drawn into
// while that image is alive. A part painted again at every frame of an
// animation inside it paid both each time: a 1442x2406 sidebar with marquees
// in it (Zen Garden 219, through `<Html>` of @react-x11/components) spent
// 15 ms of every commit in the copy.
//
// Shown as it is, a buffer must not be drawn into while anything reads it, so
// a raster is a chain of them, as a window's is (src/cocoa/window.js). A part
// paints itself whole, so a buffer owes nothing to the one shown before it:
// a paint takes any buffer off the layer that the render server has let go of
// (`surfaceIsInUse`) and, on a worker, whose flip off the layer has applied
// (`surface-released`, windowkit/appkit#52). A raster painted once is one
// buffer.

import { BackendContext2D } from '../backend/context2d.js';

/** The most buffers one raster keeps: the one shown, one the render server
 *  may still read, and one to paint. */
const MAX_BUFFERS = 3;

/** Has `native` the verbs a raster shown by IOSurface takes? A pane's bridge
 *  hides `setLayerContentsIOSurface` (src/cocoa/panelayers.js). */
export function canSwapRasters(native) {
  return (
    typeof native?.createSurfaceIOSurface === 'function' &&
    typeof native.setLayerContentsIOSurface === 'function' &&
    typeof native.surfaceIsInUse === 'function'
  );
}

/** A `RasterState` (src/cocoa/presenter.js) over a chain of IOSurfaces. */
export class SwapRaster {
  constructor(app) {
    this.app = app;
    this.width = 0;
    this.height = 0;
    this.buffers = [];
    this.front = null; // on the layer
    this.back = null; // being painted
    this.gen = 0;
    this.ctx = null;
  }

  /** The buffer being painted, or else the one shown, as a `RasterState`'s
   *  surface is its one bitmap. */
  get surface() {
    return (this.back ?? this.front)?.handle ?? null;
  }

  /** The context to paint the whole part into, of this size. */
  ensure(presenter, width, height, scale) {
    const native = presenter.native;
    if (this.width !== width || this.height !== height) {
      this.release(native);
      this.width = width;
      this.height = height;
    }
    if (!this.back) {
      this.back = this._free(native) ?? this._add(native, scale);
      native.surfaceLock?.(this.back.handle);
      this.gen++;
    }
    if (!this.ctx) {
      this.ctx = new BackendContext2D(
        native,
        () => this.back?.handle,
        () => this.gen,
        // a CPU bitmap: a rounded box keeps its corners by reading it back
        { readback: true },
      );
      this.ctx._fonts = presenter.fonts;
    }
    return this.ctx;
  }

  /** Show what was painted on `layer`. */
  show(native, layer, scale) {
    const shown = this.back;
    if (!shown) return;
    this.back = null;
    native.surfaceUnlock?.(shown.handle);
    if (shown.id === null) {
      native.surfaceToLayer(shown.handle, layer);
    } else {
      // a layer's own is 2 until it is told, as `surfaceToLayer` tells it
      native.setLayerProps(layer, { contentsScale: scale });
      native.setLayerContentsIOSurface(layer, shown.id);
    }
    const retired = this.front;
    this.front = shown;
    if (retired && retired !== shown) this._retire(retired);
  }

  /** Let the buffers go. A layer still up holds the one it shows. */
  release(native) {
    if (this.back) native.surfaceUnlock?.(this.back.handle);
    for (const buffer of this.buffers) {
      buffer.unwatch?.();
      native.releaseSurface?.(buffer.handle);
    }
    this.buffers = [];
    this.front = null;
    this.back = null;
  }

  /**
   * A buffer off the layer to paint: of those the render server has let go
   * of, the one off it longest. Null to make another, while the chain has
   * room; past that, the one off it longest, which the server has had
   * longest to finish with.
   */
  _free(native) {
    let free = null;
    let oldest = null;
    for (const buffer of this.buffers) {
      if (buffer === this.front) continue;
      if (!oldest || buffer.offGlassAt < oldest.offGlassAt) oldest = buffer;
      if (!buffer.released || native.surfaceIsInUse(buffer.handle)) continue;
      if (!free || buffer.offGlassAt < free.offGlassAt) free = buffer;
    }
    if (free) return free;
    return this.buffers.length < MAX_BUFFERS ? null : oldest;
  }

  _add(native, scale) {
    let made;
    try {
      made = native.createSurfaceIOSurface(this.width, this.height, scale);
    } catch {
      // no IOSurface to be had: a bitmap, which the layer is given a copy of
      made = {
        handle: native.createSurface(this.width, this.height, scale),
        iosurfaceId: null,
      };
    }
    const buffer = {
      handle: made.handle,
      id: made.iosurfaceId,
      released: true,
      offGlassAt: -Infinity,
      unwatch: null,
    };
    this.buffers.push(buffer);
    return buffer;
  }

  /** A buffer the layer has just stopped showing. */
  _retire(buffer) {
    buffer.offGlassAt = performance.now();
    // on a worker the flip has not happened yet (`surface-released`)
    if (!this.app._threaded || buffer.id === null) return;
    buffer.unwatch?.();
    buffer.released = false;
    buffer.unwatch = this.app.watchSurfaceRelease(buffer.id, () => {
      buffer.unwatch = null;
      buffer.released = true;
    });
  }
}
