/**
 * Draw lists: 2d drawing commands written into a Float64Array and run by a
 * context in one call (docs/elements.md, "Draw lists").
 */
import type { Context2D } from './node.js';

/** The opcodes, as @windowkit/appkit's `ctxDrawList` numbers them. */
export declare const DRAW_OP: Readonly<{
  SAVE: 0;
  RESTORE: 1;
  SET_TRANSFORM: 2;
  TRANSFORM: 3;
  BEGIN_PATH: 4;
  MOVE_TO: 5;
  LINE_TO: 6;
  QUAD_TO: 7;
  CURVE_TO: 8;
  CLOSE_PATH: 9;
  RECT: 10;
  ELLIPSE: 11;
  FILL: 12;
  STROKE: 13;
  CLIP: 14;
  FILL_COLOR: 15;
  STROKE_COLOR: 16;
  LINE_WIDTH: 17;
  LINE_CAP: 18;
  LINE_JOIN: 19;
  MITER_LIMIT: 20;
  LINE_DASH: 21;
  GLOBAL_ALPHA: 22;
  BLEND_MODE: 23;
  FILL_RECT: 24;
  STROKE_RECT: 25;
  CLEAR_RECT: 26;
}>;
/** Operands per opcode; LINE_DASH's segments follow its two. */
export declare const DRAW_OP_ARGS: readonly number[];
/** LINE_CAP's operand, by index. */
export declare const LINE_CAPS: readonly ['butt', 'round', 'square'];
/** LINE_JOIN's operand, by index. */
export declare const LINE_JOINS: readonly ['miter', 'round', 'bevel'];
/** BLEND_MODE's operand, by index: canvas's composite operation names. */
export declare const BLEND_MODES: readonly string[];

/**
 * The encoder: canvas's drawing methods, each appending a command. Colours
 * only — no gradients, patterns, images, text or shadows; those are drawn
 * on the context itself.
 */
export declare class DrawList {
  constructor(capacity?: number);
  /** The commands so far: a view, valid until the next append. */
  readonly list: Float64Array;
  /** Numbers written. */
  readonly length: number;
  /** Commands written. */
  readonly commands: number;
  /** Empty it, keeping the memory. */
  reset(): void;

  save(): void;
  restore(): void;
  setTransform(
    a:
      | number
      | { a: number; b: number; c: number; d: number; e: number; f: number },
    b?: number,
    c?: number,
    d?: number,
    e?: number,
    f?: number,
  ): void;
  resetTransform(): void;
  transform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
  ): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;

  /** A CSS colour; anything else is ignored. */
  fillStyle: string;
  strokeStyle: string;
  /** Straight 0..1 components, with no string to parse. */
  setFillColor(r: number, g: number, b: number, a?: number): void;
  setStrokeColor(r: number, g: number, b: number, a?: number): void;
  lineWidth: number;
  lineCap: 'butt' | 'round' | 'square';
  lineJoin: 'miter' | 'round' | 'bevel';
  miterLimit: number;
  setLineDash(segments: number[]): void;
  getLineDash(): number[];
  lineDashOffset: number;
  globalAlpha: number;
  globalCompositeOperation: string;

  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  bezierCurveTo(
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    x: number,
    y: number,
  ): void;
  closePath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation?: number,
    start?: number,
    end?: number,
    counterclockwise?: boolean,
  ): void;
  arc(
    x: number,
    y: number,
    radius: number,
    start: number,
    end: number,
    counterclockwise?: boolean,
  ): void;
  fill(fillRule?: 'nonzero' | 'evenodd'): void;
  stroke(): void;
  clip(fillRule?: 'nonzero' | 'evenodd'): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
}

/** A new, empty list; `capacity` is a first guess in numbers. */
export declare function createDrawList(capacity?: number): DrawList;
/** Whether `ctx` runs a list in one native call — ask before encoding. */
export declare function batchesDrawLists(
  ctx: Context2D | null | undefined,
): boolean;
/** Run `list` on any context: whole where it batches, per call where not.
 *  Answers how many commands ran. */
export declare function drawList(
  ctx: Context2D,
  list: Float64Array | DrawList,
): number;
/** Run `list` through `ctx`'s canvas methods, one command at a time. */
export declare function replayDrawList(
  ctx: Context2D,
  list: Float64Array | DrawList,
): number;
