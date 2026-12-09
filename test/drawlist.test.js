// Draw lists (src/drawlist.js): canvas commands encoded into a Float64Array
// and run by the context in one call — @windowkit/appkit's `ctxDrawList` on
// macOS, the context's own methods everywhere else.
//
// Three things are held here. The encoder writes the bridge's format. The
// Cocoa context hands a list over whole only when the per-call path would
// have drawn the same thing, and afterwards its own copy of the state is
// where the list left the bridge's, so per-call drawing carries on from it.
// And, against the real bridge, the same scene drawn per call, through the
// decoder, and through the native verb is the same pixels.
import assert from 'node:assert';
import { describe, test } from 'node:test';

import { BackendContext2D } from '../src/backend/context2d.js';
import { loadNative } from '../src/cocoa/native.js';
import {
  DRAW_OP,
  batchesDrawLists,
  createDrawList,
  drawList,
  replayDrawList,
} from '../src/index.js';

const O = DRAW_OP;

test('the encoder writes opcode then operands, flat', () => {
  const L = createDrawList(4);
  L.save();
  L.translate(3, 4);
  L.beginPath();
  L.arc(10, 20, 5, 0, Math.PI, true);
  L.setFillColor(1, 0, 0, 0.5);
  L.fill('evenodd');
  L.strokeStyle = '#0000ff';
  L.lineWidth = 2;
  L.lineCap = 'round';
  L.lineJoin = 'bevel';
  L.setLineDash([4, 2, 1]);
  L.globalCompositeOperation = 'multiply';
  L.stroke();
  L.restore();
  L.fillRect(1, 2, 3, 4);
  assert.deepStrictEqual(Array.from(L.list), [
    O.SAVE,
    O.TRANSFORM,
    1,
    0,
    0,
    1,
    3,
    4,
    O.BEGIN_PATH,
    O.ELLIPSE,
    10,
    20,
    5,
    5,
    0,
    0,
    Math.PI,
    1,
    O.FILL_COLOR,
    1,
    0,
    0,
    0.5,
    O.FILL,
    1,
    O.STROKE_COLOR,
    0,
    0,
    1,
    1,
    O.LINE_WIDTH,
    2,
    O.LINE_CAP,
    1,
    O.LINE_JOIN,
    2,
    O.LINE_DASH,
    6,
    0,
    4,
    2,
    1,
    4,
    2,
    1,
    O.BLEND_MODE,
    11,
    O.STROKE,
    O.RESTORE,
    O.FILL_RECT,
    1,
    2,
    3,
    4,
  ]);
  assert.strictEqual(L.commands, 15);
  // the state rolled back with the restore
  assert.strictEqual(L.lineWidth, 1);
  assert.strictEqual(L.globalCompositeOperation, 'source-over');
  L.reset();
  assert.strictEqual(L.length, 0);
});

test('the encoder ignores what canvas ignores', () => {
  const L = createDrawList();
  L.lineWidth = 0;
  L.lineWidth = NaN;
  L.globalAlpha = 2;
  L.fillStyle = 'not a colour';
  L.lineCap = 'nub';
  L.globalCompositeOperation = 'nope';
  L.restore(); // nothing saved in this list
  L.setLineDash([1, -1]);
  assert.strictEqual(L.length, 0);
  assert.strictEqual(L.lineWidth, 1);
});

/** a bridge that records every verb, optionally with ctxDrawList */
function recording({ list = true } = {}) {
  const calls = [];
  const target = {
    ctxSetBlendMode: (s, m) => (calls.push(['ctxSetBlendMode', m]), true),
    // what `filter` asks for before it sticks
    createSurface: () => ({}),
    ctxGetImageData: () => new Uint8Array(0),
    ctxPutImageData: () => {},
  };
  if (list) {
    target.ctxDrawList = (s, buf) => {
      calls.push(['ctxDrawList', Array.from(buf)]);
      return 7;
    };
  }
  const native = new Proxy(target, {
    has: (t, k) => k in t,
    get: (t, k) =>
      k in t ? t[k] : (...args) => calls.push([k, ...args.slice(1)]),
  });
  const surface = { fake: true };
  const ctx = new BackendContext2D(
    native,
    () => surface,
    () => 1,
  );
  ctx.lineWidth = 1; // the fresh-surface sync
  calls.length = 0;
  return { ctx, calls, names: () => calls.map((c) => c[0]) };
}

