// <glarea> on the Cocoa backend (src/cocoa/glarea.js) over the fake bridge:
// the real CocoaApp, window and node tree, and a GL runtime with nothing
// behind it, so what a test pins is the layer calls that went out.
//
// The surface is a sublayer of the window's root layer, placed outside
// either presenter's frame. Core Animation animates every animatable key a
// standalone layer is handed outside a disabled-actions transaction — a
// quarter of a second, from wherever the layer was — so each of those sets
// has to open its own. Without one the surface grew into place at mount
// and trailed every step of a live resize.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';

import { CocoaGLArea } from '../src/cocoa/glarea.js';
import { createRoot } from '../src/index.js';
import { fakeCocoaApp, pointerOver, tick } from './helpers/cocoa-bridge.js';

const h = React.createElement;

const roots = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await root.unmount();
});

/** A GL runtime with nothing behind it: targets are ids, draws are no-ops. */
function fakeGLRuntime() {
  let seq = 1000;
  const noop = () => {};
  return {
    gl: {
      viewport: noop,
      clearColor: noop,
      clear: noop,
      flush: noop,
      bindFramebuffer: noop,
      COLOR_BUFFER_BIT: 0x4000,
      DEPTH_BUFFER_BIT: 0x100,
    },
    glVersion: '4.1',
    frameInterval: 16,
    ctx: {
      createTarget: () => {
        const id = ++seq;
        return { iosurfaceId: id, fbo: id, destroy: noop };
      },
      bindTarget: noop,
    },
  };
}

const findGLArea = (node) =>
  node.isGlArea ? node : (node.children ?? []).map(findGLArea).find(Boolean);

/**
 * A `<glarea>` inset 10px in a 200x120 `<window>` at scale 2, mounted, its
 * surface created and a frame run. `area` and `box` are extra props for the
 * surface and the box around it, `children` the surface's own, `sibling` one
 * more child of the box, after the surface.
 *
 * `period` puts a real display period on both clocks — the runtime's, which
 * the swap gate holds for, and the window's, which paces the frames — where
 * the default leaves the window's off, the way most of these tests want it.
 */
async function mountGLArea({
  area = {},
  box = {},
  children = null,
  sibling = null,
  period = null,
} = {}) {
  const { native, app } = fakeCocoaApp();
  // the runtime chooseGLConfig resolves, settled before anything asks: no
  // x11-dri and no CGL context, so this runs on any OS
  const runtime = fakeGLRuntime();
  if (period != null) {
    runtime.frameInterval = period;
    app._frameInterval = period;
  }
  app._cocoaGL = runtime;
  app._cocoaGLPromise = Promise.resolve(runtime);
  const root = await createRoot({ app });
  roots.push(root);
  root.render(
    h(
      'window',
      { width: 200, height: 120 },
      h(
        'box',
        { style: { flexGrow: 1, padding: 10 }, ...box },
        h('glarea', { key: 'gl', style: { flexGrow: 1 }, ...area }, children),
        sibling,
      ),
    ),
  );
  await tick();
  const wnd = [...app._windows.values()][0];
  wnd._refreshFrameInterval();
  const node = findGLArea(wnd._reactX11Node);
  for (let i = 0; i < 10 && !node.window; i++) await tick();
  assert.ok(node.window, 'the surface was created');
  const frame = (now) => {
    app._tickFrames(now);
    app._presentAll();
  };
  frame();
  return { native, app, root, wnd, node, frame, runtime };
}

/**
 * The window's layers with each surface's clip container opened up: the
 * surface and its panes sit in the container's holder (`CocoaGLArea`).
 */
const withinSurfaces = (wnd) =>
  wnd._layer.sublayers.flatMap((l) =>
    l.props.zPosition === 1e7 && l.sublayers[0]
      ? [l, ...l.sublayers[0].sublayers]
      : [l],
  );

/** A box at a corner of the surface, 20x10 points, half transparent. */
const legend = (props = {}) =>
  h('box', {
    style: {
      position: 'absolute',
      left: 5,
      top: 5,
      width: 20,
      height: 10,
      backgroundColor: 'rgba(255, 0, 0, 0.5)',
    },
    ...props,
  });

/**
 * Every `setLayerProps` on `layer`, in order, each with whether a
 * disabled-actions transaction was open around it.
 */
function layerSets(native, layer) {
  const open = [];
  const sets = [];
  for (const { name, args } of native.calls) {
    if (name === 'txBegin') open.push(args[0]?.disableActions === true);
    else if (name === 'txCommit') open.pop();
    else if (name === 'setLayerProps' && args[0] === layer) {
      sets.push({ props: args[1], still: open.includes(true) });
    }
  }
  return sets;
}

/**
 * Every `addSublayer` and `removeFromSuperlayer` of `layer`, in order, each
 * with whether a disabled-actions transaction was open around it. A bare
 * one takes Core Animation's order-in or order-out fade (#638).
 */
function layerMoves(native, layer) {
  const open = [];
  const moves = [];
  for (const { name, args } of native.calls) {
    if (name === 'txBegin') open.push(args[0]?.disableActions === true);
    else if (name === 'txCommit') open.pop();
    else if (
      (name === 'addSublayer' && args[1] === layer) ||
      (name === 'removeFromSuperlayer' && args[0] === layer)
    ) {
      moves.push({ name, still: open.includes(true) });
    }
  }
  return moves;
}

