// Draw lists: a run of 2d drawing commands handed to a context in one call.
//
// A caller that replays thousands of small shapes — a chart's scatter of
// translucent circles, each a fill and a stroke — pays more for the calls
// than for the drawing: on the Cocoa backend every `moveTo`, `fill` and
// colour change is a JavaScript-to-native crossing, and the context's own
// bookkeeping around each. A draw list is the same commands written into a
// Float64Array and run by the bridge in one call (@windowkit/appkit's
// `ctxDrawList`), with CoreGraphics doing exactly what the calls would have.
//
// The format is the bridge's: an opcode, then its operands, flat. This
// module is the encoder (`createDrawList`), the decoder every other context
// draws a list with (`replayDrawList`), and the one entry a caller needs
// (`drawList(ctx, list)`), which takes whichever the context has.
//
// Whether to encode at all is `batchesDrawLists(ctx)`: true only where a
// list goes to the bridge whole. Everywhere else a list is decoded into the
// same per-call methods, so it draws the same and costs a little more than
// calling them directly — a caller that has the commands in hand should
// call them there. docs/canvas.md §"Draw lists" is the reference.
import { cssColorStraight } from 'ntk/color';

/** The opcodes, numbered as @windowkit/appkit's `ctxDrawList` reads them. */
export const DRAW_OP = Object.freeze({
  SAVE: 0,
  RESTORE: 1,
  SET_TRANSFORM: 2,
  TRANSFORM: 3,
  BEGIN_PATH: 4,
  MOVE_TO: 5,
  LINE_TO: 6,
  QUAD_TO: 7,
  CURVE_TO: 8,
  CLOSE_PATH: 9,
  RECT: 10,
  ELLIPSE: 11,
  FILL: 12,
  STROKE: 13,
  CLIP: 14,
  FILL_COLOR: 15,
  STROKE_COLOR: 16,
  LINE_WIDTH: 17,
  LINE_CAP: 18,
  LINE_JOIN: 19,
  MITER_LIMIT: 20,
  LINE_DASH: 21,
  GLOBAL_ALPHA: 22,
  BLEND_MODE: 23,
  FILL_RECT: 24,
  STROKE_RECT: 25,
  CLEAR_RECT: 26,
});

/** Operands each opcode carries; LINE_DASH's is the fixed part (count,
 *  offset), its segments follow. */
export const DRAW_OP_ARGS = Object.freeze([
  0, 0, 6, 6, 0, 2, 2, 4, 6, 0, 4, 8, 1, 0, 1, 4, 4, 1, 1, 1, 1, 2, 1, 1, 4, 4,
  4,
]);

export const LINE_CAPS = Object.freeze(['butt', 'round', 'square']);
export const LINE_JOINS = Object.freeze(['miter', 'round', 'bevel']);
/** BLEND_MODE's operand: canvas's `globalCompositeOperation` names, in the
 *  order the spec lists them. */
export const BLEND_MODES = Object.freeze([
  'source-over',
  'source-in',
  'source-out',
  'source-atop',
  'destination-over',
  'destination-in',
  'destination-out',
  'destination-atop',
  'lighter',
  'copy',
  'xor',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
]);

const capIndex = new Map(LINE_CAPS.map((n, i) => [n, i]));
const joinIndex = new Map(LINE_JOINS.map((n, i) => [n, i]));
const blendIndex = new Map(BLEND_MODES.map((n, i) => [n, i]));

// a palette is a few dozen strings, parsed once each (as the context does)
const parsed = new Map();
function straight(value) {
  const key = String(value);
  let rgba = parsed.get(key);
  if (rgba === undefined) {
    rgba = cssColorStraight(key) ?? null;
    if (parsed.size >= 256) parsed.clear();
    parsed.set(key, rgba);
  }
  return rgba;
}

