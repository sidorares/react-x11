// Tier D: a GLES rendering context whose frames reach the compositor as
// dma-buf, with no pixels on the socket and no CPU rasterisation anywhere.
//
// The addon this leans on is misnamed by history. `x11-dri`'s `Gpu` is GBM +
// EGL + GLES on a DRM render node and never touches X — the X part of the
// package is the *presentation* half, DRI3 and Present, which is exactly the
// half Wayland replaces. So the accelerated backend costs a swapchain and
// nothing else; the GL context, the device selection and the buffer export
// are already there and already shared with the X11 backend.
//
// A frame here has three parts, and the middle one is the renderer's:
//
//   beginFrame()   bind the backing target at the window's buffer size
//   …the 2d context paints into it, partially, as it would into a pixmap…
//   endFrame()     copy what changed into the swapchain buffer, swap, and
//                  commit — with the configure ack and the frame request in
//                  that same commit
//
// The backing target (target.js) is what makes partial repaints correct on a
// rotating swapchain; see swapchain.js for why the copy is sized the way it
// is. It also means the window's EGL config needs no stencil bits of its own
// — the target carries them — though they are still requested, cheaply, for
// anything that draws straight at the swapchain (a `<glarea>`).

import fs from 'node:fs';
import { createRequire } from 'node:module';
import { WaylandSwapchain } from './swapchain.js';
import { GLTarget } from './target.js';

const require = createRequire(import.meta.url);

/**
 * One GPU context per pixel format, not one per surface.
 *
 * An EGL context is expensive — a device, a GBM device, a display, a config
 * scan — and every surface in an app wants the same one; sharing it also
 * means textures and programs are shared between surfaces, as they are
 * between canvases in a browser tab. The cost is that exactly one surface is
 * current at a time, which `beginFrame` takes care of.
 *
 * Kept per x11-dri module, which is one object in practice and a fresh fake
 * in each test.
 */
const gpuCaches = new WeakMap();

function cacheFor(dri) {
  let cache = gpuCaches.get(dri);
  if (!cache) gpuCaches.set(dri, (cache = new Map()));
  return cache;
}

/** `/dev/dri/card*`, in numeric order. */
export function listCardNodes(readdir = fs.readdirSync) {
  let names;
  try {
    names = readdir('/dev/dri');
  } catch {
    return [];
  }
  return names
    .map((name) => /^card(\d+)$/.exec(name))
    .filter(Boolean)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((m) => `/dev/dri/${m[0]}`);
}

/**
 * The DRM nodes to try for the shared context, in order; `undefined` is
 * x11-dri's own choice, the first render node.
 *
 * A named device is the only one tried: asking for a device and getting
 * another would be a worse surprise than the error. Otherwise the render
 * node, as ever. A machine with no render node at all — a GitHub-hosted
 * runner, a Hyper-V or VirtualBox guest — can still have a card node Mesa
 * renders on in software, through kms_swrast, so those are tried in turn.
 * With neither, x11-dri's default once more, so its own reason is the one
 * reported.
 */
export function gpuCandidates({ requested, renderNodes, cardNodes }) {
  if (requested) return [requested];
  if (renderNodes.length) return [undefined];
  return cardNodes.length ? cardNodes : [undefined];
}

/**
 * The packages that ship each library the GPU context loads at run time,
 * per distribution family. x11-dri `dlopen`s them rather than linking, so
 * a machine without Mesa installs the addon fine and fails here — a
 * minimal VM guest image or a container, most often — with the dynamic
 * loader's message, which names a file and no package.
 */
const GPU_LIBRARY_PACKAGES = {
  'libgbm.so.1': {
    debian: 'libgbm1',
    fedora: 'mesa-libgbm',
    arch: 'mesa',
    alpine: 'mesa-gbm',
  },
  'libEGL.so.1': {
    debian: 'libegl1',
    fedora: 'libglvnd-egl',
    arch: 'libglvnd',
    alpine: 'mesa-egl',
  },
  'libGLESv2.so.2': {
    debian: 'libgles2',
    fedora: 'libglvnd-gles',
    arch: 'libglvnd',
    alpine: 'mesa-gles',
  },
};