test('the surface is placed at mount without an implicit animation', async () => {
  const { native, node } = await mountGLArea();
  const layer = node.window.layer;
  const sets = layerSets(native, layer);
  assert.ok(sets.length > 0);
  assert.deepEqual(
    sets.filter((s) => !s.still).map((s) => s.props),
    [],
    'every set went out with actions off',
  );
  // in points: the 10px inset of the 200x120 window, flipped for GL's rows
  assert.deepEqual(layer.props.frame, [10, 10, 180, 100]);
  assert.deepEqual(layer.props.transform, { scaleY: -1 });
  assert.equal(layer.props.hidden, false);
});

test('a window resize moves the surface without an implicit animation', async () => {
  const { native, wnd, node, frame } = await mountGLArea();
  const layer = node.window.layer;
  const mounted = layerSets(native, layer).length;
  // device px, the unit CocoaWindow.resize takes: 300x180 points
  wnd.resize(600, 360);
  frame();
  const sets = layerSets(native, layer).slice(mounted);
  assert.ok(sets.length > 0, 'the resize reached the layer');
  assert.deepEqual(
    sets.filter((s) => !s.still).map((s) => s.props),
    [],
    'every set went out with actions off',
  );
  assert.deepEqual(layer.props.frame, [10, 10, 280, 160]);
});

test('the pointer over the surface is dispatched at the <glarea>, and bubbles', async () => {
  // The layer takes no input — pointer events are the NSWindow's — and the
  // window's hit test asks its surfaces before its tree, so a press over the
  // surface lands on the <glarea>: the node X11's event propagation arrives
  // at too. It used to land on the box *behind* the surface, which is all a
  // tree walk can find, and the surface's own handlers never ran.
  const seen = [];
  const log = (who) => (ev) => seen.push([who, ev.type, ev.target]);
  const { native, node } = await mountGLArea({
    area: { onMouseDown: log('area'), onClick: log('area') },
    box: { onMouseDown: log('box') },
  });
  const app = node.app;
  assert.equal(node.forwardsPointer, true);
  pointerOver(app, node, { press: true });
  // targets by identity: a failed deepEqual over nodes util.inspects the
  // whole tree, and hangs the file instead of failing it
  assert.deepEqual(
    seen.map(([who, type, target]) => [who, type, target === node]),
    [
      ['area', 'mouseDown', true],
      ['box', 'mouseDown', true],
      ['area', 'click', true],
    ],
  );
  void native;
});

test('the children are drawn on a transparent layer above the surface', async () => {
  // A pane a child, because Core Animation composites them: a translucent
  // child blends with the GL frame, which X11 cannot do — and the pane is
  // only as big as the child, since its bitmap is copied to the layer at
  // every present.
  const { native, wnd, node, frame } = await mountGLArea({
    children: legend(),
  });
  frame();
  const gl = node.window.layer;
  const overlay = withinSurfaces(wnd).find((l) => l.props.zPosition > 1e7);
  assert.ok(overlay, 'a layer over the GL layer');
  assert.ok(overlay !== gl, 'not the GL layer itself');
  assert.equal(gl.props.zPosition, 1e7);
  // exactly over the legend, in points — the surface is inset ten in the
  // window, and the legend five in the surface — and on show once painted
  assert.deepEqual(overlay.props.frame, [15, 15, 20, 10]);
  assert.equal(overlay.props.hidden, false);
  assert.ok(overlay.contents, 'the painted bitmap was pushed to it');
  // the bitmap is the legend's size in device pixels — at scale 2
  const [pane] = node._overlay.panes;
  assert.deepEqual(
    [pane.wnd._surfaceSize.width, pane.wnd._surfaceSize.height],
    [40, 20],
  );
  // transparent: each pass is cleared, never filled with a ground colour
  const surface = pane.wnd._surface;
  const onPane = native.calls.filter((c) => c.args[0] === surface);
  assert.ok(
    onPane.some((c) => c.name === 'ctxClearRect'),
    'cleared',
  );
  // every set on the layer went out with implicit animations off
  const loose = layerSets(native, overlay).filter((s) => !s.still);
  assert.deepEqual(loose, []);
});

test('the pointer over a child of the surface is the child’s', async () => {
  const seen = [];
  const { app, node } = await mountGLArea({
    area: { onMouseDown: (ev) => seen.push(['area', ev.target]) },
    children: legend({ onMouseDown: (ev) => seen.push(['legend', ev.target]) }),
  });
  const [child] = node.children;
  pointerOver(app, child, { press: true });
  assert.deepEqual(
    seen.map(([who, target]) => [who, target === child]),
    [
      ['legend', true],
      ['area', true],
    ],
  );
});

test('a child of the surface is never promoted onto a layer of its own', async () => {
  // A promoted node's layer sits on the root layer at its paint order's
  // zPosition — under the GL layer at 1e7 — so a child of the surface lifted
  // there like any animated box would vanish behind the surface it is drawn
  // over. The control, a sibling of the surface with the same transition, is
  // promoted: the surface presenter promotes by default.
  const fade = (backgroundColor, left) => ({
    position: 'absolute',
    left,
    top: 5,
    width: 20,
    height: 10,
    backgroundColor,
    transition: { backgroundColor: 120 },
  });
  const tree = (color) =>
    h(
      'window',
      { width: 200, height: 120 },
      h(
        'box',
        { style: { flexGrow: 1, padding: 10 } },
        h(
          'glarea',
          { key: 'gl', style: { flexGrow: 1 } },
          h('box', { style: fade(color, 5) }),
        ),
        h('box', { key: 'control', style: fade(color, 150) }),
      ),
    );
  const { root, wnd, node, frame } = await mountGLArea({
    children: h('box', { style: fade('#ff0000', 5) }),
    sibling: h('box', { key: 'control', style: fade('#ff0000', 150) }),
  });
  const [child] = node.children;
  const control = node.parent.children[1];
  root.render(tree('#0000ff'));
  await tick();
  assert.ok(wnd._promotion, 'this window promotes');
  // Decided at the swap, not by the frame: the control's animation is taken
  // off the frame clock and offered to a layer, the child's never is. A
  // frame declines a node the paint walk never reaches anyway, so
  // `_promoted` alone could not tell this rule from its absence.
  assert.ok(child._anim?.get('backgroundColor'), 'the child’s is running');
  assert.ok(
    control._anim?.get('backgroundColor')?.offloaded,
    'the control’s is offered to a layer',
  );
  assert.ok(
    !child._anim.get('backgroundColor').offloaded,
    'the child’s stays on the frame clock',
  );
  frame();
  assert.equal(control._promoted, true, 'the control was promoted');
  assert.equal(child._promoted, false, 'the child of the surface was not');
});

