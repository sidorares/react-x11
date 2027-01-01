// A drag on Wayland as its source sees it: where the pointer is, and the
// `<popup dragPreview>` drawn under it. A popup cannot follow a drag, so a
// preview has no shell role and paints the icon surface `start_drag` was
// given, offset from the pointer by where the tree put it.
//
// A real backend window needs a GPU dma-buf the mock compositor does not
// take, so the GL context alone is stood in for; the window, the drag and
// the protocol between them are the real ones.
import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';

import { WaylandBackendWindow } from '../../src/wayland/backendwindow.js';
import { WaylandConnection } from '../../src/wayland/connection.js';
import { WaylandDnd } from '../../src/wayland/dnd.js';
import { WaylandGLContext } from '../../src/wayland/glcontext.js';
import { WaylandWindow } from '../../src/wayland/window.js';
import {
  MockCompositor,
  until,
  waylandClientAvailable,
} from './mock-compositor.js';

const SKIP = waylandClientAvailable
  ? false
  : '@windowkit/wayland is not installed';

/** What a window asks of its GL context, presenting by commit alone. */
function standInContext({ window }) {
  return {
    window,
    gl: {},
    backing: null,
    presents: 0,
    chain: { surface: window.surface, gbm: null, nudge() {} },
    beginFrame() {
      return {
        width: this.window.bufferWidth,
        height: this.window.bufferHeight,
        resized: false,
      };
    },
    async endFrame() {
      this.presents++;
      this.window.ackPending();
      this.window.surface.$.commit();
      return 0;
    },
    bindBacking() {},
    destroy() {},
  };
}

const SCALE = 2;
/** The source window's frame, logical. */
const INSETS = { top: 24, left: 1, right: 1, bottom: 1 };

/** The `DragSession` the transport drives, as far as it drives it. */
function spyDrag() {
  return {
    _nativeSession: true,
    currentAction: 'copy',
    types: ['text/plain'],
    actions: ['copy'],
    press: { x: 40, y: 20 },
    moved: [],
    ended: [],
    _resolve: () => 'x',
    nativeMoved(ev) {
      this.moved.push({ ...ev });
    },
    nativeEnded(ev) {
      this.ended.push(ev);
    },
  };
}

async function open(t) {
  t.mock.method(WaylandGLContext, 'createSync', standInContext);
  const mock = new MockCompositor({ width: 640, height: 480 });
  const sock = net.createConnection(await mock.listen());
  await new Promise((r) => sock.once('connect', r));
  const conn = await WaylandConnection.open({ socket: sock });
  const compositor = await conn.require('wl_compositor');
  const wmBase = await conn.require('xdg_wm_base');
  const seatProxy = await conn.require('wl_seat');
  const manager = await conn.require('wl_data_device_manager');
  const device = manager.$.get_data_device(seatProxy.id);
  const errors = [];
  conn.on('error', (e) => errors.push(e));

  const app = {
    conn,
    compositor,
    wmBase,
    scale: SCALE,
    options: {},
    windows: new Map(),
    _activeDrag: null,
    makeCurrent() {},
    _forgetWindow() {},
  };
  app.dnd = new WaylandDnd({
    app,
    device,
    manager,
    seat: { lastPressSerial: 7, lastSerial: 7 },
  });

  const toplevel = WaylandWindow.createSync({
    conn,
    compositor,
    wmBase,
    title: 'source',
    width: 200,
    height: 150,
  });
  await toplevel.whenConfigured;
  const source = { wl: toplevel, insets: INSETS, scale: SCALE };

  const previews = [];
  /** A `<popup dragPreview x={x} y={y}>`, mounted and mapped. */
  const preview = (x, y) => {
    const win = new WaylandBackendWindow(app, {
      overrideRedirect: true,
      dragPreview: true,
      x: x * SCALE,
      y: y * SCALE,
      width: 180 * SCALE,
      height: 34 * SCALE,
    });
    app.windows.set(win.wl.surface.id, win);
    previews.push(win);
    win.map();
    return win;
  };

  /** Start a drag from the source window at its content point (20, 10). */
  const beginDrag = () => {
    const drag = spyDrag();
    app._activeDrag = drag;
    app.dnd.beginDrag(source, drag, { x: 20 * SCALE, y: 10 * SCALE });
    return drag;
  };

  const requests = (name, surfaceId) =>
    mock.sent('wl_surface', name).filter((r) => r.id === surfaceId);

  return {
    mock,
    conn,
    app,
    errors,
    source,
    preview,
    beginDrag,
    /** the icon surface of the newest drag */
    icon: () => mock.sent('wl_data_device', 'start_drag').at(-1).args[2],
    offsets: (id) => requests('offset', id).map((r) => r.args),
    commits: (id) => requests('commit', id).length,
    destroyed: (id) => requests('destroy', id).length,
    close() {
      for (const win of previews) win.destroy();
      try {
        toplevel.destroy();
      } catch {
        /* the connection may be dead */
      }
      conn.destroy();
      mock.close();
    },
  };
}