function scatter(c, n = 3) {
  for (let i = 0; i < n; i++) {
    c.beginPath();
    c.arc(10 + i * 7, 12, 5, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255, 0, 0, 0.5)';
    c.fill();
    c.strokeStyle = 'rgba(0, 0, 255, 0.5)';
    c.stroke();
  }
}

test('a batching context hands the list over whole', () => {
  const { ctx, calls, names } = recording();
  assert.strictEqual(batchesDrawLists(ctx), true);
  const L = createDrawList();
  scatter(L);
  const ran = drawList(ctx, L);
  assert.strictEqual(ran, 7, "the bridge's count");
  const sent = calls.find((c) => c[0] === 'ctxDrawList');
  assert.deepStrictEqual(sent[1], Array.from(L.list), 'the very buffer');
  // the colours in force first, a fresh path, then the list — no per-call
  // path verb in between
  assert.deepStrictEqual(names(), [
    'ctxSetFillColor',
    'ctxSetStrokeColor',
    'ctxBeginPath',
    'ctxDrawList',
  ]);
});

test('afterwards the context carries on from where the list left it', () => {
  const { ctx, calls } = recording();
  ctx.fillStyle = '#00ff00';
  const L = createDrawList();
  L.save();
  L.setFillColor(1, 0, 0, 0.25);
  L.lineWidth = 3;
  L.translate(5, 6);
  L.save();
  L.globalAlpha = 0.5;
  L.setLineDash([2, 1]);
  L.lineDashOffset = 1;
  L.clip();
  ctx.drawList(L);
  assert.strictEqual(ctx.fillStyle, 'rgba(255, 0, 0, 0.25)');
  assert.strictEqual(ctx.lineWidth, 3);
  assert.strictEqual(ctx.globalAlpha, 0.5);
  assert.deepStrictEqual(ctx.getLineDash(), [2, 1]);
  assert.strictEqual(ctx.lineDashOffset, 1);
  assert.deepStrictEqual(ctx.getTransform(), {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 5,
    f: 6,
  });
  // the list's saves are the context's: two restores walk back through them
  calls.length = 0;
  ctx.restore();
  assert.strictEqual(ctx.globalAlpha, 1);
  assert.strictEqual(ctx.fillStyle, 'rgba(255, 0, 0, 0.25)');
  ctx.restore();
  assert.strictEqual(ctx.fillStyle, '#00ff00');
  assert.strictEqual(ctx.lineWidth, 1);
  assert.deepStrictEqual(ctx.getTransform().e, 0);
  assert.strictEqual(calls.filter((c) => c[0] === 'ctxRestore').length, 2);
  // and the path is empty: the next per-call fill starts it afresh
  calls.length = 0;
  ctx.fill();
  assert.strictEqual(calls[0][0], 'ctxBeginPath');
});