test('the layer goes with the last child', async () => {
  const { native, root, wnd, node, frame } = await mountGLArea({
    children: legend(),
  });
  frame();
  const overlay = withinSurfaces(wnd).find((l) => l.props.zPosition > 1e7);
  assert.ok(overlay);
  root.render(
    h(
      'window',
      { width: 200, height: 120 },
      h(
        'box',
        { style: { flexGrow: 1, padding: 10 } },
        h('glarea', { style: { flexGrow: 1 } }),
      ),
    ),
  );
  await tick();
  frame();
  assert.equal(overlay.parent, null, 'off the root layer');
  assert.ok(node._overlay === null, 'no overlay left');
  // and it goes at once: a bare removal fades what the children last
  // painted out over a quarter of a second, over a surface still drawing
  assert.deepEqual(layerMoves(native, overlay), [
    { name: 'addSublayer', still: true },
    { name: 'removeFromSuperlayer', still: true },
  ]);
});

test('a GL frame goes out after the overlay painted in the same tick (#641)', async () => {
  // The GL frame is asked for first, then a change that costs the children
  // layout. Both land in one tick of the window's clock; the GL frame used
  // to run first and reach the screen under the previous frame's overlay
  // for as long as the flush took to lay out and paint the new one.
  const tree = (width) =>
    h(
      'window',
      { width: 200, height: 120 },
      h(
        'box',
        { style: { flexGrow: 1, padding: 10 } },
        h(
          'glarea',
          { key: 'gl', style: { flexGrow: 1 } },
          legend({
            style: {
              position: 'absolute',
              left: 5,
              top: 5,
              width,
              height: 10,
              backgroundColor: 'rgba(255, 0, 0, 0.5)',
            },
          }),
        ),
      ),
    );
  const { native, root, wnd, node, frame } = await mountGLArea({
    children: legend(),
  });
  root.render(tree(20));
  await tick();
  frame();
  const gl = node.window.layer;
  const overlay = withinSurfaces(wnd).find((l) => l.props.zPosition > 1e7);
  assert.ok(overlay);
  node.requestFrame();
  root.render(tree(40));
  await tick();
  const from = native.calls.length;
  // past the swap gate the mount's frame closed
  frame(performance.now() + 1000);
  const order = native.calls
    .slice(from)
    .filter(
      ({ name, args }) =>
        (name === 'surfaceToLayer' && args[1] === overlay) ||
        (name === 'setLayerContentsIOSurface' && args[0] === gl),
    )
    .map(({ name }) => (name === 'surfaceToLayer' ? 'overlay' : 'gl'));
  assert.deepEqual(order, ['overlay', 'gl']);
});

/**
 * The outermost transaction each call in `calls` was made inside — a
 * number that is the same for calls one commit put on glass together, and
 * null for a call made outside any.
 */
function commitsOf(calls) {
  let depth = 0;
  let id = 0;
  return calls.map(({ name }) => {
    if (name === 'txBegin' && depth++ === 0) id += 1;
    else if (name === 'txCommit') depth -= 1;
    return depth > 0 ? id : null;
  });
}

test('a GL frame and the overlay painted before it go out in one commit', async () => {
  // Ordered in the tick (#641), the two were still two commits: the overlay
  // is flipped in a transaction of its own inside the window's flush, the
  // GL frame in one of its own after its draw, and the draw came between
  // them. A frame that rebuilt its scene — 10ms and more — let the overlay
  // reach the screen a refresh or two before the frame it was painted for:
  // a graph's cards gone from the overlay for a zoom, and the GL frame that
  // draws them in their place still to come, showed its edges bare.
  const tree = (width) =>
    h(
      'window',
      { width: 200, height: 120 },
      h(
        'box',
        { style: { flexGrow: 1, padding: 10 } },
        h(
          'glarea',
          { key: 'gl', style: { flexGrow: 1 } },
          legend({
            style: {
              position: 'absolute',
              left: 5,
              top: 5,
              width,
              height: 10,
              backgroundColor: 'rgba(255, 0, 0, 0.5)',
            },
          }),
        ),
      ),
    );
  const { native, root, wnd, node, frame } = await mountGLArea({
    children: legend(),
  });
  root.render(tree(20));
  await tick();
  frame();
  const gl = node.window.layer;
  const overlay = withinSurfaces(wnd).find((l) => l.props.zPosition > 1e7);
  node.requestFrame();
  root.render(tree(40));
  await tick();
  const from = native.calls.length;
  frame(performance.now() + 1000);
  const calls = native.calls.slice(from);
  const commits = commitsOf(calls);
  const at = (match) => {
    const i = calls.findIndex(match);
    assert.ok(i !== -1, 'it went out');
    return commits[i];
  };
  const overlayCommit = at(
    ({ name, args }) => name === 'surfaceToLayer' && args[1] === overlay,
  );
  const glCommit = at(
    ({ name, args }) => name === 'setLayerContentsIOSurface' && args[0] === gl,
  );
  assert.notEqual(glCommit, null, 'the GL frame is flipped inside one');
  assert.equal(overlayCommit, glCommit, 'the same one as the overlay');
});