test(
  'a drag preview shows nothing until a drag, then draws the drag icon',
  { skip: SKIP },
  async (t) => {
    const env = await open(t);
    try {
      // up before the drag, and inert: no frame, and no popup role
      const win = env.preview(34, 24);
      const idle = win.wl.surface.id;
      await env.conn.roundtrip();
      assert.equal(win.glctx.presents, 0);
      assert.equal(env.commits(idle), 0);
      assert.equal(
        env.mock.sent('xdg_wm_base', 'get_xdg_surface').length,
        1,
        'the source window alone has a shell role',
      );

      env.beginDrag();
      await until(() => win.glctx.presents > 0, { what: 'a frame' });
      await env.conn.roundtrip();
      const icon = env.icon();
      assert.equal(win.wl.surface.id, icon, 'drawn into the icon surface');
      assert.ok(env.commits(icon) > 0);
      assert.equal(env.app.windows.get(icon), win, 'filed under the surface');
      // put at (34, 24) with the pointer at (20, 10)
      assert.deepEqual(env.offsets(icon), [[14, 14]]);
      assert.deepEqual(env.errors, []);
    } finally {
      env.close();
    }
  },
);

test(
  'a preview the drag mounts is lent the icon, and one drag does not keep it for the next',
  { skip: SKIP },
  async (t) => {
    const env = await open(t);
    try {
      env.beginDrag();
      const win = env.preview(34, 24);
      await until(() => win.glctx.presents > 0, { what: 'a frame' });
      const first = env.icon();
      assert.equal(win.wl.surface.id, first);

      env.mock.sourceCancelled();
      await until(() => env.app.dnd.dragPointer === null, { what: 'the end' });
      const presents = win.glctx.presents;
      win.repaintFrame();
      await env.conn.roundtrip();
      assert.equal(win.glctx.presents, presents, 'inert once the drag is over');

      env.beginDrag();
      await until(() => win.glctx.presents > presents, { what: 'a frame' });
      await env.conn.roundtrip();
      assert.notEqual(env.icon(), first);
      assert.equal(win.wl.surface.id, env.icon());
      assert.equal(env.destroyed(first), 1, 'the spent surface is let go');
      assert.deepEqual(env.errors, []);
    } finally {
      env.close();
    }
  },
);

test(
  'onDrag follows the pointer over the source window, and the preview keeps its place beside it',
  { skip: SKIP },
  async (t) => {
    const env = await open(t);
    try {
      const drag = env.beginDrag();
      const win = env.preview(34, 24);
      await env.conn.roundtrip();
      const icon = env.icon();

      // surface coordinates: the frame is not part of the content's
      env.mock.dndEnter(env.source.wl.surface.id, drag.types, {
        x: 51,
        y: 84,
      });
      await until(() => drag.moved.length >= 1, { what: 'onDrag' });
      assert.deepEqual(drag.moved.at(-1), { x: 50, y: 60 });
      env.mock.dndMotion(71, 94);
      await until(() => drag.moved.length >= 2, { what: 'onDrag' });
      assert.deepEqual(drag.moved.at(-1), { x: 70, y: 70 });

      // the tree moves the preview with it: the same offset, nothing to send
      win.setState({ x: (70 + 14) * SCALE, y: (70 + 14) * SCALE });
      await env.conn.roundtrip();
      assert.deepEqual(env.offsets(icon), [[14, 14]]);
      // and placing it elsewhere moves it by the difference
      win.setState({ x: (70 + 20) * SCALE, y: (70 + 4) * SCALE });
      await env.conn.roundtrip();
      assert.deepEqual(env.offsets(icon), [
        [14, 14],
        [6, -10],
      ]);

      // over a surface that is not the source's there is no position to give
      const moves = drag.moved.length;
      env.mock.dndLeave();
      env.mock.dndEnter(win.wl.surface.id, drag.types, { x: 5, y: 5 });
      await env.conn.roundtrip();
      assert.equal(drag.moved.length, moves);

      env.mock.sourceCancelled();
      await until(() => drag.ended.length >= 1, { what: 'onDragEnd' });
      assert.deepEqual(
        [drag.ended[0].x, drag.ended[0].y],
        [70, 70],
        'the drag ends where the pointer was last seen',
      );
      assert.deepEqual(env.errors, []);
    } finally {
      env.close();
    }
  },
);

test(
  'a preview unmounted mid-drag leaves the icon to the next one',
  { skip: SKIP },
  async (t) => {
    const env = await open(t);
    try {
      env.beginDrag();
      const one = env.preview(34, 24);
      await until(() => one.glctx.presents > 0, { what: 'a frame' });
      const icon = env.icon();

      one.destroy();
      await env.conn.roundtrip();
      assert.equal(env.destroyed(icon), 0, 'the drag still has its icon');

      const two = env.preview(40, 30);
      await until(() => two.glctx.presents > 0, { what: 'a frame' });
      await env.conn.roundtrip();
      assert.equal(two.wl.surface.id, icon);
      // from the (14, 14) the surface was left at to (20, 20)
      assert.deepEqual(env.offsets(icon), [
        [14, 14],
        [6, 6],
      ]);
      assert.deepEqual(env.errors, []);
    } finally {
      env.close();
    }
  },
);

test(
  'a drag with no preview destroys its icon surface as it ends',
  { skip: SKIP },
  async (t) => {
    const env = await open(t);
    try {
      env.beginDrag();
      await env.conn.roundtrip();
      const icon = env.icon();
      env.mock.sourceCancelled();
      await until(() => env.destroyed(icon) === 1, { what: 'destroy' });
    } finally {
      env.close();
    }
  },
);
