// `<window titleBar="overlay">` on Wayland: the headerbar leaves the frame's
// insets, the buttons stay where they were and answer presses, and a press on
// the bar is the tree's unless the drag regions say it moves the window.
import assert from 'node:assert/strict';
import net from 'node:net';
import { after, before, test } from 'node:test';

import { WaylandBackendWindow } from '../../src/wayland/backendwindow.js';
import { WaylandConnection } from '../../src/wayland/connection.js';
import { Decorations, SHADOW_MARGINS } from '../../src/wayland/decorations.js';
import { InputRouter } from '../../src/wayland/input.js';
import { WaylandSeat } from '../../src/wayland/seat.js';
import { WaylandWindow, TOPLEVEL_STATE } from '../../src/wayland/window.js';
import { MockCompositor, waylandClientAvailable } from './mock-compositor.js';
import { record, routerApp, routedWindow } from './harness.js';

const SKIP = waylandClientAvailable
  ? false
  : '@windowkit/wayland is not installed';

const frame = (overlay, layout = 'appmenu:close') => {
  const d = new Decorations();
  d.setStyle({ ...d.style, buttonLayout: layout }, null);
  d.overlay = overlay;
  d.marginsOf = () => SHADOW_MARGINS;
  return d;
};

test('an overlay takes the headerbar out of the insets', () => {
  const plain = frame(null);
  const over = frame({ height: 40 });
  assert.equal(plain.insets().top, SHADOW_MARGINS.top + 47 + 1);
  assert.equal(over.insets().top, SHADOW_MARGINS.top);
  assert.equal(over.barHeight, 40);
  assert.equal(frame({}).barHeight, 47, 'no height named: the frame’s own');
});

test('useTitleBar is told the side the buttons are on, and no more', () => {
  assert.deepEqual(frame({ height: 40 }).titleBarState(), {
    overlay: true,
    height: 40,
    insetLeft: 0,
    insetRight: 48,
  });
  assert.deepEqual(
    frame({ height: 40 }, 'close,minimize,maximize:').titleBarState(),
    { overlay: true, height: 40, insetLeft: 122, insetRight: 0 },
  );
  const full = frame({ height: 40 });
  full.setState(new Set([TOPLEVEL_STATE.FULLSCREEN]));
  assert.equal(full.titleBarState().insetRight, 0);
  assert.equal(full.titleBarState().height, 40);
});

test('the bar is the tree’s, its buttons the frame’s', () => {
  const d = frame({ height: 40 });
  const m = SHADOW_MARGINS;
  const w = 600 + m.left + m.right;
  const h = 400 + m.top + m.bottom;
  assert.equal(d.hitTest(m.left + 100, m.top + 10, w, h).kind, 'content');
  assert.deepEqual(d.hitTest(m.left + 576, m.top + 20, w, h), {
    kind: 'button',
    id: 'close',
  });
  const [close] = d.buttonRects(600);
  assert.ok(close.x <= 564 && close.x + close.width >= 588);
});

// ---- routed input ----------------------------------------------------------

let mock;
let conn;
let win;
let moves;

before(async () => {
  if (SKIP) return;
  mock = new MockCompositor({ width: 640, height: 480 });
  const p = await mock.listen();
  const sock = net.createConnection(p);
  await new Promise((r) => sock.once('connect', r));
  conn = await WaylandConnection.open({
    socket: sock,
    protocols: ['xdg-shell', 'cursor-shape-v1'],
  });
  const compositor = await conn.require('wl_compositor');
  const wmBase = await conn.require('xdg_wm_base');
  const seat = await WaylandSeat.bind(conn);
  const wl = WaylandWindow.createSync({
    conn,
    compositor,
    wmBase,
    title: 'overlay',
    width: 640,
    height: 480,
  });
  await wl.whenConfigured;
  win = routedWindow(wl);
  win.decor.overlay = { height: 40 };
  win._dragRegions = [
    { x: 0, y: 0, width: 640, height: 40, drag: true },
    { x: 10, y: 0, width: 100, height: 40, drag: false },
  ];
  win.dragsAt = WaylandBackendWindow.prototype.dragsAt;
  Object.defineProperty(win, '_overlaid', { get: () => true });
  moves = 0;
  wl.startMove = () => moves++;
  const app = routerApp(seat, [win]);
  new InputRouter(app);
});

after(() => {
  conn?.destroy();
  mock?.close();
});

test(
  'a press on the bar moves the window; one on a control is the tree’s',
  { skip: SKIP },
  async () => {
    const seen = record(win, ['mousedown', 'mouseup']);
    const m = win.insets;
    const press = async (x, y) => {
      mock.pointerEnter(win.wl.surface.id, m.left + x, m.top + y);
      mock.pointerButton(0x110, true);
      mock.pointerButton(0x110, false);
      await new Promise((r) => setTimeout(r, 30));
    };
    await press(300, 20);
    assert.equal(moves, 1);
    assert.equal(seen.length, 0);
    await press(50, 20);
    assert.equal(moves, 1);
    assert.deepEqual(
      seen.map((e) => e.n),
      ['mousedown', 'mouseup'],
    );
  },
);