/**
 * A surface over a 200x120 window with one child a press widens, mounted
 * and drawn. `askFrame` makes the press ask the surface for a frame as
 * well, the way a scene answers a zoom; without it the press changes the
 * child alone, and the surface's own props hold still. `presents()` is
 * what reached the overlay's layer and the surface's since the last call,
 * in order.
 */
async function mountPressable({ askFrame }) {
  let area = null;
  const ref = (node) => {
    area = node;
  };
  function Legend() {
    const [width, setWidth] = React.useState(20);
    return legend({
      style: { position: 'absolute', left: 5, top: 5, width, height: 40 },
      onMouseDown: () => {
        if (askFrame) area.requestFrame();
        setWidth((w) => w + 20);
      },
      // a zoom's notch: a frame of the surface, and a child claimed in the
      // same dispatch — what a scene that commits its children inside the
      // gesture does
      onWheel: (ev) => {
        area.requestFrame();
        ev.target.invalidate(false, ev.target, 'props');
      },
    });
  }
  const { native, app } = fakeCocoaApp();
  const runtime = fakeGLRuntime();
  app._cocoaGL = runtime;
  app._cocoaGLPromise = Promise.resolve(runtime);
  const root = await createRoot({ app });
  roots.push(root);
  // the surface's element is made once: a render of it would ask for a
  // frame by itself (`GlAreaNode.applyProps`)
  const surface = h(
    'glarea',
    { key: 'gl', ref, style: { flexGrow: 1 } },
    h(Legend),
  );
  root.render(
    h(
      'window',
      { width: 200, height: 120 },
      h('box', { style: { flexGrow: 1, padding: 10 } }, surface),
    ),
  );
  await tick();
  const wnd = [...app._windows.values()][0];
  wnd._refreshFrameInterval();
  const node = findGLArea(wnd._reactX11Node);
  for (let i = 0; i < 10 && !node.window; i++) await tick();
  assert.ok(node.window, 'the surface was created');
  const frame = (now) => {
    app._tickFrames(now);
    app._presentAll();
  };
  frame();
  // the mount's frame closed the swap gate; a press comes well after it
  await new Promise((resolve) => setTimeout(resolve, 25));
  frame();
  const gl = node.window.layer;
  const overlay = withinSurfaces(wnd).find((l) => l.props.zPosition > 1e7);
  assert.ok(overlay, 'the child is on an overlay');
  let from = native.calls.length;
  const presents = () => {
    const out = native.calls
      .slice(from)
      .filter(
        ({ name, args }) =>
          (name === 'surfaceToLayer' && args[1] === overlay) ||
          (name === 'setLayerContentsIOSurface' && args[0] === gl),
      )
      .map(({ name }) => (name === 'surfaceToLayer' ? 'overlay' : 'gl'));
    from = native.calls.length;
    return out;
  };
  return { app, frame, presents, child: node.children[0] };
}

test('a press painted at once takes the GL frame it asked for along, after the overlay (#641)', async () => {
  // A press, a key and a wheel notch are painted inside their own dispatch
  // (src/frames.js, `CocoaApp._afterInput`): the window's frame, the
  // overlay a surface's children are painted on with it, and the present.
  // The GL frame the same input asked for waited on the clock, a refresh or
  // more — and for that long the children were drawn over the frame
  // before. A graph whose cards were a surface's children hid them for a
  // zoom that way, and showed its edges bare until the GL frame came.
  const { app, frame, presents, child } = await mountPressable({
    askFrame: true,
  });
  pointerOver(app, child, { press: true });
  const early = presents();
  assert.ok(
    early.length === 0 || early[early.length - 1] === 'gl',
    `an overlay on glass has its GL frame after it: ${JSON.stringify(early)}`,
  );
  frame(performance.now() + 1000);
  assert.deepEqual(
    early.concat(presents()),
    ['overlay', 'gl'],
    'both go out, the GL frame after the overlay',
  );
});

test('a press that asks nothing of the surface is still painted at once', async () => {
  const { app, presents, child } = await mountPressable({ askFrame: false });
  pointerOver(app, child, { press: true });
  assert.deepEqual(presents(), ['overlay'], 'inside the press, on its own');
});

test('a wheel notch painted at once takes the GL frame it asked for along, after the overlay (#641)', async () => {
  // The wheel's own early frame (`CocoaApp._routeWheel`), the one a zoom's
  // first notch gets: the case that showed a graph's edges bare.
  const { app, frame, presents, child } = await mountPressable({
    askFrame: true,
  });
  const wnd = child.root.window;
  const s = wnd.scale;
  const x = (child.abs.x + child.abs.width / 2) / s;
  const y = (child.abs.y + child.abs.height / 2) / s;
  app._route({
    type: 'wheel',
    windowNumber: wnd.windowNumber,
    x,
    y,
    gx: wnd.x / s + x,
    gy: wnd.y / s + y,
    dx: 0,
    dy: 1,
    precise: false,
    time: performance.now(),
  });
  const early = presents();
  assert.ok(
    early.length === 0 || early[early.length - 1] === 'gl',
    `an overlay on glass has its GL frame after it: ${JSON.stringify(early)}`,
  );
  frame(performance.now() + 1000);
  assert.deepEqual(
    early.concat(presents()),
    ['overlay', 'gl'],
    'both go out, the GL frame after the overlay',
  );
});

