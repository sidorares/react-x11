// `drawFilterGraph` and `filterGraph` on the native context: an SVG filter
// graph run by the bridge (@windowkit/appkit 0.35.0's ctxDrawFilterGraph,
// Metal compute) and drawn into the context, with nothing read back.
//
// Two layers, as in cocoa-filter.test.js. A recording bridge pins what the
// JS decides — which handles reach the verb, that its answer is the
// method's, and every case that answers false without asking it. The
// second layer runs where the bridge loads, and ends in pixels.
import assert from 'node:assert';
import { describe, test } from 'node:test';

import { BackendContext2D } from '../src/backend/context2d.js';
import { loadNative } from '../src/cocoa/native.js';

/** A bridge with appkit's surface natives and, unless `graph` is false,
 *  the two filter graph ones, recording each call. */
function fakeNative({
  graph = true,
  primitives = ['feturbulence', 'fedisplacementmap'],
} = {}) {
  const calls = [];
  let seq = 0;
  let answer = true;
  const native = {
    calls,
    of: (name) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)),
    answer: (value) => {
      answer = value;
    },
    createSurface(width, height, scale) {
      return { id: ++seq, width, height, scale };
    },
    surfaceSize: (handle) => ({ width: handle.width, height: handle.height }),
    ctxSetLineWidth() {},
    ctxSetLineCap() {},
    ctxSetLineJoin() {},
    ctxSetGlobalAlpha(handle, alpha) {
      calls.push(['ctxSetGlobalAlpha', handle.id, alpha]);
    },
    ctxSetLineDash() {},
    ctxSetFillColor() {},
    ctxFillRect() {},
    ctxDrawSurface(dst, src, ...rest) {
      calls.push(['ctxDrawSurface', dst.id, src.id, ...rest]);
    },
    // what lets a canvas `filter` be set at all (cocoa-filter.test.js)
    ctxGetImageData: (handle, x, y, w, h) => Buffer.alloc(w * h * 4),
    ctxPutImageData() {},
  };
  if (graph) {
    native.filterGraphPrimitives = () => {
      calls.push(['filterGraphPrimitives']);
      return primitives;
    };
    native.ctxDrawFilterGraph = (...args) => {
      calls.push(['ctxDrawFilterGraph', ...args]);
      return answer;
    };
  }
  return native;
}

function context(options) {
  const native = fakeNative(options);
  const dst = native.createSurface(200, 100, 1);
  const ctx = new BackendContext2D(
    native,
    () => dst,
    () => 1,
  );
  return { ctx, native, dst };
}

const GRAPH = Object.freeze({
  width: 64,
  height: 32,
  matrix: [1, 0, 0, 1, 0, 0],
  primitives: [
    {
      kind: 'feturbulence',
      inputs: [],
      sub: [0, 0, 64, 32],
      space: 'linear',
      params: { bx: 0.05, by: 0.05, octaves: 2, fractal: true, seed: 7 },
    },
    {
      kind: 'fedisplacementmap',
      inputs: ['SourceGraphic', 0],
      sub: [0, 0, 64, 32],
      space: 'linear',
      params: { scale: 3.2, xc: 'R', yc: 'G' },
    },
  ],
});

test('the verb is called with the destination and source handles, the graph as given and the corner, and its answer is the method’s', () => {
  const { ctx, native, dst } = context();
  const src = native.createSurface(64, 32, 1);
  assert.equal(
    ctx.drawFilterGraph({ _surfaceHandle: src }, GRAPH, 12, 34),
    true,
  );
  const [[into, from, graph, dx, dy, ...rest]] =
    native.of('ctxDrawFilterGraph');
  assert.equal(into, dst);
  assert.equal(from, src);
  assert.equal(graph, GRAPH, 'the graph itself, not a copy');
  assert.deepEqual([dx, dy], [12, 34]);
  assert.deepEqual(rest, [], 'no images argument when none was given');
  // a bridge that answers no is a false, and the next call asks again
  native.answer(false);
  assert.equal(
    ctx.drawFilterGraph({ _surfaceHandle: src }, GRAPH, 0, 0),
    false,
  );
  // anything but a true is a false: an older bridge answered undefined
  native.answer(undefined);
  assert.equal(
    ctx.drawFilterGraph({ _surfaceHandle: src }, GRAPH, 0, 0),
    false,
  );
  assert.equal(native.of('ctxDrawFilterGraph').length, 3);
});

