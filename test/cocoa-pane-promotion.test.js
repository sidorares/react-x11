// Layer promotion in a `<Frame>` pane on the Cocoa backend
// (src/cocoa/panelayers.js). A pane process runs no AppKit, so a layer it
// made would never be on glass: the pane's promotion decides as a window's
// does, and the host makes the layers under the pane's layer, from a batch
// that goes with the present of the frame that made it.
//
// Both ends are real CocoaApps — the host over one fake bridge, the pane in
// pane mode over another — joined by the loopback transport the frame tests
// run panes through, so what crosses is a structured clone, as over the
// fork. The two fakes share one table of IOSurfaces, by id, as two
// processes share the kernel's, and both draw Core Animation's layers as a
// tree the test reads (`layerVerbs`, test/helpers/pane-bridges.js).
import assert from 'node:assert';
import { afterEach, test } from 'node:test';
import React from 'react';

import { Frame } from '../src/frame/index.js';
import { createRoot } from '../src/index.js';
import { withFrameClock } from '../src/testing/index.js';
import { BoxNode } from '../src/nodes/box.js';
import { registerElement, unregisterElement } from '../src/registry.js';
import { loopbackFrameFactory } from './helpers/frame-loopback.js';
import {
  appOver,
  fakeBridge,
  find,
  settle,
  surfaceTable,
  until,
} from './helpers/pane-bridges.js';

process.env.NO_AT_BRIDGE ??= '1';

const h = React.createElement;
const PANE = new URL('./fixtures/promote-pane.js', import.meta.url);

const roots = [];
const clocks = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await root.unmount();
  for (const clock of clocks.splice(0)) clock.restore();
});

// the target box, in the pane's device pixels (scale 2)
const RECT = { x: 20, y: 20, width: 80, height: 40 };

const covers = (rects, rect) =>
  rects === 'full' ||
  rects.some(
    (r) =>
      r.x <= rect.x &&
      r.y <= rect.y &&
      r.x + r.width >= rect.x + rect.width &&
      r.y + r.height >= rect.y + rect.height,
  );

/**
 * A host window with a <Frame> showing the fixture, both apps running.
 * What crosses is recorded at the host: every present, with the batch of
 * layer work it carried, and every batch that came on its own; and at the
 * pane, the damage of the frame each present showed.
 */