test('the surface comes and goes without an implicit animation', async () => {
  const { native, root, node } = await mountGLArea();
  const layer = node.window.clipLayer;
  root.render(h('window', { width: 200, height: 120 }, h('box')));
  await tick();
  assert.equal(layer.parent, null, 'off the root layer');
  assert.deepEqual(layerMoves(native, layer), [
    { name: 'addSublayer', still: true },
    { name: 'removeFromSuperlayer', still: true },
  ]);
});

test('a still surface is not drawn again when the display hands its buffer back', async () => {
  // The surface reopens its gate one display period after every swap and
  // says so through onFrameAvailable. That is a frame that *can* be drawn,
  // not one that is wanted: asking for one each time turned frameLoop
  // 'demand' into a loop at display rate — a still map drew 75 frames a
  // second on macOS, forever.
  let drawn = 0;
  const { node, frame } = await mountGLArea({
    area: {
      onDraw: () => {
        drawn += 1;
      },
    },
  });
  // several gate periods (16ms here), each followed by a frame tick
  const periods = async (n = 4) => {
    for (let i = 0; i < n; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      frame();
    }
  };
  await periods();
  const still = drawn;
  assert.ok(still > 0, 'the first frame was drawn');
  await periods();
  assert.equal(drawn, still, 'and nothing after it');

  // A frame asked for while the gate is closed is refused — and is the one
  // onFrameAvailable is for: it is drawn when the gate opens.
  node.requestFrame();
  frame();
  assert.equal(drawn, still + 1, 'drawn at once, which closes the gate');
  node.requestFrame();
  frame();
  assert.equal(drawn, still + 1, 'refused while it is closed');
  await periods();
  assert.equal(drawn, still + 2, 'drawn once it opens, and then left alone');
});

test("onDraw's info carries the display scale, as DrawInfo declares", async () => {
  // width/height are device pixels; an onDraw that places anything in
  // logical pixels divides by `scale`. Without it that came out NaN and
  // the scene drew nothing, silently.
  const infos = [];
  await mountGLArea({ area: { onDraw: (gl, info) => infos.push(info) } });
  assert.ok(infos.length > 0, 'a frame was drawn');
  const { width, height, scale } = infos[0];
  assert.deepEqual(
    { width, height, scale },
    { width: 360, height: 200, scale: 2 },
  );
});

// A 120Hz panel: the period the runtime holds its gate for and the period
// the window's clock paces frames at are one and the same display's.
const HZ120 = 1000 / 120;

test('the swap gate opens on the window clock’s grid, not a period after the swap', async () => {
  // The two gates used to be in series. The surface reopened one display
  // period after the *swap* — i.e. after the frame's draw cost had already
  // been spent — so it opened at `slot + cost + period`, past the clock's
  // next slot at `slot + period`, and the clock rounded it up to the one
  // after. Two periods for a frame that cost three milliseconds: a 120Hz
  // panel pinned at 60fps (issue #631).
  const { node, wnd, frame } = await mountGLArea({
    period: HZ120,
    area: {
      onDraw: () => {
        // a frame with a real cost, to pin that the gate no longer counts it
        const until = performance.now() + 3;
        while (performance.now() < until);
      },
    },
  });
  frame();
  const slot = wnd.nextFrameAt();
  assert.ok(
    node.gl.canRender(slot),
    'open by the moment the clock hands out the next frame',
  );
  assert.equal(
    node.gl.canRender(slot - 0.001),
    false,
    'and not a moment before it — still one frame per period',
  );
});

test("a frameLoop 'always' scene draws every display period, not every other one", async () => {
  // The gap the issue measures: median one period, not two. The clock is
  // driven by hand at the display's rate (`_tickFrames(now)`), which is
  // every moment it would offer a frame on a 120Hz panel.
  let drawn = 0;
  const { wnd, frame } = await mountGLArea({
    period: HZ120,
    area: {
      frameLoop: 'always',
      onDraw: () => {
        drawn += 1;
      },
    },
  });
  const at = [];
  const start = wnd._rafLast;
  for (let i = 1; i <= 60; i++) {
    const now = start + i * HZ120;
    const before = drawn;
    frame(now);
    if (drawn > before) at.push(now);
  }
  assert.equal(at.length, 60, 'a frame at every refresh the clock offered');
  const gaps = at.slice(1).map((t, i) => t - at[i]);
  gaps.sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  assert.ok(
    Math.abs(median - HZ120) < 0.01,
    `median gap ${median.toFixed(2)}ms is one period, not two`,
  );
});

test('a frame never draws into a buffer the render server may still be reading', async () => {
  // Two buffers alternating at the display's rate drew each frame into the
  // one the last flip had just taken off glass, which the render server
  // reads until it latches the flip, a period or two later: IOSurfaceIsInUse
  // said so at nine frames in ten on a 120Hz panel, and now and then it
  // composited that buffer half drawn — the scene's clear colour over the
  // whole surface for a frame, as a map settled after a zoom.
  let drawn = 0;
  const { native, wnd, node, frame, runtime } = await mountGLArea({
    period: HZ120,
    area: {
      frameLoop: 'always',
      onDraw: () => {
        drawn += 1;
      },
    },
  });
  const bound = [];
  const bindTarget = runtime.ctx.bindTarget;
  runtime.ctx.bindTarget = (target) => {
    bound.push(target.iosurfaceId);
    bindTarget(target);
  };
  const before = drawn;
  const start = wnd._rafLast;
  for (let i = 1; i <= 60; i++) frame(start + i * HZ120);
  assert.equal(drawn - before, 60, 'a frame at every refresh, still');

  const layer = node.window.layer;
  const flips = native
    .of('setLayerContentsIOSurface')
    .filter(([l]) => l === layer)
    .map(([, id]) => id);
  // the loop's frames are the last flips
  const first = flips.length - bound.length;
  for (let k = 0; k < bound.length; k++) {
    const f = first + k;
    assert.equal(flips[f], bound[k], 'a frame presents what it drew');
    assert.notEqual(bound[k], flips[f - 1], 'not the buffer on glass');
    assert.notEqual(
      bound[k],
      flips[f - 2],
      'nor the one the last flip took off glass, a period ago',
    );
  }
  assert.ok(new Set(bound).size <= 4, 'in a chain of four at most');
});