test('feImage surfaces go over as their handles, in order, and an ntk Surface wrapper is read through to its handle', () => {
  const { ctx, native } = context();
  const src = native.createSurface(64, 32, 1);
  const a = native.createSurface(64, 32, 1);
  const b = native.createSurface(64, 32, 1);
  ctx.drawFilterGraph({ _surface: { _surfaceHandle: src } }, GRAPH, 0, 0, [
    { _surfaceHandle: a },
    { _surface: { _surfaceHandle: b } },
  ]);
  const [[, from, , , , images]] = native.of('ctxDrawFilterGraph');
  assert.equal(from, src);
  assert.deepEqual(images, [a, b]);
});

test('a drawn graph marks the context dirty; a refused one does not', () => {
  const { ctx, native } = context();
  let dirty = 0;
  ctx._onDirty = () => dirty++;
  const src = { _surfaceHandle: native.createSurface(64, 32, 1) };
  ctx.drawFilterGraph(src, GRAPH, 0, 0);
  assert.equal(dirty, 1);
  native.answer(false);
  ctx.drawFilterGraph(src, GRAPH, 0, 0);
  assert.equal(dirty, 1);
});

test('false without asking the bridge: a destroyed surface, an image that is not a surface, a canvas filter on the context', () => {
  const { ctx, native } = context();
  const src = native.createSurface(64, 32, 1);
  // a destroyed surface has no handle
  assert.equal(
    ctx.drawFilterGraph({ _surfaceHandle: null }, GRAPH, 0, 0),
    false,
  );
  // an ntk Image, which drawImage would upload, is no source here
  const image = { width: 4, height: 4, data: new Uint8Array(64) };
  assert.equal(ctx.drawFilterGraph(image, GRAPH, 0, 0), false);
  assert.equal(ctx.drawFilterGraph(null, GRAPH, 0, 0), false);
  // one feImage that is not a live surface is the whole graph refused
  assert.equal(
    ctx.drawFilterGraph({ _surfaceHandle: src }, GRAPH, 0, 0, [
      { _surfaceHandle: null },
    ]),
    false,
  );
  // the verb would draw without the context's own filter, so it does not
  ctx.filter = 'grayscale(1)';
  assert.equal(
    ctx.drawFilterGraph({ _surfaceHandle: src }, GRAPH, 0, 0),
    false,
  );
  ctx.filter = 'none';
  assert.deepEqual(native.of('ctxDrawFilterGraph'), []);
  assert.equal(ctx.drawFilterGraph({ _surfaceHandle: src }, GRAPH, 0, 0), true);
});

test('filterGraph is the bridge’s primitives as a set, asked once per bridge across every context on it', () => {
  const { ctx, native } = context({
    primitives: ['feTurbulence', 'fedisplacementmap'],
  });
  const support = ctx.filterGraph;
  assert.ok(support.primitives instanceof Set);
  assert.deepEqual(
    [...support.primitives],
    ['feturbulence', 'fedisplacementmap'],
    'by element name in lower case',
  );
  assert.equal(ctx.filterGraph, support, 'the same object every read');
  const other = new BackendContext2D(
    native,
    () => native.createSurface(10, 10, 1),
    () => 1,
  );
  assert.equal(other.filterGraph, support);
  assert.equal(native.of('filterGraphPrimitives').length, 1, 'asked once');
});