async function mount(paneProps = {}, { promote, still = false } = {}) {
  // still, so a pane that scrolled is still scrolling — and only where
  // nothing runs on the clock, whose frames would then come one after
  // another with nothing between them over the loopback
  if (still) clocks.push(withFrameClock(1000));
  const env = process.env.REACT_X11_COCOA_PROMOTE;
  if (promote === false) process.env.REACT_X11_COCOA_PROMOTE = '0';
  const iosurfaces = surfaceTable();
  const hostNative = fakeBridge(iosurfaces, { tag: 1, layers: true });
  const paneNative = fakeBridge(iosurfaces, { tag: 2, layers: true });
  let host;
  let pane;
  try {
    host = appOver(hostNative);
    pane = appOver(paneNative, { pane: true });
  } finally {
    if (env === undefined) delete process.env.REACT_X11_COCOA_PROMOTE;
    else process.env.REACT_X11_COCOA_PROMOTE = env;
  }
  const presents = [];
  const batches = [];
  let paneHost = null;
  const make = host.createPaneHost.bind(host);
  host.createPaneHost = (...args) => {
    paneHost = make(...args);
    const present = paneHost.present.bind(paneHost);
    paneHost.present = (id, msg) => {
      presents.push({ seq: msg?.seq, ops: msg?.layers?.ops ?? null });
      return present(id, msg);
    };
    const layers = paneHost.layers.bind(paneHost);
    paneHost.layers = (msg) => {
      batches.push(msg);
      return layers(msg);
    };
    return paneHost;
  };
  // a message a turn, as over a fork: a loop the pane's clock runs would
  // otherwise trade frames for answers with the host on microtasks forever
  const factory = loopbackFrameFactory({
    childApp: pane,
    deliver: setImmediate,
  });
  let props = { ...paneProps };
  const tree = (withFrame = true) =>
    h(
      'window',
      { width: 400, height: 300 },
      withFrame
        ? h(Frame, {
            src: PANE,
            transport: factory,
            props,
            style: { width: 300, height: 200 },
          })
        : null,
    );
  const root = await createRoot({ app: host });
  roots.push(root);
  root.render(tree());
  await until(
    [host, pane],
    () => Boolean(pane._paneWindow?._reactX11Node && pane._paneOutbox === null),
    'the pane to mount and be laid out in the host',
  );
  await settle(host, pane);
  // the damage of the frame each of the pane's presents showed
  const wnd = pane._paneWindow;
  const damage = new Map();
  const present = wnd.present.bind(wnd);
  wnd.present = () => {
    const before = wnd._seq;
    present();
    if (wnd._seq !== before) {
      const rects = wnd._reactX11Node._lastDamageRects;
      damage.set(wnd._seq, rects ? rects.map((r) => ({ ...r })) : 'full');
    }
  };
  const paneRoot = () => wnd._reactX11Node;
  return {
    host,
    pane,
    hostNative,
    paneNative,
    iosurfaces,
    presents,
    batches,
    damage,
    wnd,
    apps: [host, pane],
    paneHost: () => paneHost,
    paneRoot,
    target: () =>
      find(
        paneRoot(),
        (n) =>
          n.kind === 'box' &&
          Boolean(n.props?.style?.transition || n.props?.style?.animation),
      ),
    /** The host's layers for the pane: under the box on the pane's layer. */
    hostLayers: () => paneHost?._hosted?.box.sublayers ?? [],
    rerender: async (next) => {
      props = { ...props, ...next };
      root.render(tree());
      await settle(host, pane);
    },
    unmountFrame: async () => {
      root.render(tree(false));
      await settle(host, pane);
    },
  };
}

test('a transition in a pane goes on a layer the host makes: the layer under the pane’s, the animation in the host’s render server, the hole in the frame presented with it', async () => {
  const m = await mount();
  const node = m.target();
  assert.ok(m.wnd.animateNode, 'the pane’s window has the seam');
  assert.ok(m.pane._paneLayers, 'the host offered its layers in the hello');

  await m.rerender({ color: '#0000ff' });
  assert.strictEqual(node._promoted, true);
  assert.strictEqual(m.paneRoot()._animating.size, 0, 'nothing for the clock');

  // on the host: a box on the pane's layer, and the node's layer in it, in
  // the pane's points
  const hosted = m.paneHost()._hosted;
  assert.strictEqual(hosted.box.parent, m.paneHost().layer);
  const layers = m.hostLayers();
  assert.strictEqual(layers.length, 1);
  const [layer] = layers;
  assert.deepStrictEqual(layer.props.frame, [10, 10, 40, 20]);
  assert.deepStrictEqual(layer.props.backgroundColor, [0, 0, 1, 1]);
  const anims = m.hostNative.of('addAnimation').filter(([l]) => l === layer);
  assert.strictEqual(anims.length, 1);
  const [, keyPath, opts] = anims[0];
  assert.strictEqual(keyPath, 'backgroundColor');
  assert.deepStrictEqual(
    [opts.from, opts.to],
    [
      [1, 0, 0, 1],
      [0, 0, 1, 1],
    ],
  );
  assert.match(opts.id, /^pane\d+:/, 'under a name of the host’s');

  // nothing of it was made on the pane's own bridge
  assert.strictEqual(m.paneNative.of('createLayer').length, 0);
  assert.strictEqual(m.paneNative.of('addAnimation').length, 0);

  // the batch that made the layer came with a present, and the frame that
  // present showed is the one that painted the hole
  const carried = m.presents.find((p) =>
    p.ops?.some(([verb]) => verb === 'anim'),
  );
  assert.ok(carried, 'the animation went with a present');
  assert.ok(
    carried.ops.some(([verb]) => verb === 'create'),
    'and so did the layer',
  );
  const rects = m.damage.get(carried.seq);
  assert.ok(
    rects && covers(rects, RECT),
    `that frame repainted the bitmap under the node: ${JSON.stringify(rects)}`,
  );
  assert.strictEqual(m.batches.length, 0, 'none went on its own');
  // and the host answered it
  assert.ok(m.wnd._remote._shownSeq >= 1);
});