/** A straight 0..1 colour as the `rgba()` string a canvas reads. */
export function rgbaString(r, g, b, a) {
  const c = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgba(${c(r)}, ${c(g)}, ${c(b)}, ${Math.min(1, Math.max(0, a))})`;
}

/**
 * The encoder: canvas's drawing methods, each appending its command to a
 * Float64Array that grows as it fills. `list` is the commands so far (a
 * view, valid until the next append); `reset()` empties it and keeps the
 * memory, so one encoder serves every frame.
 *
 * Property setters take what canvas takes and ignore what canvas ignores —
 * a `fillStyle` that does not parse, a `lineWidth` of 0 — so a list never
 * holds a value the per-call path would have refused. `fillStyle` and
 * `strokeStyle` take a colour only; a gradient or a pattern is not in the
 * format, and drawing one means leaving the list for the context.
 */
export class DrawList {
  constructor(capacity = 1024) {
    this._buf = new Float64Array(Math.max(16, capacity | 0));
    this._n = 0;
    this._ops = 0;
    this._fill = '#000';
    this._stroke = '#000';
    this._lineWidth = 1;
    this._lineCap = 'butt';
    this._lineJoin = 'miter';
    this._miterLimit = 10;
    this._dash = [];
    this._dashOffset = 0;
    this._alpha = 1;
    this._gco = 'source-over';
    this._stack = [];
  }

  /** the commands so far */
  get list() {
    return this._buf.subarray(0, this._n);
  }

  /** how many numbers, and how many commands */
  get length() {
    return this._n;
  }

  get commands() {
    return this._ops;
  }

  reset() {
    this._n = 0;
    this._ops = 0;
    this._stack.length = 0;
  }

  _room(k) {
    if (this._n + k <= this._buf.length) return;
    const next = new Float64Array(Math.max(this._buf.length * 2, this._n + k));
    next.set(this._buf.subarray(0, this._n));
    this._buf = next;
  }

  _op0(op) {
    this._room(1);
    this._buf[this._n++] = op;
    this._ops++;
  }

  _op1(op, a) {
    this._room(2);
    const b = this._buf;
    let n = this._n;
    b[n++] = op;
    b[n++] = a;
    this._n = n;
    this._ops++;
  }

  _op2(op, x, y) {
    this._room(3);
    const b = this._buf;
    let n = this._n;
    b[n++] = op;
    b[n++] = x;
    b[n++] = y;
    this._n = n;
    this._ops++;
  }

  _op4(op, a, c, d, e) {
    this._room(5);
    const b = this._buf;
    let n = this._n;
    b[n++] = op;
    b[n++] = a;
    b[n++] = c;
    b[n++] = d;
    b[n++] = e;
    this._n = n;
    this._ops++;
  }

  _op6(op, a, c, d, e, f, g) {
    this._room(7);
    const b = this._buf;
    let n = this._n;
    b[n++] = op;
    b[n++] = a;
    b[n++] = c;
    b[n++] = d;
    b[n++] = e;
    b[n++] = f;
    b[n++] = g;
    this._n = n;
    this._ops++;
  }

  // --- state ---------------------------------------------------------------

  save() {
    this._stack.push([
      this._fill,
      this._stroke,
      this._lineWidth,
      this._lineCap,
      this._lineJoin,
      this._miterLimit,
      this._dash,
      this._dashOffset,
      this._alpha,
      this._gco,
    ]);
    this._op0(DRAW_OP.SAVE);
  }

  /** Canvas's rule: a restore with nothing saved in this list does
   *  nothing — a list does not reach into the state it was drawn over. */
  restore() {
    const s = this._stack.pop();
    if (!s) return;
    [
      this._fill,
      this._stroke,
      this._lineWidth,
      this._lineCap,
      this._lineJoin,
      this._miterLimit,
      this._dash,
      this._dashOffset,
      this._alpha,
      this._gco,
    ] = s;
    this._op0(DRAW_OP.RESTORE);
  }

  setTransform(a, b, c, d, e, f) {
    if (typeof a === 'object' && a) ({ a, b, c, d, e, f } = a);
    this._op6(DRAW_OP.SET_TRANSFORM, a, b, c, d, e, f);
  }

  resetTransform() {
    this._op6(DRAW_OP.SET_TRANSFORM, 1, 0, 0, 1, 0, 0);
  }

  transform(a, b, c, d, e, f) {
    this._op6(DRAW_OP.TRANSFORM, a, b, c, d, e, f);
  }

  translate(x, y) {
    this._op6(DRAW_OP.TRANSFORM, 1, 0, 0, 1, x, y);
  }

  scale(x, y) {
    this._op6(DRAW_OP.TRANSFORM, x, 0, 0, y, 0, 0);
  }

  rotate(angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this._op6(DRAW_OP.TRANSFORM, cos, sin, -sin, cos, 0, 0);
  }

  get fillStyle() {
    return this._fill;
  }

  set fillStyle(value) {
    const c = straight(value);
    if (!c) return;
    this._fill = value;
    this._op4(DRAW_OP.FILL_COLOR, c[0], c[1], c[2], c[3]);
  }

  get strokeStyle() {
    return this._stroke;
  }

  set strokeStyle(value) {
    const c = straight(value);
    if (!c) return;
    this._stroke = value;
    this._op4(DRAW_OP.STROKE_COLOR, c[0], c[1], c[2], c[3]);
  }

  /** A fill colour as straight 0..1 components, with no string to parse. */
  setFillColor(r, g, b, a = 1) {
    this._fill = rgbaString(r, g, b, a);
    this._op4(DRAW_OP.FILL_COLOR, r, g, b, a);
  }

  setStrokeColor(r, g, b, a = 1) {
    this._stroke = rgbaString(r, g, b, a);
    this._op4(DRAW_OP.STROKE_COLOR, r, g, b, a);
  }

  get lineWidth() {
    return this._lineWidth;
  }

  set lineWidth(value) {
    if (!(typeof value === 'number' && value > 0 && value < Infinity)) return;
    this._lineWidth = value;
    this._op1(DRAW_OP.LINE_WIDTH, value);
  }

  get lineCap() {
    return this._lineCap;
  }

  set lineCap(value) {
    const i = capIndex.get(value);
    if (i === undefined) return;
    this._lineCap = value;
    this._op1(DRAW_OP.LINE_CAP, i);
  }

  get lineJoin() {
    return this._lineJoin;
  }

  set lineJoin(value) {
    const i = joinIndex.get(value);
    if (i === undefined) return;
    this._lineJoin = value;
    this._op1(DRAW_OP.LINE_JOIN, i);
  }

  get miterLimit() {
    return this._miterLimit;
  }

  set miterLimit(value) {
    if (!(typeof value === 'number' && value > 0 && value < Infinity)) return;
    this._miterLimit = value;
    this._op1(DRAW_OP.MITER_LIMIT, value);
  }

  setLineDash(segments) {
    if (!Array.isArray(segments)) return;
    if (!segments.every((v) => typeof v === 'number' && v >= 0 && v < Infinity))
      return;
    // canvas repeats an odd list to make it even
    this._dash =
      segments.length % 2 ? [...segments, ...segments] : [...segments];
    this._dashOp();
  }

  getLineDash() {
    return [...this._dash];
  }

  get lineDashOffset() {
    return this._dashOffset;
  }

  set lineDashOffset(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    this._dashOffset = value;
    this._dashOp();
  }

  _dashOp() {
    const d = this._dash;
    this._room(3 + d.length);
    const b = this._buf;
    let n = this._n;
    b[n++] = DRAW_OP.LINE_DASH;
    b[n++] = d.length;
    b[n++] = this._dashOffset;
    for (const v of d) b[n++] = v;
    this._n = n;
    this._ops++;
  }

  get globalAlpha() {
    return this._alpha;
  }

  set globalAlpha(value) {
    if (!(typeof value === 'number' && value >= 0 && value <= 1)) return;
    this._alpha = value;
    this._op1(DRAW_OP.GLOBAL_ALPHA, value);
  }

  get globalCompositeOperation() {
    return this._gco;
  }

  set globalCompositeOperation(value) {
    const i = blendIndex.get(value);
    if (i === undefined) return;
    this._gco = value;
    this._op1(DRAW_OP.BLEND_MODE, i);
  }

  // --- paths ---------------------------------------------------------------

  beginPath() {
    this._op0(DRAW_OP.BEGIN_PATH);
  }

  moveTo(x, y) {
    this._op2(DRAW_OP.MOVE_TO, x, y);
  }

  lineTo(x, y) {
    this._op2(DRAW_OP.LINE_TO, x, y);
  }

  quadraticCurveTo(cx, cy, x, y) {
    this._op4(DRAW_OP.QUAD_TO, cx, cy, x, y);
  }

  bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
    this._op6(DRAW_OP.CURVE_TO, c1x, c1y, c2x, c2y, x, y);
  }

  closePath() {
    this._op0(DRAW_OP.CLOSE_PATH);
  }

  rect(x, y, w, h) {
    this._op4(DRAW_OP.RECT, x, y, w, h);
  }

  ellipse(
    x,
    y,
    rx,
    ry,
    rotation = 0,
    start = 0,
    end = Math.PI * 2,
    ccw = false,
  ) {
    if (!(rx >= 0 && ry >= 0)) {
      throw new RangeError(
        "Failed to execute 'ellipse': a radius is negative.",
      );
    }
    this._room(9);
    const b = this._buf;
    let n = this._n;
    b[n++] = DRAW_OP.ELLIPSE;
    b[n++] = x;
    b[n++] = y;
    b[n++] = rx;
    b[n++] = ry;
    b[n++] = rotation;
    b[n++] = start;
    b[n++] = end;
    b[n++] = ccw ? 1 : 0;
    this._n = n;
    this._ops++;
  }

  arc(x, y, radius, start, end, ccw = false) {
    if (!(radius >= 0)) {
      throw new RangeError("Failed to execute 'arc': the radius is negative.");
    }
    this.ellipse(x, y, radius, radius, 0, start, end, ccw);
  }

  fill(rule) {
    this._op1(DRAW_OP.FILL, rule === 'evenodd' ? 1 : 0);
  }

  stroke() {
    this._op0(DRAW_OP.STROKE);
  }

  clip(rule) {
    this._op1(DRAW_OP.CLIP, rule === 'evenodd' ? 1 : 0);
  }

  fillRect(x, y, w, h) {
    this._op4(DRAW_OP.FILL_RECT, x, y, w, h);
  }

  strokeRect(x, y, w, h) {
    this._op4(DRAW_OP.STROKE_RECT, x, y, w, h);
  }

  clearRect(x, y, w, h) {
    this._op4(DRAW_OP.CLEAR_RECT, x, y, w, h);
  }
}

/** A new, empty draw list. `capacity` is a first guess in numbers; it grows. */
export function createDrawList(capacity) {
  return new DrawList(capacity);
}

/** The Float64Array a caller handed over, whichever way it came. */
export function drawListArray(list) {
  if (list instanceof Float64Array) return list;
  if (list instanceof DrawList) return list.list;
  throw new TypeError(
    'drawList: expected a Float64Array or a list from createDrawList()',
  );
}

/**
 * Whether `ctx` runs a draw list in one call — the question to ask before
 * encoding one. False for a context that would only decode it into the
 * calls it was encoded from.
 */
export function batchesDrawLists(ctx) {
  return ctx?.batchesDrawLists === true;
}

/** Run `list` on `ctx`: in one call where the context batches, through its
 *  canvas methods where it does not. Answers how many commands ran. */
export function drawList(ctx, list) {
  if (typeof ctx.drawList === 'function') return ctx.drawList(list);
  return replayDrawList(ctx, list);
}

/**
 * Draw `list` through `ctx`'s canvas methods, command by command — the way
 * a context with no native list draws one, and what a batching context
 * falls back to for a list it will not hand over (docs/canvas.md). The
 * path starts empty, as it does on the native route, and a RESTORE with
 * nothing saved by the list is skipped there as here.
 */
export function replayDrawList(ctx, list) {
  const L = drawListArray(list);
  const end = L.length;
  let depth = 0;
  let ran = 0;
  ctx.beginPath();
  for (let i = 0; i < end;) {
    const op = L[i];
    const a = i + 1;
    let next = a + (DRAW_OP_ARGS[op] ?? NaN);
    if (op === DRAW_OP.LINE_DASH) next += L[a];
    if (!(next <= end)) break; // unknown or truncated: stop, as the bridge does
    switch (op) {
      case DRAW_OP.SAVE:
        depth++;
        ctx.save();
        break;
      case DRAW_OP.RESTORE:
        if (depth > 0) {
          depth--;
          ctx.restore();
        }
        break;
      case DRAW_OP.SET_TRANSFORM:
        ctx.setTransform(
          L[a],
          L[a + 1],
          L[a + 2],
          L[a + 3],
          L[a + 4],
          L[a + 5],
        );
        break;
      case DRAW_OP.TRANSFORM:
        ctx.transform(L[a], L[a + 1], L[a + 2], L[a + 3], L[a + 4], L[a + 5]);
        break;
      case DRAW_OP.BEGIN_PATH:
        ctx.beginPath();
        break;
      case DRAW_OP.MOVE_TO:
        ctx.moveTo(L[a], L[a + 1]);
        break;
      case DRAW_OP.LINE_TO:
        ctx.lineTo(L[a], L[a + 1]);
        break;
      case DRAW_OP.QUAD_TO:
        ctx.quadraticCurveTo(L[a], L[a + 1], L[a + 2], L[a + 3]);
        break;
      case DRAW_OP.CURVE_TO:
        ctx.bezierCurveTo(
          L[a],
          L[a + 1],
          L[a + 2],
          L[a + 3],
          L[a + 4],
          L[a + 5],
        );
        break;
      case DRAW_OP.CLOSE_PATH:
        ctx.closePath();
        break;
      case DRAW_OP.RECT:
        ctx.rect(L[a], L[a + 1], L[a + 2], L[a + 3]);
        break;
      case DRAW_OP.ELLIPSE:
        ellipseOn(ctx, L, a);
        break;
      case DRAW_OP.FILL:
        ctx.fill(L[a] ? 'evenodd' : 'nonzero');
        break;
      case DRAW_OP.STROKE:
        ctx.stroke();
        break;
      case DRAW_OP.CLIP:
        ctx.clip(L[a] ? 'evenodd' : 'nonzero');
        break;
      case DRAW_OP.FILL_COLOR:
        ctx.fillStyle = rgbaString(L[a], L[a + 1], L[a + 2], L[a + 3]);
        break;
      case DRAW_OP.STROKE_COLOR:
        ctx.strokeStyle = rgbaString(L[a], L[a + 1], L[a + 2], L[a + 3]);
        break;
      case DRAW_OP.LINE_WIDTH:
        ctx.lineWidth = L[a];
        break;
      case DRAW_OP.LINE_CAP:
        if (LINE_CAPS[L[a]]) ctx.lineCap = LINE_CAPS[L[a]];
        break;
      case DRAW_OP.LINE_JOIN:
        if (LINE_JOINS[L[a]]) ctx.lineJoin = LINE_JOINS[L[a]];
        break;
      case DRAW_OP.MITER_LIMIT:
        ctx.miterLimit = L[a];
        break;
      case DRAW_OP.LINE_DASH:
        ctx.setLineDash(Array.from(L.subarray(a + 2, next)));
        ctx.lineDashOffset = L[a + 1];
        break;
      case DRAW_OP.GLOBAL_ALPHA:
        ctx.globalAlpha = L[a];
        break;
      case DRAW_OP.BLEND_MODE:
        if (BLEND_MODES[L[a]]) ctx.globalCompositeOperation = BLEND_MODES[L[a]];
        break;
      case DRAW_OP.FILL_RECT:
        ctx.fillRect(L[a], L[a + 1], L[a + 2], L[a + 3]);
        break;
      case DRAW_OP.STROKE_RECT:
        ctx.strokeRect(L[a], L[a + 1], L[a + 2], L[a + 3]);
        break;
      case DRAW_OP.CLEAR_RECT:
        ctx.clearRect(L[a], L[a + 1], L[a + 2], L[a + 3]);
        break;
    }
    ran++;
    i = next;
  }
  // the path a list built does not outlive it, on either route
  ctx.beginPath();
  return ran;
}

const TAU = Math.PI * 2;

/**
 * ELLIPSE through a context's methods. A circle is canvas's `arc`, which
 * every context here has whole; a whole axis-aligned ellipse is the
 * four-argument `ellipse` the Cocoa and Windows contexts take; anything
 * else is a unit arc under the ellipse's own transform, put back after —
 * a path's points are fixed when they are added, so the stroke that comes
 * later is not scaled with them.
 */
function ellipseOn(ctx, L, a) {
  const x = L[a];
  const y = L[a + 1];
  const rx = L[a + 2];
  const ry = L[a + 3];
  const rot = L[a + 4];
  const start = L[a + 5];
  const end = L[a + 6];
  const ccw = !!L[a + 7];
  if (rx === ry && (rot === 0 || rx === 0)) {
    ctx.arc(x, y, rx, start, end, ccw);
    return;
  }
  if (rot === 0 && start === 0 && end - start >= TAU && !ccw) {
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU, false);
    return;
  }
  if (rx === 0 || ry === 0) {
    // degenerate: canvas draws the line along the remaining axis, which a
    // unit arc scaled to nothing cannot be undone from — go round it
    ctx.ellipse(x, y, rx, ry, rot, start, end, ccw);
    return;
  }
  const m = ctx.getTransform();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(rx, ry);
  ctx.arc(0, 0, 1, start, end, ccw);
  ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
}