test('filterGraph is undefined, and drawFilterGraph false, where the bridge has no verb or runs no primitive', () => {
  // no verb: anything before appkit 0.35.0, and the Windows bridge
  const none = context({ graph: false });
  assert.equal(none.ctx.filterGraph, undefined);
  const src = none.native.createSurface(64, 32, 1);
  assert.equal(
    none.ctx.drawFilterGraph({ _surfaceHandle: src }, GRAPH, 0, 0),
    false,
  );
  // the verb, but no Metal device: an empty list
  const empty = context({ primitives: [] });
  assert.equal(empty.ctx.filterGraph, undefined);
  assert.equal(
    empty.ctx.drawFilterGraph(
      { _surfaceHandle: empty.native.createSurface(64, 32, 1) },
      GRAPH,
      0,
      0,
    ),
    false,
  );
  assert.deepEqual(empty.native.of('ctxDrawFilterGraph'), []);
  // a bridge that answers every name — a test's, or a proxy's — has
  // neither verb unless it says so with `in`
  const every = new Proxy(fakeNative({ graph: false }), {
    get: (target, key) => (key in target ? target[key] : () => ['fefloOd']),
  });
  const proxied = new BackendContext2D(
    every,
    () => every.createSurface(10, 10, 1),
    () => 1,
  );
  assert.equal(proxied.filterGraph, undefined);
});

test('REACT_X11_NO_NATIVE_FILTER=1 keeps the graph on the caller’s JavaScript path too', () => {
  const before = process.env.REACT_X11_NO_NATIVE_FILTER;
  process.env.REACT_X11_NO_NATIVE_FILTER = '1';
  try {
    const { ctx, native } = context();
    assert.equal(ctx.filterGraph, undefined);
    assert.equal(
      ctx.drawFilterGraph(
        { _surfaceHandle: native.createSurface(64, 32, 1) },
        GRAPH,
        0,
        0,
      ),
      false,
    );
    assert.deepEqual(native.calls, []);
  } finally {
    if (before === undefined) delete process.env.REACT_X11_NO_NATIVE_FILTER;
    else process.env.REACT_X11_NO_NATIVE_FILTER = before;
  }
});

let bridge = null;
try {
  bridge = await loadNative();
  if (typeof bridge?.ctxDrawFilterGraph !== 'function') bridge = null;
} catch {
  bridge = null;
}

describe(
  'against the real bridge',
  {
    skip: bridge
      ? false
      : 'an @windowkit/appkit bridge with ctxDrawFilterGraph is not loadable here',
  },
  () => {
    const surface = (w, h) => {
      const handle = bridge.createSurface(w, h, 1);
      const ctx = new BackendContext2D(
        bridge,
        () => handle,
        () => 1,
      );
      return { handle, ctx };
    };
    const alphaCount = (handle, w, h) => {
      const px = bridge.ctxGetImageData(handle, 0, 0, w, h);
      let n = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 0) n++;
      return n;
    };

    test('a turbulence displacing the source draws it, moved, into the destination', (t) => {
      const probe = surface(1, 1);
      if (!probe.ctx.filterGraph) {
        t.skip('no Metal device: the bridge runs no primitive');
        return;
      }
      assert.ok(probe.ctx.filterGraph.primitives.has('feturbulence'));
      assert.ok(probe.ctx.filterGraph.primitives.has('fedisplacementmap'));
      const src = surface(64, 32);
      src.ctx.fillStyle = '#ff0000';
      src.ctx.fillRect(8, 8, 40, 16);
      const dst = surface(64, 32);
      assert.equal(alphaCount(dst.handle, 64, 32), 0);
      const drawn = dst.ctx.drawFilterGraph(
        { _surfaceHandle: src.handle },
        GRAPH,
        0,
        0,
      );
      assert.equal(drawn, true);
      // 640 pixels of red, displaced by at most 1.6 a side: about as many
      const inked = alphaCount(dst.handle, 64, 32);
      assert.ok(inked > 400 && inked < 900, `inked ${inked}`);
      // a primitive the bridge does not know draws nothing
      const blank = surface(64, 32);
      assert.equal(
        blank.ctx.drawFilterGraph(
          { _surfaceHandle: src.handle },
          {
            ...GRAPH,
            primitives: [{ ...GRAPH.primitives[0], kind: 'fenothing' }],
          },
          0,
          0,
        ),
        false,
      );
      assert.equal(alphaCount(blank.handle, 64, 32), 0);
    });
  },
);