test('the host’s render server ending the animation reaches the pane’s promotion, and the grace after it takes the node back into the bitmap in the frame that drops its layer', async () => {
  const m = await mount();
  const node = m.target();
  await m.rerender({ color: '#0000ff' });
  const promotion = m.wnd._promotion;
  assert.strictEqual(node._promoted, true);
  const [layer] = m.hostLayers();
  const [, , opts] = m.hostNative.of('addAnimation').find(([l]) => l === layer);

  // the bridge reports the end under the host's name for it
  m.hostNative.emit({ type: 'animation-end', id: opts.id, finished: true });
  await settle(...m.apps);
  assert.strictEqual(promotion.animations.has(node), false, 'heard');
  assert.ok(promotion.idle.has(node), 'waiting out the grace');
  assert.strictEqual(m.host._animationEnds.has(opts.id), false);

  const before = m.presents.length;
  promotion.releaseIdle();
  await settle(...m.apps);
  assert.strictEqual(node._promoted, false);
  assert.deepStrictEqual(m.hostLayers(), [], 'the layer is gone');
  const removal = m.presents
    .slice(before)
    .find((p) => p.ops?.some(([verb]) => verb === 'remove'));
  assert.ok(removal, 'its removal went with a present');
  assert.ok(
    covers(m.damage.get(removal.seq), RECT),
    'whose frame painted the node back',
  );
  // and the host keeps no book of it
  assert.strictEqual(m.paneHost()._hosted._layers.size, 1);
});

test('a promoted box’s children cross as a raster copied into a shared surface, which the host shows by id and the pane lets go once answered', async () => {
  const m = await mount({ variant: 'raster' });
  const node = m.target();
  await m.rerender({ color: '#0000ff' });
  assert.strictEqual(node._promoted, true);
  const [layer] = m.hostLayers();
  assert.strictEqual(layer.sublayers.length, 1, 'the children’s raster');
  const [content] = layer.sublayers;
  assert.ok(content.ioSurface != null, 'shown by id');
  assert.strictEqual(content.shows.shared, true, 'a shared surface');
  assert.strictEqual(content.props.contentsScale, 2);
  // the pane drew the raster in a surface of its own and copied it: the
  // copy is the host's layer's now, and the pane let its handle go
  // out of a raster, a surface of the pane's own — not its ring catching
  // a buffer up, which is shared surface to shared surface
  const copied = m.paneNative
    .of('copySurfaceRegion')
    .filter(([src]) => src.iosurfaceId == null);
  assert.ok(copied.length >= 1);
  assert.strictEqual(
    copied.at(-1)[1].iosurfaceId,
    content.ioSurface,
    'the newest copy',
  );
  assert.deepStrictEqual(m.wnd._remote._posted, []);
  for (const [, copy] of copied) {
    assert.strictEqual(copy.released, true, 'every copy let go, answered');
  }
  assert.ok(content.shows.holds >= 1, 'the layer holds what it shows');
});

test('a part an element offers in a pane goes on a layer the host makes, painted once into a raster and its keyframes in the host’s render server', async (t) => {
  registerElement('stage', {
    create: (props, app) => new Stage(props, app),
  });
  t.after(() => unregisterElement('stage'));
  const m = await mount({ variant: 'stage' });
  const stage = find(m.paneRoot(), (n) => n.kind === 'stage');
  const A = { x: 40, y: 40, width: 80, height: 40 };
  stage.offer = [
    {
      key: 'a',
      rect: A,
      paint(ctx) {
        ctx.fillStyle = '#ff0000';
        ctx.fillRect(A.x, A.y, A.width, A.height);
      },
      animations: [
        {
          id: 'fade',
          property: 'opacity',
          values: [0, 1],
          timings: [[0.25, 0.1, 0.25, 1]],
          duration: 300,
        },
      ],
    },
  ];
  stage.spritesChanged();
  await settle(...m.apps);
  assert.deepStrictEqual([...stage.lifted], ['a']);
  const [layer] = m.hostLayers();
  assert.ok(layer, 'a layer on the host');
  assert.ok(layer.ioSurface != null, 'its raster, by id');
  const anims = m.hostNative.of('addAnimation').filter(([l]) => l === layer);
  assert.strictEqual(anims.length, 1);
  assert.strictEqual(anims[0][1], 'opacity');
  assert.match(anims[0][2].id, /^pane\d+:/);
});

