// A gradient `strokeStyle` on the native context: CoreGraphics strokes only
// in a colour, and the context read a gradient as black, so every SVG
// `stroke="url(#g)"` drew black on macOS. Where the bridge can turn a path
// into the outline its stroke covers (@windowkit/appkit's `ctxStrokedPath`)
// the stroke is that outline filled with the gradient.
//
// Two layers, as elsewhere in the Cocoa tests: a fake bridge records what
// reaches the natives, and where the real bridge loads with the verb, the
// pixels.
import assert from 'node:assert';
import { describe, test } from 'node:test';

import { BackendContext2D } from '../src/backend/context2d.js';
import { loadNative } from '../src/cocoa/native.js';

function fakeNative({ stroked = true } = {}) {
  const calls = [];
  let seq = 0;
  const record =
    (name) =>
    (handle, ...rest) => {
      calls.push([name, handle.id, ...rest]);
    };
  const native = {
    calls,
    of: (name) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)),
    names: () => calls.map((c) => c[0]),
    createSurface(width, height) {
      return { id: ++seq, width, height };
    },
    ctxBeginPath: record('ctxBeginPath'),
    ctxMoveTo: record('ctxMoveTo'),
    ctxLineTo: record('ctxLineTo'),
    ctxRect: record('ctxRect'),
    ctxStroke: record('ctxStroke'),
    ctxStrokeRect: record('ctxStrokeRect'),
    ctxFill: record('ctxFill'),
    ctxSetStrokeColor: record('ctxSetStrokeColor'),
    ctxFillLinearGradient: record('ctxFillLinearGradient'),
    ctxFillRadialGradient: record('ctxFillRadialGradient'),
  };
  if (stroked) native.ctxStrokedPath = record('ctxStrokedPath');
  return new Proxy(native, {
    get: (target, key) => (key in target ? target[key] : () => undefined),
    has: (target, key) => key in target,
  });
}

function context(options) {
  const native = fakeNative(options);
  const dst = native.createSurface(100, 100);
  const ctx = new BackendContext2D(
    native,
    () => dst,
    () => 1,
  );
  return { ctx, native, dst };
}

const RED_TO_BLUE = [0, 1, 0, 0, 1, 1, 0, 0, 1, 1];

test('a linear gradient stroke reaches the bridge as its outline filled with the gradient, not a black stroke', () => {
  const { ctx, native, dst } = context();
  const g = ctx.createLinearGradient(10, 0, 90, 0);
  g.addColorStop(0, '#ff0000');
  g.addColorStop(1, '#0000ff');
  ctx.strokeStyle = g;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(10, 50);
  ctx.lineTo(90, 50);
  ctx.stroke();
  assert.equal(native.of('ctxStroke').length, 0, 'no colour stroke');
  assert.equal(native.of('ctxSetStrokeColor').length, 0, 'no black ink');
  assert.deepEqual(native.of('ctxStrokedPath'), [[dst.id]]);
  assert.deepEqual(native.of('ctxFillLinearGradient'), [
    [dst.id, 10, 0, 90, 0, RED_TO_BLUE],
  ]);
  const names = native.names();
  assert.ok(
    names.indexOf('ctxStrokedPath') < names.indexOf('ctxFillLinearGradient'),
    'the outline is made before it is filled',
  );
});

test('the canvas path is still there after a gradient stroke: a fill after it fills the line, not the outline', () => {
  const { ctx, native } = context();
  ctx.strokeStyle = ctx.createLinearGradient(0, 0, 100, 0);
  ctx.beginPath();
  ctx.moveTo(10, 50);
  ctx.lineTo(90, 50);
  ctx.stroke();
  native.calls.length = 0;
  ctx.fillStyle = '#00ff00';
  ctx.fill();
  const names = native.names();
  assert.deepEqual(
    names.filter((n) => /BeginPath|MoveTo|LineTo|^ctxFill$/.test(n)),
    ['ctxBeginPath', 'ctxMoveTo', 'ctxLineTo', 'ctxFill'],
    'the path is replayed before the fill',
  );
});

test('a radial gradient stroke fills through its circles, and strokeRect takes a gradient too', () => {
  const { ctx, native, dst } = context();
  ctx.strokeStyle = ctx.createRadialGradient(50, 50, 0, 50, 50, 40);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, 10);
  ctx.stroke();
  assert.equal(native.of('ctxFillRadialGradient').length, 1);
  assert.deepEqual(native.of('ctxFillRadialGradient')[0].slice(0, 7), [
    dst.id,
    50,
    50,
    0,
    50,
    50,
    40,
  ]);
  native.calls.length = 0;
  ctx.strokeStyle = ctx.createLinearGradient(0, 0, 100, 0);
  ctx.strokeRect(5, 6, 20, 30);
  assert.equal(native.of('ctxStrokeRect').length, 0);
  assert.deepEqual(native.of('ctxRect'), [[dst.id, 5, 6, 20, 30]]);
  assert.deepEqual(native.of('ctxStrokedPath'), [[dst.id]]);
  assert.equal(native.of('ctxFillLinearGradient').length, 1);
});

test('a colour stroke, and a gradient on a bridge without the verb, stroke as they always did', () => {
  {
    const { ctx, native } = context();
    ctx.strokeStyle = '#ff0000';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 10);
    ctx.stroke();
    assert.equal(native.of('ctxStroke').length, 1);
    assert.equal(native.of('ctxStrokedPath').length, 0);
  }
  {
    const { ctx, native } = context({ stroked: false });
    ctx.strokeStyle = ctx.createLinearGradient(0, 0, 100, 0);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 10);
    ctx.stroke();
    assert.equal(native.of('ctxStroke').length, 1);
    assert.equal(native.of('ctxFillLinearGradient').length, 0);
  }
});

let bridge = null;
try {
  bridge = loadNative();
} catch {
  bridge = null;
}

describe(
  'against the real bridge',
  {
    skip:
      bridge && 'ctxStrokedPath' in bridge
        ? false
        : 'no @windowkit/appkit bridge with ctxStrokedPath here',
  },
  () => {
    test('red at the start of the line, blue at its end, nothing off it', () => {
      const handle = bridge.createSurface(100, 100, 1);
      const ctx = new BackendContext2D(
        bridge,
        () => handle,
        () => 1,
      );
      const g = ctx.createLinearGradient(10, 0, 90, 0);
      g.addColorStop(0, '#ff0000');
      g.addColorStop(1, '#0000ff');
      ctx.strokeStyle = g;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(10, 50);
      ctx.lineTo(90, 50);
      ctx.stroke();
      const at = (x, y) => [...bridge.ctxGetImageData(handle, x, y, 1, 1)];
      const close = (a, b, by = 30) =>
        a.every((v, i) => Math.abs(v - b[i]) <= by);
      assert.ok(close(at(12, 50), [255, 0, 0, 255]), `${at(12, 50)}`);
      assert.ok(close(at(88, 50), [0, 0, 255, 255]), `${at(88, 50)}`);
      assert.equal(at(50, 60)[3], 0, `${at(50, 60)}`);
      bridge.releaseSurface(handle);
    });
  },
);