test('a list the bridge should not have is drawn per call', () => {
  const cases = {
    'a shadow in force': (ctx) => {
      ctx.shadowBlur = 4;
      ctx.shadowColor = 'black';
    },
    'a gradient fill': (ctx) => {
      ctx.fillStyle = ctx.createLinearGradient(0, 0, 10, 0);
    },
    'a filter': (ctx) => {
      ctx.filter = 'grayscale(1)';
    },
  };
  for (const [name, set] of Object.entries(cases)) {
    const { ctx, names } = recording();
    set(ctx);
    const L = createDrawList();
    scatter(L, 1);
    ctx.drawList(L);
    assert.ok(!names().includes('ctxDrawList'), name);
    assert.ok(names().includes('ctxFill'), name);
  }

  // a restore below what the list saved, from a hand-written buffer
  {
    const { ctx, names } = recording();
    ctx.save();
    ctx.drawList(new Float64Array([O.RESTORE, O.FILL_RECT, 0, 0, 1, 1]));
    assert.ok(!names().includes('ctxDrawList'));
    assert.ok(!names().includes('ctxRestore'), 'the guard held');
  }
  // a truncated one
  {
    const { ctx, names } = recording();
    ctx.drawList(new Float64Array([O.FILL_RECT, 0, 0]));
    assert.ok(!names().includes('ctxDrawList'));
  }
  // and a stroke the per-call path would split into chunks
  {
    const { ctx, names } = recording();
    const L = createDrawList();
    L.beginPath();
    for (let i = 0; i < 300; i++) {
      L.moveTo(i, 0);
      L.lineTo(i, 5);
    }
    L.lineWidth = 2;
    L.stroke();
    ctx.drawList(L);
    assert.ok(!names().includes('ctxDrawList'));
    assert.ok(
      names().filter((n) => n === 'ctxStroke').length > 1,
      'chunked, as a per-call stroke is',
    );
  }
});

test('without the verb a list is decoded into the methods, and says so', () => {
  const { ctx, names } = recording({ list: false });
  assert.strictEqual(ctx.batchesDrawLists, false);
  assert.strictEqual(batchesDrawLists(ctx), false);
  const L = createDrawList();
  scatter(L, 2);
  assert.strictEqual(ctx.drawList(L), L.commands);
  assert.strictEqual(names().filter((n) => n === 'ctxFill').length, 2);
  assert.strictEqual(names().filter((n) => n === 'ctxStroke').length, 2);
});

test('a context with no drawList at all — X11, Wayland — is drawn through', () => {
  const seen = [];
  const ctx = new Proxy(
    {},
    {
      get: (t, k) =>
        k === 'drawList' || k === 'batchesDrawLists'
          ? undefined
          : (...args) => seen.push([k, ...args]),
      set: (t, k, v) => (seen.push([`=${String(k)}`, v]), true),
    },
  );
  assert.strictEqual(batchesDrawLists(ctx), false);
  const L = createDrawList();
  L.beginPath();
  L.rect(1, 2, 3, 4);
  L.setFillColor(0, 1, 0, 1);
  L.fill();
  assert.strictEqual(drawList(ctx, L), 4);
  assert.deepStrictEqual(seen, [
    ['beginPath'],
    ['beginPath'],
    ['rect', 1, 2, 3, 4],
    ['=fillStyle', 'rgba(0, 255, 0, 1)'],
    ['fill', 'nonzero'],
    ['beginPath'],
  ]);
});

test('on the mock app a list is drawn through its recording context', async () => {
  const { renderX11 } = await import('../src/testing/index.js');
  const React = (await import('react')).default;
  let ctxSeen = null;
  const ui = await renderX11(
    React.createElement('canvas', {
      style: { width: 40, height: 30 },
      onDraw: (ctx) => {
        ctxSeen = ctx;
        const L = createDrawList();
        L.setFillColor(1, 0, 0, 1);
        L.fillRect(1, 2, 3, 4);
        L.beginPath();
        L.ellipse(10, 10, 4, 2, 0.5, 0, Math.PI);
        L.stroke();
        drawList(ctx, L);
      },
    }),
    { backend: 'mock' },
  );
  try {
    assert.ok(ctxSeen, 'onDraw ran');
    assert.strictEqual(batchesDrawLists(ctxSeen), false);
    assert.ok(
      ctxSeen.ops.some(
        (op) => op[0] === 'fillRect' && op[5] === 'rgba(255, 0, 0, 1)',
      ),
    );
    assert.ok(ctxSeen.ops.some((op) => op[0] === 'rotate'));
  } finally {
    ui.unmount?.();
  }
});