/**
 * The surface's clock and its timers', held by the test and moved by its
 * `tick`. The surface counts a hold from the frame's time plus what has
 * passed since, so on the wall clock a test a millisecond off a hold or a
 * timeout fails on a runner that stalls for longer than that.
 */
function holdClock(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  t.mock.method(performance, 'now', () => Date.now());
}

/**
 * A surface drawn by hand on the frame clock, with no window: `draw(t)` is
 * a frame due at `t`, answered as GlAreaNode answers one — refused, or a
 * target bound and presented. `bound` and `shown` are the IOSurfaces each
 * frame went to, `alive()` how many targets the chain holds. `threaded`
 * puts the surface on a worker's flips, which the UI thread applies later.
 */
function handDrawnSurface({ threaded = false } = {}) {
  const { native, app } = fakeCocoaApp();
  const runtime = fakeGLRuntime();
  runtime.frameInterval = HZ120;
  app._cocoaGL = runtime;
  app._threaded = threaded;
  let alive = 0;
  const createTarget = runtime.ctx.createTarget;
  runtime.ctx.createTarget = (w, h) => {
    const target = createTarget(w, h);
    alive += 1;
    return { ...target, destroy: () => (alive -= 1) };
  };
  const bound = [];
  runtime.ctx.bindTarget = (target) => bound.push(target.iosurfaceId);
  let now = 0;
  const area = new CocoaGLArea(app, {
    parent: {
      _layer: native.createLayer(),
      scale: 2,
      nextFrameAt: (interval) => now + interval,
    },
    width: 200,
    height: 100,
  });
  const gl = area.getContext('opengl', {});
  const shown = [];
  const draw = (t) => {
    now = t;
    if (!gl.canRender(t)) return false;
    gl.makeCurrent();
    gl.SwapBuffers();
    shown.push(area.layer.ioSurface);
    return true;
  };
  roots.push({ unmount: async () => area.destroy() });
  return { app, gl, draw, bound, shown, alive: () => alive };
}

test('on a worker, a buffer is drawn into again only once its flip has let go of it', (t) => {
  // There a flip is a command the UI thread applies when it gets to it, and
  // the buffer it replaces is on glass until `surface-released` names it.
  holdClock(t);
  const s = handDrawnSurface({ threaded: true });
  // a frame every 9ms: past the 120Hz gate, inside a release's timeout
  for (let i = 0; i < 4; i++) {
    if (i > 0) t.mock.timers.tick(9);
    assert.ok(s.draw(Date.now()), `frame ${i} drawn`);
  }
  assert.equal(new Set(s.bound).size, 4, 'a buffer of its own for each');
  t.mock.timers.tick(9);
  assert.equal(
    s.draw(Date.now()),
    false,
    'every buffer off glass held, and no room for a fifth: refused',
  );

  let asked = 0;
  s.gl.onFrameAvailable = () => {
    asked += 1;
  };
  const [oldest] = s.shown;
  s.app._route({ type: 'surface-released', id: oldest });
  assert.equal(
    s.draw(Date.now()),
    false,
    'released this moment: the render server has its period and a half yet',
  );
  // a period and a half is 12.5ms, which the timer rounds up to 13
  t.mock.timers.tick(12);
  assert.equal(asked, 0, 'not before that is over');
  t.mock.timers.tick(1);
  assert.equal(asked, 1, 'and the frame is asked for again once it is');
  assert.ok(s.draw(Date.now()), 'drawn then');
  assert.equal(s.bound.at(-1), oldest, 'into the buffer that was let go of');
});

test('on a worker, a release that never comes stops holding the frames after a moment', (t) => {
  holdClock(t);
  const P = HZ120;
  const s = handDrawnSurface({ threaded: true });
  for (let i = 0; i < 4; i++) s.draw(i * P);
  assert.equal(s.draw(4 * P), false, 'held');
  // the first buffer went off glass with the second frame's flip
  assert.ok(s.draw(P + 101), 'drawn a tenth of a second on regardless');
  assert.equal(s.bound.at(-1), s.shown[0], 'into the one held longest');
});

test('a chain grown past two buffers goes back to two once the surface is still', (t) => {
  // The trim is a second without a frame, counted from the last one. Slept
  // through on the wall clock instead, this passed only where the frames
  // took less time than the timer was late, since the timer armed at the
  // first of them waited a whole second more — and failed on a slower
  // runner.
  holdClock(t);
  const s = handDrawnSurface();
  // a frame every 9ms: past the 120Hz gate, inside the hold
  for (let i = 0; i < 8; i++) {
    if (i > 0) t.mock.timers.tick(9);
    assert.ok(s.draw(Date.now()), `frame ${i} drawn`);
  }
  assert.equal(s.alive(), 3, 'three at the display rate in pump mode');
  t.mock.timers.tick(999);
  assert.equal(s.alive(), 3, 'a millisecond short of a second since the last');
  t.mock.timers.tick(1);
  assert.equal(s.alive(), 2, 'the one on glass, and one to draw the next in');
  assert.ok(s.draw(Date.now()), 'and the next frame needs no other');
  assert.equal(s.alive(), 2);
});