for (const [variant, why] of [
  ['cover', 'a later sibling painted over it'],
  ['faded', 'a faded ancestor, whose group it would be outside'],
  ['round', 'a second rounded clip, which a layer is not cut to'],
]) {
  test(`declined in a pane as in a window: ${why}`, async () => {
    const m = await mount({ variant, loop: true });
    const node = m.target();
    await settle(...m.apps);
    assert.strictEqual(node._promoted, false);
    assert.ok(m.paneRoot()._animating.has(node), 'the pane’s clock runs it');
    assert.deepStrictEqual(m.hostLayers(), []);
    assert.strictEqual(m.hostNative.of('addAnimation').length, 0);
  });
}

test('declined in a pane as in a window: a row of a pane that is scrolling, which gives back a layer it has', async () => {
  const m = await mount({ variant: 'scroll' }, { still: true });
  const scroller = find(m.paneRoot(), (n) => n.isScroller?.());
  const row = m.target();
  await m.rerender({ color: '#00ff00' });
  assert.strictEqual(row._promoted, true, 'a still list: a layer');
  // the row's, and the thumb drawn over it on one above it
  assert.strictEqual(m.hostLayers().length, 2);
  assert.strictEqual(scroller._thumbsLifted, true);

  scroller.scrollTo(10);
  await m.rerender({ color: '#0000ff' });
  assert.strictEqual(row._promoted, false, 'given back as the list moves');
  assert.ok(m.paneRoot()._animating.has(row), 'its fade on the clock');
  assert.deepStrictEqual(
    m.hostLayers(),
    [],
    'the thumb back in the bitmap too',
  );
  assert.strictEqual(scroller._thumbsLifted, false);
});

test('with promotion off the pane is what it was: no seam, no layers, every frame its own', async () => {
  const m = await mount({}, { promote: false });
  const node = m.target();
  assert.strictEqual(m.wnd.animateNode, undefined);
  assert.strictEqual(m.wnd._promotion, null);
  assert.strictEqual(m.host.layersForPanes, null);
  await m.rerender({ color: '#0000ff' });
  assert.strictEqual(node._promoted, false);
  assert.ok(m.paneRoot()._animating.has(node), 'the clock runs it');
  assert.ok(
    m.presents.every((p) => p.ops === null),
    'no batch on a present',
  );
  assert.strictEqual(m.batches.length, 0);
  assert.strictEqual(m.paneHost()._hosted, null);
});

test('the pane going takes its layers off the host, and the host forgets their animations', async () => {
  const m = await mount();
  await m.rerender({ color: '#0000ff' });
  const paneHost = m.paneHost();
  const hosted = paneHost._hosted;
  assert.strictEqual(m.hostLayers().length, 1);
  const ours = [...hosted._ends];
  assert.strictEqual(ours.length, 1);
  await m.unmountFrame();
  assert.strictEqual(hosted.destroyed, true);
  assert.strictEqual(hosted.box.parent, null);
  assert.strictEqual(m.host._animationEnds.has(ours[0]), false);
});

/**
 * A drawn element whose parts are whatever the test says: it draws its
 * parts but the lifted ones and offers `offer` (test/cocoa-sprites.test.js's
 * stage, smaller).
 */
class Stage extends BoxNode {
  constructor(props, app) {
    super(props, app);
    this.kind = 'stage';
    this.offer = null;
    this.lifted = new Set();
  }
  sprites() {
    return this.offer;
  }
  spritesLifted(keys) {
    this.lifted = keys;
  }
  spriteAnimationEnded() {}
}