// --- the real bridge ---------------------------------------------------------

let bridge = null;
try {
  bridge = loadNative();
} catch {
  bridge = null;
}
const hasList = bridge && typeof bridge.ctxDrawList === 'function';

/** a scene through a canvas-shaped `c`: a translucent scatter, transforms,
 *  a clip, dashes, curves, rects */
function scene(c) {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 96, 64);
  for (let i = 0; i < 40; i++) {
    c.beginPath();
    c.arc((i * 37) % 90, (i * 23) % 60, 3 + (i % 5), 0, Math.PI * 2);
    c.fillStyle = `rgba(${(i * 50) % 255}, 80, 200, 0.4)`;
    c.fill();
    c.lineWidth = 1 + (i % 3);
    c.strokeStyle = 'rgba(20, 20, 20, 0.6)';
    c.stroke();
  }
  c.save();
  c.translate(48, 32);
  c.rotate(0.3);
  c.beginPath();
  c.rect(-20, -10, 40, 20);
  c.clip();
  c.globalAlpha = 0.7;
  c.fillStyle = '#ff8800';
  c.fillRect(-30, -30, 60, 60);
  c.restore();
  c.beginPath();
  c.moveTo(4, 60);
  c.quadraticCurveTo(30, 10, 50, 58);
  c.bezierCurveTo(60, 20, 80, 70, 92, 8);
  c.setLineDash([5, 3]);
  c.lineDashOffset = 2;
  c.lineCap = 'round';
  c.lineWidth = 2;
  c.strokeStyle = '#008800';
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  c.arc(70, 40, 10, 0.5, 2.5, true);
  c.closePath();
  c.fill('evenodd');
  c.strokeRect(2.5, 2.5, 20, 12);
  c.clearRect(80, 50, 8, 8);
}

/** what follows a list, per call, reading the state it left */
function after(c) {
  c.beginPath();
  c.rect(10, 10, 30, 20);
  c.fill();
  c.stroke();
}

function pixels(draw) {
  const s = bridge.createSurface(96, 64, 2);
  const ctx = new BackendContext2D(
    bridge,
    () => s,
    () => 1,
  );
  draw(ctx);
  const out = Buffer.from(bridge.ctxGetImageData(s, 0, 0, 192, 128));
  bridge.releaseSurface(s);
  return out;
}

function differing(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

describe(
  'against the real bridge',
  {
    skip: bridge ? false : 'the @windowkit/appkit bridge is not loadable here',
  },
  () => {
    test('decoded per call, a list draws what the calls draw', () => {
      const direct = pixels(scene);
      const L = createDrawList();
      scene(L);
      const decoded = pixels((ctx) => replayDrawList(ctx, L));
      assert.strictEqual(differing(direct, decoded), 0);
    });

    test(
      'run whole, a list draws what the calls draw, and the calls after it too',
      { skip: hasList ? false : 'this @windowkit/appkit has no ctxDrawList' },
      () => {
        const direct = pixels((ctx) => {
          scene(ctx);
          after(ctx);
        });
        const L = createDrawList();
        scene(L);
        const whole = pixels((ctx) => {
          assert.strictEqual(ctx.batchesDrawLists, true);
          ctx.drawList(L);
          after(ctx);
        });
        assert.strictEqual(differing(direct, whole), 0);
      },
    );

    test(
      'a set transform in a list is the one setTransform sets, on a 2x surface',
      { skip: hasList ? false : 'this @windowkit/appkit has no ctxDrawList' },
      () => {
        const draw = (c) => {
          c.translate(7, 3);
          c.setTransform(1, 0, 0, 1, 10, 10);
          c.fillStyle = '#123456';
          c.fillRect(0, 0, 20, 20);
        };
        const direct = pixels(draw);
        const L = createDrawList();
        draw(L);
        const whole = pixels((ctx) => ctx.drawList(L));
        assert.strictEqual(differing(direct, whole), 0);
      },
    );
  },
);