/**
 * `<Flow>`'s node bodies over its GL graph, small: one box bigger than the
 * surface holding a few tiles, placed by `left`/`top` alone, so a pan moves
 * it and changes nothing else (issue #644).
 */
const bodies = (left, top) =>
  h(
    'box',
    {
      key: 'bodies',
      style: { position: 'absolute', left, top, width: 400, height: 300 },
    },
    [0, 1, 2, 3].map((i) =>
      h('box', {
        key: i,
        style: {
          position: 'absolute',
          left: 20 + i * 45,
          top: 30 + i * 15,
          width: 40,
          height: 25,
          backgroundColor: ['#e03131', '#2f9e44', '#1971c2', '#f08c00'][i],
        },
      }),
    ),
  );

/** Rects as a set: the order a damage list keeps them in is its own. */
const rectSet = (rects) =>
  rects.map((r) => `${r.x},${r.y} ${r.width}x${r.height}`).sort();

/** The passes the surface's pane paints from now on, in window pixels. */
function panePasses(node) {
  const overlay = node._overlay;
  const passes = [];
  const paintPane = overlay._paintPane.bind(overlay);
  overlay._paintPane = (pane, list) => {
    passes.push(...list.map((r) => ({ ...r })));
    return paintPane(pane, list);
  };
  return passes;
}

const panned = (left, top) =>
  h(
    'window',
    { width: 200, height: 120 },
    h(
      'box',
      { style: { flexGrow: 1, padding: 10 } },
      h('glarea', { key: 'gl', style: { flexGrow: 1 } }, bodies(left, top)),
    ),
  );

test('a child of the surface that only moved is moved on the pane’s bitmap, then presented', async () => {
  const { native, root, wnd, node, frame } = await mountGLArea({
    children: bodies(-50, -40),
  });
  frame();
  const [pane] = node._overlay.panes;
  const surface = pane.wnd._surface;
  const overlay = withinSurfaces(wnd).find((l) => l.props.zPosition > 1e7);
  native.calls.length = 0;
  const passes = panePasses(node);
  // five points right and three down: ten and six device pixels
  root.render(panned(-45, -37));
  await tick();
  frame();
  // In the pane's own corner: the surface is inset ten points in the
  // window, and the pane is exactly over it. The child covers the surface,
  // so the band is all of it, and what survives is the copy.
  assert.deepEqual(native.of('scrollSurface'), [
    [surface, 0, 0, 360, 200, 10, 6],
  ]);
  // what the copy cannot supply: the strips down the left edge and along
  // the top, in window coordinates, and nothing else
  assert.deepEqual(rectSet(passes), ['20,20 360x6', '20,26 10x194']);
  // …and the window paints nothing: a surface's children are not its
  assert.deepEqual(wnd._reactX11Node._lastDamageRects, []);
  // …and the moved bitmap goes out, after the strips are painted into it
  const order = native.calls
    .filter(
      (c) =>
        (c.name === 'scrollSurface' && c.args[0] === surface) ||
        (c.name === 'ctxClearRect' && c.args[0] === surface) ||
        (c.name === 'surfaceToLayer' && c.args[1] === overlay),
    )
    .map((c) => c.name);
  assert.equal(order[0], 'scrollSurface');
  assert.equal(order.at(-1), 'surfaceToLayer');
  assert.ok(order.includes('ctxClearRect'), 'the strips were painted');
});

test('a pane whose bitmap cannot move repaints the move', async () => {
  const { native, root, node, frame } = await mountGLArea({
    children: bodies(-50, -40),
  });
  frame();
  native.scrollSurface = () => false;
  const passes = panePasses(node);
  root.render(panned(-45, -37));
  await tick();
  frame();
  // where the child was and where it is: all of the surface it covers
  assert.deepEqual(rectSet(passes), ['20,20 360x200']);
  const [pane] = node._overlay.panes;
  assert.equal(pane.blitted, false);
});

/** One tile, 40x30 points: small next to the surface it is the child of. */
const tile = (left, top) =>
  h('box', {
    key: 'tile',
    style: {
      position: 'absolute',
      left,
      top,
      width: 40,
      height: 30,
      backgroundColor: '#e03131',
    },
  });

/** …as the whole tree `mountGLArea` builds, for a re-render. */
const tiled = (left, top) =>
  h(
    'window',
    { width: 200, height: 120 },
    h(
      'box',
      { style: { flexGrow: 1, padding: 10 } },
      h('glarea', { key: 'gl', style: { flexGrow: 1 } }, tile(left, top)),
    ),
  );

test('a small child moving on the surface moves its layer, and nothing is painted', async () => {
  const { native, root, wnd, node, frame } = await mountGLArea({
    children: tile(40, 30),
  });
  frame();
  const passes = panePasses(node);
  const [pane] = node._overlay.panes;
  const layer = pane.wnd.layer;
  // the tile's pane is the tile's: (100, 80) in the window, 80x60 at scale 2
  assert.deepEqual(pane.rect, { x: 100, y: 80, width: 80, height: 60 });
  native.calls.length = 0;
  // seven points right: fourteen device pixels
  root.render(tiled(47, 30));
  await tick();
  frame();
  // the layer went with the tile, holding what it showed: no copy, no pass,
  // no bitmap pushed — and nothing of the window's either
  assert.deepEqual(pane.rect, { x: 114, y: 80, width: 80, height: 60 });
  assert.deepEqual(layer.props.frame, [57, 40, 40, 30]);
  assert.equal(native.of('scrollSurface').length, 0);
  assert.deepEqual(rectSet(passes), []);
  assert.equal(
    native.calls.filter((c) => c.name === 'surfaceToLayer').length,
    0,
  );
  assert.deepEqual(wnd._reactX11Node._lastDamageRects, []);
});