// The drivers those libraries load: without them EGL finds no device even
// in software, which is what a guest with no virtio-gpu 3D renders with.
const MESA_DRIVERS = {
  debian: 'libgl1-mesa-dri',
  fedora: 'mesa-dri-drivers',
  arch: 'mesa',
  alpine: 'mesa-dri-gallium',
};

/**
 * What to do about a GPU context that failed for want of a shared library,
 * or `null` when the failure was something else.
 */
export function missingGpuLibraryHint(message) {
  const m = /([\w.+-]+\.so(?:\.\d+)*): cannot open shared object file/.exec(
    message,
  );
  if (!m) return null;
  const lib = m[1];
  // Every library and the drivers in one command: naming only the one the
  // loader tripped on moves the failure to the next library on the next run.
  const install = (family, cmd) => {
    const names = new Set(
      Object.values(GPU_LIBRARY_PACKAGES).map((pkgs) => pkgs[family]),
    );
    names.add(MESA_DRIVERS[family]);
    return `  ${cmd} ${[...names].join(' ')}`;
  };
  return (
    `${lib} is not installed. The Wayland backend renders through Mesa's ` +
    'GBM, EGL and GLES libraries; install them with your package manager:\n' +
    install('debian', 'sudo apt-get install') +
    '\n' +
    install('fedora', 'sudo dnf install') +
    '\n' +
    install('arch', 'sudo pacman -S') +
    '\n' +
    install('alpine', 'sudo apk add') +
    '\nOr leave the Wayland backend (it is opt-in): unset REACT_X11_BACKEND ' +
    "or drop backend: 'wayland', and the app runs on X11 — Xwayland on a " +
    'Wayland desktop. See docs/wayland-backend.md, "The GPU context".'
  );
}

function requireDri() {
  try {
    return require('x11-dri');
  } catch (err) {
    throw new Error(
      'the accelerated backend needs the optional x11-dri addon, which is not installed',
      { cause: err },
    );
  }
}

/**
 * The GPU context for a pixel format, made once and shared.
 *
 * The device is `devicePath` (`glPolicy.devicePath`), else
 * `REACT_X11_GL_DEVICE`, else whatever {@link gpuCandidates} finds. The
 * cache is keyed by what was asked for rather than what was found, so the
 * app's context and every window's resolve to the same one.
 *
 * @param {object} [seams] for the tests: the environment, and the card nodes
 */