test('a child moving into view past a clipped corner: its pane grows with it, painted whole', async () => {
  // Half off the surface's top-left corner, moving right and down: the
  // pane is what the surface shows of the tile, which is more of it now —
  // a bitmap of another size, painted whole.
  const { native, root, node, frame } = await mountGLArea({
    children: tile(-20, -15),
  });
  frame();
  const passes = panePasses(node);
  root.render(tiled(-15, -11));
  await tick();
  frame();
  assert.equal(native.of('scrollSurface').length, 0);
  assert.deepEqual(rectSet(passes), ['20,20 50x38']);
});

test('each child of the surface has a layer of its own, stacked in their order', async () => {
  const twoTiles = (first, second) =>
    h(
      'window',
      { width: 200, height: 120 },
      h(
        'box',
        { style: { flexGrow: 1, padding: 10 } },
        h(
          'glarea',
          { key: 'gl', style: { flexGrow: 1 } },
          [first, second].map((left) =>
            h('box', {
              key: `at${left}`,
              style: {
                position: 'absolute',
                left,
                top: 10,
                width: 30,
                height: 20,
                backgroundColor: '#e03131',
              },
            }),
          ),
        ),
      ),
    );
  const { root, wnd, node, frame } = await mountGLArea({
    children: tile(0, 0),
  });
  root.render(twoTiles(10, 100));
  await tick();
  frame();
  const layers = () =>
    withinSurfaces(wnd)
      .filter((l) => l.props.zPosition > 1e7)
      .sort((a, b) => a.props.zPosition - b.props.zPosition)
      .map((l) => l.props.frame);
  // each as big as its tile, the second over the first
  assert.deepEqual(layers(), [
    [20, 20, 30, 20],
    [110, 20, 30, 20],
  ]);
  assert.equal(node._overlay.panes.length, 2);
  // the children reordered: the layers are too
  root.render(twoTiles(100, 10));
  await tick();
  frame();
  assert.deepEqual(layers(), [
    [110, 20, 30, 20],
    [20, 20, 30, 20],
  ]);
});

test('the layer follows its subtree off the screen and back', async () => {
  // The Cocoa surface is composited by the WindowServer rather than painted
  // by the window, so a hidden subtree reaches it through nothing else: this
  // is the whole of what keeps it off the screen.
  const { native, app } = fakeCocoaApp();
  const runtime = fakeGLRuntime();
  app._cocoaGL = runtime;
  app._cocoaGLPromise = Promise.resolve(runtime);
  const root = await createRoot({ app });
  roots.push(root);
  const areaRef = React.createRef();
  const scene = (hidden) =>
    h(
      'window',
      { width: 200, height: 120 },
      h(
        'box',
        {
          style: {
            flexGrow: 1,
            padding: 10,
            display: hidden ? 'none' : 'flex',
          },
        },
        h(
          'box',
          { style: { flexGrow: 1 } },
          h('glarea', { key: 'gl', ref: areaRef, style: { flexGrow: 1 } }),
        ),
      ),
    );

  root.render(scene(false));
  await tick();
  const node = areaRef.current;
  for (let i = 0; i < 10 && !node.window; i++) await tick();
  assert.ok(node.window, 'the surface was created');
  const { layer } = node.window;
  assert.equal(layer.props.hidden, false, 'shown to begin with');

  root.render(scene(true));
  await tick();
  assert.equal(layer.props.hidden, true, 'hidden with the subtree above it');

  // every setState writes the layer's whole prop set, so the geometry a
  // hidden surface is still given must not put it back on the screen
  node.window.setState({ x: 0, y: 0, width: 40, height: 40 });
  assert.equal(layer.props.hidden, true, 'and stays hidden through a setState');

  root.render(scene(false));
  await tick();
  assert.equal(layer.props.hidden, false, 'shown again when it comes back');
  assert.ok(native, 'the bridge saw the whole exchange');
});

// A surface is a layer above the window's bitmap, so a scroll pane's
// `overflow` does not reach it by itself: scrolled partly out of its pane it
// drew over whatever sat above the pane (a fixed header). The surface is
// cut to what the clipping ancestors leave, by a masking layer.
test('a surface in a scroll pane is cut to the pane as it scrolls', async () => {
  const { node, frame } = await mountGLArea({
    box: { style: { flexGrow: 1, overflow: 'scroll' } },
    area: { style: { height: 300, flexShrink: 0 } },
  });
  const area = node.window;
  const pane = node.parent;
  const clipOf = () => area.clipLayer.props;
  const s = area.scale;
  const view = pane.abs;
  assert.equal(clipOf().masksToBounds, true, 'masked from the start');
  assert.deepEqual(clipOf().frame, [
    view.x / s,
    view.y / s,
    view.width / s,
    view.height / s,
  ]);

  const top = node.abs.y;
  pane.scrollTo({ y: 100 });
  node.root.flush();
  frame(100);
  assert.ok(node.abs.y < top, 'the surface moved with the scroll');
  const clip = clipOf().frame;
  assert.equal(
    clip[1],
    view.y / s,
    'the cut stays on the pane, not the surface',
  );
  assert.equal(clip[3], view.height / s);
  assert.equal(
    area.holder.props.frame[1],
    -clip[1],
    'panes keep window coordinates',
  );

  pane.scrollTo?.({ top: 10000 });
  frame(200);
  assert.equal(clipOf().frame[3], view.height / s, 'still the pane');
});

test('a surface with no clipping ancestor is not masked', async () => {
  const { node } = await mountGLArea();
  assert.equal(node.window.clip, null);
  assert.notEqual(node.window.clipLayer.props.masksToBounds, true);
});