export function sharedGpu(
  dri,
  { format, depthSize, stencilSize, devicePath },
  { env = process.env, cardNodes = listCardNodes } = {},
) {
  const requested = devicePath || env.REACT_X11_GL_DEVICE || null;
  const cache = cacheFor(dri);
  const key = `${format}|${depthSize}|${stencilSize}|${requested ?? ''}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const candidates = gpuCandidates({
    requested,
    renderNodes: requested ? [] : dri.listRenderNodes(),
    cardNodes: requested ? [] : cardNodes(),
  });
  const failures = [];
  for (const path of candidates) {
    try {
      const gpu = new dri.Gpu({
        format,
        depthSize,
        stencilSize,
        ...(path ? { devicePath: path } : {}),
      });
      cache.set(key, gpu);
      return gpu;
    } catch (err) {
      failures.push({ path, err });
    }
  }
  const tried = failures
    .map(
      ({ path, err }) => `${path ?? 'the default render node'}: ${err.message}`,
    )
    .join('; ');
  const hint = missingGpuLibraryHint(tried);
  throw new Error(
    `could not create a GPU context on ${tried}` + (hint ? `\n${hint}` : ''),
    { cause: failures.at(-1).err },
  );
}

export class WaylandGLContext {
  /**
   * Build the context with nothing to await.
   *
   * Only `zwp_linux_dmabuf_v1` had to be bound asynchronously, and an app
   * binds it once at startup; the GPU context itself never needed the
   * compositor. React's commit phase cannot await, and that is where windows
   * are made.
   */
  static createSync({ conn, window, dmabuf, policy = {} }) {
    const dri = requireDri();
    const probe = dri.probe();
    if (probe.gbm !== true || probe.egl !== true || probe.gles !== true) {
      throw new Error(
        `this machine cannot render on the GPU: gbm=${probe.gbm}, egl=${probe.egl}, gles=${probe.gles}`,
      );
    }
    if (!dmabuf) {
      throw new Error(
        'this compositor does not advertise zwp_linux_dmabuf_v1, so GPU buffers cannot be handed to it',
      );
    }
    // Alpha by default: client-side decorations want rounded corners, and a
    // fully opaque window says so with `set_opaque_region` instead, which is
    // the cheaper signal anyway.
    const alpha = policy.alpha ?? true;
    const format = alpha ? dri.FORMAT.ARGB8888 : dri.FORMAT.XRGB8888;
    const gpu = sharedGpu(dri, {
      format,
      depthSize: policy.depthSize ?? 16,
      stencilSize: policy.stencilSize ?? 8,
      devicePath: policy.devicePath,
    });
    const chain = new WaylandSwapchain({
      surface: window.surface,
      dmabuf,
      gpu,
      dri,
      format,
      policy,
    });
    return new WaylandGLContext({
      conn,
      window,
      dri,
      gpu,
      chain,
      format,
      policy,
    });
  }

  /** The asynchronous form, for scripts that are not inside a React commit. */
  static async create({ conn, window, policy = {} }) {
    const dmabuf = await conn.bind('zwp_linux_dmabuf_v1');
    return WaylandGLContext.createSync({ conn, window, dmabuf, policy });
  }

  constructor({ conn, window, dri, gpu, chain, format, policy = {} }) {
    this.conn = conn;
    this.window = window;
    this.dri = dri;
    this.gpu = gpu;
    this.chain = chain;
    this.format = format;
    this.policy = policy;
    /** The GL entry points — WebGL-shaped and camelCase. */
    this.gl = gpu.gl;
    this.destroyed = false;
    /** the persistent pixels the renderer paints into */
    this.backing = null;
    this._surface = null;
    this._inFrame = false;
    this.lastFramePresented = false;

    chain.onError = (err) => {
      this.destroyed = true;
      window.emit('error', err);
    };
  }

  /** What the driver actually gave us, which can exceed what was asked for. */
  get glVersion() {
    return this.gpu.glVersion;
  }

  get features() {
    return this.gpu.features;
  }

  get width() {
    return this.backing?.width ?? 0;
  }

  get height() {
    return this.backing?.height ?? 0;
  }

  /**
   * Make the context current, size the swapchain and the backing target to
   * the window's buffer size, and bind the target for drawing.
   *
   * The size is taken from the window rather than passed in because the
   * compositor owns it: a configure may have landed between two frames, and
   * drawing at the old size would produce a buffer the compositor stretches.
   *
   * @returns {{width:number, height:number, resized:boolean}|null}
   */
  beginFrame() {
    if (this.destroyed) return null;
    const w = this.window.bufferWidth;
    const h = this.window.bufferHeight;
    // a window whose viewport shows part of a buffer keeps its buffers
    // through a resize that fits them (`surfaceFor`'s slack)
    const surface = this.chain.surfaceFor(w, h, {
      slack: this.window.showsPartOfBuffer === true,
    });
    this._surface = surface;
    this.gpu.makeCurrent(surface);
    let resized = false;
    if (!this.backing) {
      this.backing = new GLTarget(this.gl, {
        width: w,
        height: h,
        stencil: true,
      });
      resized = true;
    } else if (this.backing.width !== w || this.backing.height !== h) {
      // Contents are dropped: a resize relayouts and repaints everything
      // upstairs (listeners.js: `invalidate(true, null, 'resize')`).
      this.backing.resize(w, h);
      resized = true;
    }
    this.backing.bind();
    this._inFrame = true;
    return { width: w, height: h, resized };
  }

  /**
   * Route GL draws at the backing target again — for a `<glarea>` that bound
   * its own framebuffer in between, or anything else that touched the
   * binding.
   */
  bindBacking() {
    this.backing?.bind();
  }

  /**
   * Finish the frame, hand it over, and hand back the frame clock.
   *
   * Pacing is owned here rather than by the caller because the two have to be
   * atomic and the failure is silent if they are not. A `wl_surface.frame`
   * request is only *delivered* by a commit, so a loop that asks for the
   * callback and then discovers it has nothing to present — every buffer
   * still held by the compositor, which is a normal thing to happen — waits
   * forever on a callback the compositor was never told to schedule. That
   * deadlock is what this method exists to make unrepresentable: the request
   * goes out with the commit, and when there is no frame to show, an empty
   * commit delivers it anyway so the clock keeps ticking and the next frame
   * gets its turn.
   *
   * @param {Array<{x,y,width,height}>|'all'} [damage] what the frame changed,
   *   in buffer coordinates. Defaults to everything.
   * @returns {Promise<number>} the frame callback's timestamp, once the
   *   compositor says it is time to draw again. An async function cannot
   *   hand back a promise unsettled — returning `vsync` makes the caller's
   *   `await` wait for it — which is what keeps one present in flight in
   *   `_present`, and why a connection closing mid-frame rejects there.
   */
  async endFrame(damage = 'all') {
    // Always a promise for the frame clock, even when there is no frame:
    // callers chain off it unconditionally.
    if (this.destroyed || !this._inFrame)
      return Promise.resolve(Promise.resolve(0));
    this._inFrame = false;
    const gl = this.gl;
    const win = this.window;

    // The copy: backing -> the swapchain's back buffer, sized by what the
    // next buffer might be missing. Then the GPU work is settled (optionally
    // through a fence rather than a stall) before the swap hands it over.
    const rects = this.chain.blitHint(damage);
    // into the top left of a buffer that may be larger than the window
    this.backing.blitTo(
      null,
      rects === 'all' ? null : rects,
      this.chain.allocWidth,
      this.chain.allocHeight,
    );
    await this._settleGpu();

    // Queued before anything that commits, so one commit carries the frame
    // request, the configure ack, and the buffer.
    const vsync = win.scheduleFrame();
    win.ackPending();
    // Another window's frame may have run in the await above and made its
    // own surface current. eglSwapBuffers on a surface that is not current
    // is EGL_BAD_SURFACE (0x300d): the second window of examples/windows.jsx.
    this.gpu.makeCurrent(this._surface);
    const presented = await this.chain.swap(damage);
    // the part of the buffer just attached that is the window — only with a
    // buffer, since the one shown otherwise is the last, of its own size
    if (presented) win.showBufferPart?.(this.chain.width, this.chain.height);
    // `swap` attached and damaged but did not commit; and when nothing went
    // out — every buffer busy — the frame request still needs a commit to be
    // delivered. Either way, exactly one commit.
    if (!this.destroyed && !win.destroyed) win.surface.$.commit();
    if (presented) win.mapped = true;
    this.lastFramePresented = presented;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return vsync;
  }

  /**
   * Wait for the GPU to finish this frame *without* blocking the thread.
   *
   * `eglSwapBuffers` inside `Surface.swap()` waits for the frame's commands
   * to complete, and that wait is a hard stall of the JS thread — measured at
   * ~10ms per frame on this machine's virtio-gpu, and size-independent, so it
   * is round-trip latency to the host rather than fill rate. A stalled thread
   * is a thread not reading input or protocol events.
   *
   * A fence turns that stall into something the event loop can interleave
   * with: signal after the draw commands, then poll with a zero timeout,
   * yielding between polls so input and Wayland events get their turn. The
   * work takes just as long — this trades a blocked thread for a busy one
   * (measured: −0.9% frame rate) — so it is off by default and
   * `glPolicy: { fence: true }` turns it on where responsiveness matters more
   * than a core.
   */
  async _settleGpu() {
    if (!this.policy?.fence) return;
    const gl = this.gl;
    if (!this.gpu.features?.sync) return;
    let sync;
    try {
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    } catch {
      return;
    }
    if (!sync) return;
    gl.flush();
    try {
      for (let spins = 0; spins < 10000; spins++) {
        const r = gl.clientWaitSync(sync, 0, 0);
        if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) return;
        if (r !== gl.TIMEOUT_EXPIRED) return;
        await new Promise((resolve) => setImmediate(resolve));
      }
    } finally {
      gl.deleteSync(sync);
    }
  }

  canRender() {
    return this.chain.canRender();
  }

  set onReady(fn) {
    this.chain.onReady = fn;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this._surface) {
      try {
        this.gpu.makeCurrent(this._surface);
        this.backing?.destroy();
      } catch {
        /* context already gone */
      }
    }
    this.backing = null;
    this.chain.destroy();
    // The Gpu is shared; it outlives any one context.
  }
}
