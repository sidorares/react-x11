/**
 * `react-x11/node` — the base class a registered element subclasses.
 *
 * Typed as the surface a subclass legitimately uses. It is deliberately
 * narrower than the runtime class: everything underscore-prefixed is
 * internal and may change in a patch release. docs/extending.md is the
 * contract in prose.
 */
import type {
  Rect,
  NtkApp,
  TextPosition,
  TextSelectionSnapshot,
} from './types/nodes.js';
import type {
  Cursor,
  FontStyle,
  FontWeight,
  Style,
  TextRendering,
} from './types/style.js';
import type {
  CompositionEvent,
  KeyboardEvent,
  MouseEvent,
  WheelEvent,
} from './types/events.js';
import type { VideoFrames } from './types/video.js';
import type { LayerSurface } from './types/layersurface.js';
import type { Surface } from './ntk.js';
import type { DrawList } from './drawlist.js';

/**
 * A light for `fediffuselighting` / `fespecularlighting`, positions in
 * region pixels and angles in degrees.
 */
export interface FilterLight {
  kind: 'distant' | 'point' | 'spot';
  azimuth?: number;
  elevation?: number;
  x?: number;
  y?: number;
  z?: number;
  px?: number;
  py?: number;
  pz?: number;
  exponent?: number;
  cone?: number;
}

/** One channel's function for `fecomponenttransfer`. */
export type FilterTransferFunction =
  | { type: 'identity' }
  | { type: 'table' | 'discrete'; tableValues: ArrayLike<number> }
  | { type: 'linear'; slope?: number; intercept?: number }
  | { type: 'gamma'; amplitude?: number; exponent?: number; offset?: number };

/** A value in a `FilterNode`'s `params`. */
export type FilterParam =
  | number
  | string
  | boolean
  | null
  | ArrayLike<number>
  | FilterLight
  | readonly (FilterTransferFunction | null)[];

/**
 * One SVG filter primitive of a `FilterGraph`, as plain data: its element
 * name in lower case (`'feturbulence'`, `'fedisplacementmap'`, …), its
 * inputs (a result's index, `'SourceGraphic'`, `'SourceAlpha'`, or `null`
 * for the result before it), its subregion `[x, y, w, h]` in region pixels,
 * the colour space it runs in, and its numbers. Colours are premultiplied
 * sRGB in 0–1 (`rgba`), lengths are region pixels, and `feturbulence` takes
 * either the reference code's lattice (`sel`, 514 entries, and `grad`,
 * 4 x 514 x 2) or a `seed` the bridge makes one from. The full table of
 * params per primitive is @windowkit/appkit's README, under
 * `ctxDrawFilterGraph`.
 */
export interface FilterNode {
  kind: string;
  inputs: readonly (number | 'SourceGraphic' | 'SourceAlpha' | null)[];
  sub: readonly [number, number, number, number];
  space: 'srgb' | 'linear';
  params: Readonly<Record<string, FilterParam>>;
}

/**
 * An SVG `<filter>` worked out for one element, as `drawFilterGraph` takes
 * it: plain numbers and strings, no DOM, so a bridge on another thread or
 * in another process can take it as it is.
 */
export interface FilterGraph {
  /** The filter region's size, in pixels: the source and the output are this size. */
  width: number;
  height: number;
  /** User units to region pixels — what `feturbulence` and the lights are placed by. */
  matrix: readonly [number, number, number, number, number, number];
  /** Region pixels a user unit comes to across and down. Carried for the caller's JavaScript path; the lengths in `params` are already region pixels. */
  ux?: number;
  uy?: number;
  primitives: readonly FilterNode[];
  /** The intermediate textures' precision: `'half'` (RGBA16F, the default) or `'float'` (RGBA32F). */
  precision?: 'half' | 'float';
}

/** What a context's `drawFilterGraph` runs. */
export interface FilterGraphSupport {
  /** The primitives it runs, by element name in lower case. */
  readonly primitives: ReadonlySet<string>;
}

/** A gradient, as `createLinearGradient` answers with. */
export interface CanvasGradientLike {
  addColorStop(offset: number, color: string): void;
}

/** An RGBA pixel block, as `createImageData` answers with. */
export interface ImageDataLike {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/**
 * The 2d context a node paints into — the canvas-shaped subset **every**
 * backend implements: ntk's `RenderingContext2D` over XRender on X11, the
 * Wayland backend's GLES rasterizer, and `BackendContext2D` over CoreGraphics
 * on macOS and Direct2D on Windows. Declared as the contract an element may
 * rely on rather than as any one class: what is here is on all of them, and
 * a member some backends have and others do not is optional here or
 * absent. Coordinates are device pixels in the owning window's
 * space — `abs`, `contentBox()` — unless a transform says otherwise.
 * Anything ntk documents beyond this is reachable at runtime and is
 * ntk's to change.
 */
/** One corner's radius for `roundRect`: circular, or elliptical as a
 * `DOMPointInit`. */
export type RoundRectRadius = number | { x?: number; y?: number };

export interface Context2D {
  fillStyle: string | CanvasGradientLike;
  strokeStyle: string | CanvasGradientLike;
  lineWidth: number;
  lineCap: 'butt' | 'round' | 'square';
  lineJoin: 'miter' | 'round' | 'bevel';
  globalAlpha: number;
  /** A CSS font shorthand, `'13px sans-serif'`. */
  font: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  shadowColor: string;
  /**
   * The compositing operator — `'source-over'` (the default), `'copy'`,
   * and the rest ntk documents on X11. A native context (macOS, Windows)
   * takes only the modes its bridge draws: assign and read back to know.
   */
  globalCompositeOperation?: string;
  /**
   * Canvas's: whether an image drawn scaled or turned is smoothed, or
   * drawn as its nearest pixels. Native contexts only (macOS, Windows), and
   * only where the bridge can set it: assign and read back to know.
   */
  imageSmoothingEnabled?: boolean;
  /**
   * Canvas's: how it is smoothed, `'low'` being bilinear. A native context
   * starts at `'medium'`, which on macOS resamples the whole source for a
   * draw through a matrix whatever the clip — so a surface drawn a tile at
   * a time is far cheaper at `'low'`.
   */
  imageSmoothingQuality?: 'low' | 'medium' | 'high';
  /**
   * Canvas's: a CSS filter list applied to what is drawn after it. Native
   * contexts only (macOS, Windows), and only the colour functions —
   * `grayscale()`, `sepia()`, `saturate()`, `hue-rotate()`, `invert()`,
   * `brightness()`, `contrast()` and `opacity()` — and `blur()`, which
   * blurs what `drawImage` draws and leaves fills, strokes and text sharp,
   * over a bridge that reads a surface's pixels back. Anything else does
   * not stick: assign and read back to know. Absent on X11, whose server
   * runs no colour matrix and answers a read a round trip later.
   */
  filter?: string;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;
  transform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
  ): void;
  setTransform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
  ): void;
  resetTransform(): void;
  getTransform(): {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
  };
  setLineDash(segments: number[]): void;
  getLineDash(): number[];
  /** Where along the dash pattern a stroke starts, in the same units as the
   * pattern — the phase a marching dash moves. */
  lineDashOffset: number;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    anticlockwise?: boolean,
  ): void;
  rect(x: number, y: number, width: number, height: number): void;
  /** Canvas's `roundRect`: a radius for every corner, a `{ x, y }` point
   * for an elliptical one, or a list of one to four of either, clockwise
   * from the top left. A shadowed `fill` of one — or of a `rect` less one,
   * filled `'evenodd'` — is drawn from a shadow tile made once. */
  roundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radii: RoundRectRadius | RoundRectRadius[],
  ): void;
  fill(fillRule?: 'nonzero' | 'evenodd'): void;
  stroke(): void;
  clip(fillRule?: 'nonzero' | 'evenodd'): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  /** Many rectangles in one operation — one request on X11, one
   * CoreGraphics call on macOS. `[x, y, w, h]` quadruples, flat or nested. */
  fillRects(rects: number[] | number[][]): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  /**
   * `true` where text drawn under a transform that scales is drawn scaled,
   * glyphs and all — the Windows and macOS contexts. Absent on X11, where
   * ntk rasterizes glyphs at the size the text was shaped at and a
   * transform moves only where each one lands. An element that would draw
   * a layout it already has at another size, rather than shape a new one,
   * asks this first.
   */
  readonly scalesText?: boolean;
  /**
   * `true` where a `Surface` drawn under a `globalAlpha` below 1 costs about
   * what it costs drawn at 1 — the macOS context, over a bridge that scales
   * the surface's pixels by the alpha rather than drawing it through
   * CoreGraphics' own alpha, which costs some fifteen times as much. Where
   * it is true, fading a group drawn on a surface of its own — CSS
   * `opacity` — is cheaper than fading each thing drawn in it, as well as
   * right where they overlap. Absent where that is not known: Windows, and
   * X11, whose server composites a surface under an alpha in the request
   * that composites it.
   */
  readonly fadesSurfacesCheaply?: boolean;
  /**
   * What `drawFilterGraph` runs: the SVG filter primitives it takes, by
   * element name in lower case. Absent where it runs none — X11, Wayland,
   * Windows, and macOS before @windowkit/appkit 0.35.0 or with no Metal
   * device. The first read on a bridge compiles its shaders (100–200ms);
   * it is asked once per bridge after that.
   */
  readonly filterGraph?: FilterGraphSupport;
  /**
   * `true` where `drawList` hands a draw list to the native drawing code in
   * one call — macOS over a @windowkit/appkit with `ctxDrawList`. Absent or
   * false everywhere else, where a list is decoded into this context's own
   * methods and is no cheaper than calling them. Ask it through
   * `batchesDrawLists(ctx)` before encoding one.
   */
  readonly batchesDrawLists?: boolean;
  /**
   * Run a draw list (see `createDrawList`) and answer how many commands
   * ran. Present on the macOS and Windows contexts; `drawList(ctx, list)`
   * runs one on any context.
   */
  drawList?(list: Float64Array | DrawList): number;
  /**
   * `graph` run over `source` — the source graphic, premultiplied, the
   * filter region's size — and what it makes drawn with its top-left
   * corner at (`dx`, `dy`) under this context's transform, clip,
   * `globalAlpha`, shadow and composite operation, as `drawImage` draws a
   * surface. `images` are what `feimage` primitives name by index. True
   * where it drew; false, having drawn nothing, where it did not — a
   * primitive or a value it does not take, a source that is not a live
   * `Surface`, a canvas `filter` set on this context — and the caller runs
   * the filter itself. All of a graph or none. Absent on X11 and Wayland;
   * on Windows it is there and answers false, as `filterGraph` is absent.
   */
  drawFilterGraph?(
    source: Surface,
    graph: FilterGraph,
    dx: number,
    dy: number,
    images?: readonly Surface[],
  ): boolean;
  measureText(text: string): { width: number; [key: string]: unknown };
  /**
   * Composite an offscreen `Surface` (`react-x11/ntk`) — whole at a point,
   * whole into a rect, or a source rect of it into a destination rect: the
   * canvas overloads. One composite either way.
   */
  drawImage(image: unknown, dx: number, dy: number): void;
  drawImage(
    image: unknown,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  drawImage(
    image: unknown,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  /**
   * Draw an image through a projection, in one draw: its pixel (u, v) lands
   * where the 3×3 `matrix` — row-major, `[a, b, c, d, e, f, g, h, i]` — takes
   * it, ((a·u + b·v + c) / w, (d·u + e·v + f) / w) with
   * w = g·u + h·v + i, and the current transform takes that; clipped and
   * faded by `globalAlpha` as `drawImage` is. A plane turned out of the page
   * — CSS `rotateY()` in a `perspective` — is one draw where it would be
   * hundreds of tiles each drawn through the affine matrix nearest it.
   * Answers false, drawing nothing, where a corner of the image has w ≤ 0,
   * behind the viewer.
   *
   * The Wayland context only. A GPU interpolates texture coordinates in
   * perspective; XRender on glamor divides at the corners and folds the
   * image along its diagonal, and CoreGraphics and Direct2D draw an image
   * through an affine matrix alone. Test for it with `'drawImageProjected'
   * in ctx`, and tile where it is absent.
   */
  drawImageProjected?(image: unknown, matrix: readonly number[]): boolean;
  createLinearGradient(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): CanvasGradientLike;
  createImageData(width: number, height: number): ImageDataLike;
  /** Raw pixels, straight RGBA, written transform- and clip-free — the
   * canvas contract (docs/elements.md "<canvas>"). */
  putImageData(data: ImageDataLike, x: number, y: number): void;
  /**
   * The pixels of a rectangle, read now, straight RGBA like `getImageData`'s
   * — where `getImageData` delivers a tick later, on every backend. Only on
   * a context over a bitmap in this process (the Cocoa backend's), so a
   * caller that needs the bytes at once asks for it first.
   */
  readPixels?(
    x: number,
    y: number,
    width: number,
    height: number,
  ): { data: Uint8ClampedArray; width: number; height: number };
}

/**
 * What `paintCachePlan` answers with: draw this node's content once into a
 * surface under `key`, and composite that until the key changes
 * (docs/extending.md "Drawing once instead of every frame").
 */
export interface PaintCachePlan {
  /** Identity: the same key must mean the same pixels. Name every input
   * `paintCached` reads. */
  key: string;
  /** Where the surface goes, in device pixels — window coordinates. */
  x: number;
  y: number;
  /** Its size, in device pixels. */
  width: number;
  height: number;
  /** `'argb32'` (the default), or `'a8'` for coverage tinted at composite
   * time — one rendered copy per key serves every ink. */
  format?: 'argb32' | 'a8';
  /** The colour an `'a8'` surface is painted through. */
  tint?: string;
}

/**
 * CSS's `matrix(a, b, c, d, e, f)`: a point (x, y) goes to
 * (a·x + c·y + e, b·x + d·y + f), with `e` and `f` in device pixels.
 */
export type SpriteMatrix = [number, number, number, number, number, number];

/**
 * CSS's `matrix3d()`: sixteen numbers, column by column, a point
 * (x, y, z, 1) going to the first three rows over the fourth — a turn out
 * of the plane and the perspective it is seen in, about the sprite's
 * `origin`. Its translation (the 13th to 15th) is in device pixels, and so
 * is the distance its perspective row divides by. A presenter lifts a
 * sprite with one only where none of its corners is behind the viewer, at
 * rest or in any keyframe, and where its bridge takes one.
 */
// prettier-ignore
export type SpriteMatrix3D = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

/** A cubic-bezier's control points `[x1, y1, x2, y2]`, `x1` and `x2` in
 *  0..1, or one of Core Animation's curve names. */
export type SpriteTiming = [number, number, number, number] | string;

/** A colour as a sprite's shadows take it: straight sRGB, red, green, blue
 *  and alpha each 0 to 1. */
export type SpriteColor = [number, number, number, number];

/**
 * A shadow a part casts, as CSS's outer `box-shadow` casts one: the shape of
 * `rect` with `radius` corners, `x` and `y` away, blurred by `blur` — CSS's
 * blur radius, a Gaussian of half of it — in `color`. Device pixels, window
 * coordinates, untransformed like the part's `rect`. A spread is the
 * element's to fold into `rect` and `radius`, as CSS spells it out.
 */
export interface SpriteShadow {
  rect: Rect;
  /** The radius of `rect`'s corners: a circular arc at each of the four. 0
   * when left out. */
  radius?: number;
  /** 0 when left out. */
  x?: number;
  y?: number;
  /** 0 when left out: a hard shadow. */
  blur?: number;
  color: SpriteColor;
}

/**
 * An animation the render server runs on a sprite: keyframes for one
 * property, played as CSS plays an animation's iterations.
 */
export interface SpriteAnimation {
  /** The element's own name for this run, which `spriteAnimationEnded`
   * reports. An animation is attached once per id: to change one, give it
   * a new id. */
  id: string;
  /** The layer's opacity or transform, or one of its shadows' blur, colour
   * or offset (`shadow`). */
  property:
    'opacity' | 'transform' | 'shadowBlur' | 'shadowColor' | 'shadowOffset';
  /** Which of the part's `shadows` a shadow's animation is of; 0 when left
   * out. */
  shadow?: number;
  /** At least two: opacities, or matrices for a transform — sampled densely
   * where the element interpolates in a way the render server would not.
   * A transform's may be `matrix3d`s, in any mix with `matrix`es. A
   * shadow's are blurs and `[x, y]` offsets in device pixels, or colours. */
  values:
    | number[]
    | (SpriteMatrix | SpriteMatrix3D)[]
    | SpriteColor[]
    | [number, number][];
  /** One per value, 0 to 1, never decreasing; evenly spaced when left out. */
  keyTimes?: number[];
  /** One curve per segment, so one fewer than `values`; linear when left
   * out. */
  timings?: SpriteTiming[];
  /** Milliseconds, one iteration. */
  duration: number;
  /** Milliseconds from the frame that asks: ahead, or — negative — already
   * that far in. Read when the animation is attached and not after. */
  delay?: number;
  /** Iterations, `Infinity` for a loop; one when left out. */
  repeat?: number;
  /** Each iteration turns round at its end, as `alternate` does. */
  autoreverse?: boolean;
  /** The last value stays on screen after the end. */
  hold?: boolean;
}

/**
 * A part of an element's drawing a presenter may put on a layer of its own
 * — what `sprites()` answers with (docs/extending.md "Parts of your drawing
 * on layers of their own").
 */
export interface Sprite {
  /** The same across frames for the same part. */
  key: string;
  /** Its box, untransformed: device pixels, window coordinates, like
   * `abs`. */
  rect: Rect;
  /** What it draws, untransformed, when that is more than `rect`. */
  reach?: Rect;
  /** Where it shows, when the element clips it: device pixels, window
   * coordinates. Its layer is cut to the rect, and so it is to the clip of
   * every ancestor with square corners (a rounded one has to hold all of
   * it). */
  clip?: Rect;
  /** The radius of `clip`'s corners, in device pixels: a circular arc at
   * each of the four, as a card with a `borderRadius` cuts what it holds.
   * 0 when left out. A clipping ancestor with square corners that would
   * cut the clip again keeps the part with its element, since one box
   * cannot take both. */
  clipRadius?: number;
  /** Draws the part where it is in the window, as `paint` would, but at
   * opacity 1 and untransformed — and without the parts lifted inside it
   * (`parent`), whose keys the presenter hands it as `children`. A part
   * with `contents` has none. */
  paint?(ctx: Context2D, children?: ReadonlySet<string>): void;
  /** The key of another of the element's parts this one is inside, earlier
   * in the list: its layer goes in that part's layer, fading, turning and
   * cut with it, and is lifted only with it, and only where everywhere it
   * can be is inside that part's raster. Its `rect`, `origin` and `clip`
   * are the window's, with its parent untransformed. */
  parent?: string;
  /**
   * A source that shows itself on the part's layer instead of a paint — a
   * `VideoFrames` sink, whose every push reaches the layer with no frame of
   * the window's own. `rect` is the picture, on whole pixels; a presenter
   * that cannot show the source declines the part, and the element draws
   * the current frame itself (docs/extending.md).
   */
  contents?: VideoFrames | LayerSurface;
  /**
   * What the part casts, the first on top, as CSS lists them: a part with
   * shadows, and no `paint` or `contents`, is its shadows alone, which the
   * presenter draws on the GPU — a glow its element would blur a pixel at a
   * time — and runs their animations. None of them falls inside `rect`,
   * with `rectRadius` corners, as an outer shadow is never drawn under the
   * box that casts it; where they reach is worked out from them, through
   * every keyframe, so `reach` need not say.
   */
  shadows?: SpriteShadow[];
  /** The radius of `rect`'s corners, in device pixels, where its `shadows`
   * stop. 0 when left out. */
  rectRadius?: number;
  /** Compared with `===` from frame to frame; a change paints the part
   * again. Left out, it is painted once. */
  version?: unknown;
  /** What the layer shows when no animation runs on it; 1 when left out. */
  opacity?: number;
  /** …and the transform, about `origin`; the identity when left out. */
  transform?: SpriteMatrix | SpriteMatrix3D;
  /** Device pixels, window coordinates; `rect`'s centre when left out. */
  origin?: { x: number; y: number };
  animations?: SpriteAnimation[];
}

/** How an axis is bounded when layout asks an element for its size.
 * `'exactly'` — the style decided this axis; `'at-most'` — that many pixels
 * are on offer; `'unconstrained'` — nothing bounds it. */
export type MeasureMode = 'exactly' | 'at-most' | 'unconstrained';

/** The question `measureContent` answers. */
export interface MeasureConstraints {
  /** Pixels on offer across, per `widthMode`. `Infinity` when unbounded, so
   * `Math.min(preferred, width)` is right in every mode. */
  width: number;
  /** Pixels on offer down, per `heightMode`. `Infinity` when unbounded. */
  height: number;
  widthMode: MeasureMode;
  heightMode: MeasureMode;
}

/** What `measureContent` answers with. */
export interface MeasuredSize {
  width: number;
  height: number;
}

/**
 * A resolved text style — the base style `app.fonts.layout` takes, which is
 * ntk's vocabulary rather than the style vocabulary: `family` for
 * `fontFamily`, `variations` for `fontVariationSettings`.
 */
export interface TextStyle {
  /** A CSS-style family list, as `fontFamily` is written. */
  family: string;
  size: number;
  weight: FontWeight;
  style: FontStyle;
  /** A variable font's axes, `{ wght: 460 }` — undefined unless a style or
   * the cascade above it named one. */
  variations: Record<string, number> | undefined;
  textRendering: TextRendering | undefined;
  color: string;
  /** `letterSpacing`, in device pixels like `size` — undefined unless a
   * style or the cascade above it named one. */
  letterSpacing: number | undefined;
  /** The OpenType features `fontVariantNumeric` and `fontFeatureSettings`
   * resolve to, tag → 1 on, 0 off or an alternate — undefined unless either
   * was named. The same object for the same pair of values. */
  features: Readonly<Record<string, number>> | undefined;
}

/**
 * What an element holding text tells an assistive technology
 * (`a11yTextState`). Offsets are **code points**, counted the way
 * `Array.from(value).length` counts, and index `value` — the string the
 * element *draws*, an open composition included.
 */
export interface A11yTextState {
  /** The text as drawn. */
  value: string;
  /** Where the caret is. Defaults to `selectionEnd`. */
  caret?: number;
  /** The selected range; equal offsets mean a bare caret. Default 0. */
  selectionStart?: number;
  selectionEnd?: number;
  /** Whether this is text the user edits — an editor rather than a viewer.
   * Sets the EDITABLE state and, with `a11yReplaceText`, the AT-SPI
   * EditableText interface. */
  editable?: boolean;
  /** One line or many. Left unsaid, neither state is claimed rather than
   * guessed from the current value. */
  multiline?: boolean;
  /** The part of `value` that is an open composition — a dead key, a
   * half-typed Compose sequence — so a reader can tell it from the
   * character it commits. `offset` is where it starts in `value`. */
  preedit?: { offset: number; text: string } | null;
}

/**
 * One thing an element drew, as an assistive technology should meet it
 * (`a11yScene`). Everything but `id` and `rect` is optional, and what is
 * left out is simply not claimed.
 */
export interface A11ySceneItem {
  /** This item's name for the whole time it is on screen. Identity is
   * matched on it frame to frame, so a fresh id per frame is a child that
   * is destroyed and recreated under every screen reader holding it. */
  id: string;
  /** Where it is drawn, in the owning window's coordinates — the same
   * space as `abs`, which is device pixels; a mouse event's `x`/`y` are
   * logical, `scale` apart (docs/scale.md). Where AT focus draws and what
   * a magnifier follows. */
  rect: Rect;
  /** The ARIA role it plays. `'group'` when it says none, which is
   * audible and promises nothing. A role that promises activation
   * (`button`, `option`, `treeitem`, …) gives it an AT-SPI action, and so
   * does the element implementing `a11ySceneAction`. */
  role?: string;
  /** What a screen reader says. Anything unnamed is announced as having no
   * accessible name, which is the defect being loud rather than hidden. */
  name?: string;
  description?: string;
  /** Whether an AT may put its focus here. Default true. */
  focusable?: boolean;
  states?: {
    selected?: boolean;
    checked?: boolean | 'mixed';
    expanded?: boolean;
    disabled?: boolean;
    busy?: boolean;
    /** The element's own keyboard cursor — the item arrow keys would act
     * on. Element-internal focus never reaches the window's focus manager,
     * so this is the only way it is reported. */
    focused?: boolean;
  };
  /** Anything else this item would carry as an element: `aria-level`,
   * `aria-posinset`/`aria-setsize` (Orca's "3 of 7"), `aria-valuenow`,
   * `aria-keyshortcuts`, `aria-hidden`. Read exactly as they are on a
   * `<box>`; the fields above win where they overlap. */
  props?: Record<string, unknown>;
  /** A scene with structure — series and points, groups and nodes. Ids are
   * matched within their parent, so they only have to be unique there. */
  children?: A11ySceneItem[];
}

/** What an assistive technology asks an element to do with one of the
 * things it drew. */
export type A11ySceneAction = 'activate' | 'focus' | 'scroll';

/**
 * The `measureContent` body for content with a natural size and an aspect
 * ratio to keep — `<image>` and `<svg>` are written on it:
 *
 * ```js
 * measureContent(constraints) {
 *   return intrinsicSize({ width: 320, height: 200 }, constraints);
 * }
 * ```
 */
export declare function intrinsicSize(
  natural: MeasuredSize,
  constraints: MeasureConstraints,
): MeasuredSize;

/**
 * How long a caret stays in each of its two states, in milliseconds — what
 * `<textinput>` blinks at. An element that draws its own caret uses this
 * rather than a number of its own, so two carets on one screen are in step.
 */
export declare const CARET_BLINK_MS: number;

export declare class Node {
  constructor(
    kind: string,
    props: Record<string, unknown>,
    app: NtkApp,
    options?: { yoga?: boolean },
  );

  /** Element name. Must equal the name it was registered under. */
  readonly kind: string;
  /** The current props. Replaced wholesale by `applyProps`. */
  readonly props: Record<string, unknown>;
  /** The ntk connection this tree renders through. */
  readonly app: NtkApp;
  readonly parent: Node | null;
  readonly children: Node[];
  /** The owning `<window>` node, once attached. */
  readonly root: Node | null;
  readonly destroyed: boolean;
  /** Position and size within the owning window, valid after layout. In
   * device pixels, like everything painted (docs/scale.md). */
  readonly abs: Rect;
  /**
   * Device pixels per logical pixel for this node's connection — resolved
   * once by `createRoot` (docs/scale.md) and constant for the node's life.
   * `this.style`, `this.abs` and `contentBox()` are already device pixels;
   * a synthetic event's `x`/`y` are logical. This is for what never passes
   * through a style — a paint constant such as a caret's width, or an
   * event coordinate on its way to a comparison with `abs`. `1` on an
   * ordinary display, `2` on a retina panel.
   */
  readonly scale: number;
  /** `abs` inset by the border and the padding — where the content goes,
   * and where every built-in draws. The insets come off the layout, which
   * is where percentages and the per-side overrides have already been
   * resolved, so this is not arithmetic to redo from `style`. */
  contentBox(): Rect;
  /** The text style this node resolves to, in the shape `app.fonts.layout`
   * takes: the style's font properties over what the palette says text
   * with none of its own is set in. An element that draws text inherits
   * exactly what `<text>` inherits by asking. */
  resolvedTextStyle(): TextStyle;
  /** A colour from this node's style as one a context can paint: the value
   * itself, or — for `currentColor` — the node's ink, the colour
   * `resolvedTextStyle()` resolves. Everything core paints from a style
   * colour asks here; an element painting one of its own should too. */
  resolveColor<T>(value: T): T | string;
  /** The flattened `style` prop with the active state blocks overlaid.
   * Everything that paints or lays out reads this, never `props`. */
  readonly style: Style;
  /** The nearest `theme` at or above this node. */
  readonly theme: Record<string, unknown> | null;
  /** Which way this node reads, resolved — `'ltr'` or `'rtl'`, never
   * `'inherit'`. Yoga has already mirrored the boxes, so this is for what an
   * element draws *inside* one: which side a mark sits on, which way a
   * chevron points, what a pointer coordinate means. */
  readonly direction: 'ltr' | 'rtl';
  /** Style names this element owns as its own semantics. Registered
   * elements declare these to `registerElement` instead of overriding. */
  readonly semanticNames: ReadonlySet<string>;
  /** Prop names whose damage this element's own `applyProps` claims, and
   * which `paintChanged` therefore does not damage the whole node for.
   * Empty unless declared — registered elements declare theirs to
   * `registerElement`, so the common case needs no subclass. */
  readonly selfDamagedProps: ReadonlySet<string>;

  // --- the text this element answers for (docs/extending.md) ---------------
  //
  // Four questions in one index space and one coordinate space: characters
  // are **code points**, rectangles are in the owning window's coordinates —
  // the same ones `abs` and `contentBox()` use, which are device pixels; a
  // mouse event's `x`/`y` are the logical ones, `scale` apart. An element
  // that answers them can be selected across by a `selectable` ancestor
  // with no registration of any kind.

  /** This element's text, or null when it has none. The default. */
  textContent(): string | null;
  /** The character boundary nearest a point. Clamps to the ends. */
  textIndexAt(x: number, y: number): number;
  /** Where a caret at this index stands — a zero-width rect from the top of
   * the glyphs to the bottom of them. */
  textCaretRect(index: number): Rect | null;
  /** The bands a highlight over `[start, end)` fills: one per line, and one
   * per direction run within a line — a range that crosses from Latin into
   * Arabic is two stretches of pixels, not the span between them. */
  textRangeRects(start: number, end: number): Rect[];
  /** The part of this element's text the document selection covers, or
   * null. An element that paints its own text fills `textRangeRects` with
   * `selectionColor` under the glyphs while this is set; that is the whole
   * contract for taking part in a selection. */
  readonly selectionRange: { start: number; end: number } | null;
  /** What to fill those rectangles with while `selectionRange` is set. */
  readonly selectionColor: string | null;
  /** An element with a selection of its own — an editor. A `selectable`
   * document around it skips its subtree whole and leaves its presses
   * alone. `<textinput>` sets it. */
  hasOwnSelection: boolean;

  // --- being a selection surface -------------------------------------------
  //
  // The base class implements these for every node, which is what lets a
  // registered element be passed anywhere a `DrawnNode` is taken — the
  // interface in `types/nodes.d.ts` lists them, so leaving them out here
  // made a subclass stop being one.

  /** The selection this element owns, or null when it is not `selectable`.
   * A snapshot: read it again after a change. */
  readonly textSelection: TextSelectionSnapshot | null;
  /** Select everything in this surface, and take PRIMARY with it. */
  selectAll(): this;
  /** Drop the selection. PRIMARY is left where it is: the text stays
   * pasteable, which is what every other X client does. */
  clearSelection(): this;
  /** What a copy would put on the clipboard. */
  selectedText(): string;
  /** Set both ends by hand. `setSelection(null)` clears. */
  setSelection(anchor: TextPosition | null, focus?: TextPosition | null): this;

  /** Draw. A subclass calls `super.paint(ctx)` first, for the background,
   * border and clip, then draws inside `this.abs`. */
  paint(ctx: Context2D): void;
  /**
   * Draw between the background and the children — where every built-in
   * draws, and the seam to override rather than `paint`: `paint` draws the
   * background, then this, then the children, the border and the focus
   * ring, and a scroller's bars, and an element that overrides `paint`
   * has to keep all of that in the right order itself. Draws inside
   * `contentBox()`; the clip is already set. The default draws nothing.
   */
  paintContent(ctx: Context2D): void;
  /**
   * The paint-cache protocol, with `paintCached`: implement both or
   * neither. Answer a plan to have this frame's content drawn once into a
   * surface under `plan.key` and composited from it until the key changes,
   * or `null` to opt out this frame — the right answer whenever the paint
   * depends on something the key cannot see (a caret, a hover, anything
   * animating). The key is the whole correctness surface.
   */
  paintCachePlan?(ctx: Context2D): PaintCachePlan | null;
  /**
   * Draw the content the plan named, at the **origin of `box`** — surface
   * coordinates, not `this.abs`. `ink` is the colour a mono drawing (one
   * that asked for `'a8'`) must paint in: white where the surface is
   * coverage and the tint arrives at composite time, the tint itself on a
   * backend without coverage surfaces. A multi-colour drawing ignores it.
   * `paintDamage()` is null in here: a cached copy is drawn whole.
   */
  paintCached?(ctx: Context2D, box: Rect, ink?: string): void;
  /**
   * The rect this element writes opaque pixels over on every paint — in
   * window coordinates like `abs`, whole pixels — or `null`, the default,
   * which promises nothing.
   *
   * A pass that lies inside it is painted without the fills that would be
   * under it: the window's background, this node's own and every
   * ancestor's. That is what an element with a retained surface it draws
   * whole — a terminal, a media frame, a chart — answers with, and it then
   * claims its damage as a **rect inside the answer** rather than as the
   * node, which is inflated by a pixel of slop and so never covered. The
   * promise is the element's to keep: every pixel, alpha one, on every
   * paint, whatever the props. A translucent element answers `null`.
   */
  opaqueRect(): Rect | null;
  /**
   * What this element draws that stays put in the viewport of the scroll
   * pane it is in while the pane scrolls — a document's fixed background, a
   * `position: fixed` header — as rects in window coordinates, device
   * pixels, or null, the default, for drawing that moves with the content.
   * A scroll of that pane that blits repaints them where they are and where
   * the copy dragged their image; one that covers most of the viewport
   * makes the scroll a repaint. Only the nearest scroll pane asks. Read on
   * each scroll the pane blits, after layout.
   */
  viewportFixedRects(): Rect[] | null;
  /**
   * What this element draws under the viewport of the scroll pane it is in
   * moved by (dx, dy) device pixels, and what the viewport shows is to stay
   * where it is on screen: the pane's offsets move by as much, in the
   * layout pass running now, after it measures what it holds and before it
   * places it (CSS Scroll Anchoring 1) — a document laid out again at
   * another width, whose text above the fold broke into more lines or
   * fewer. Asked of the nearest scroll pane; shifts in one pass add up.
   * Ask from the layout pass (`measureContent`); asked outside one, the
   * shift waits for the next and asks for it. A `scrollTo` made since the
   * last pass drops it, a `scrollIntoView` lands after it, and the result
   * is clamped as any scroll. Returns whether a pane took it.
   */
  anchorScrollBy(dx: number, dy: number): boolean;
  /**
   * How far this element's own drawing reaches past its box, in device
   * pixels on every side — 0, the default, for an element that stays inside
   * it. Core claims and culls the element by its box grown by this, as it
   * does for an outline or a shadow; an element that paints past its box
   * without saying so leaves the old ink's edge behind when it changes. Read
   * when the cached paint bounds are rebuilt: answer a bound for anything
   * the element may draw, not for what it drew last.
   */
  paintOverhang(): number;
  /**
   * The rect this paint pass is repainting, or null when it is repainting
   * the whole window — and null outside a paint, which means the same
   * thing: nothing is bounding you, so draw everything.
   *
   * An element whose node is one node never needs it; being painted at all
   * means it is inside the pass. An element that draws a **scene** into one
   * node culls against it the way core culls the tree, instead of redrawing
   * the scene into a clip that throws most of it away. Core counts a pixel
   * short of the rect as inside it, for the antialiasing that inks just
   * past a shape's bounds. Window coordinates, the same space as `abs`;
   * read-only.
   */
  paintDamage(): Rect | null;
  /**
   * The parts of this element's drawing a presenter may put on layers of
   * their own, and animate there in the render server — or null, the
   * default. Asked every frame, after layout and before the damage is
   * taken, by the macOS surface presenter's layer promotion and by nothing
   * else: on X11, on Wayland and wherever a frame's scene refuses a part,
   * the element draws everything, as it would without this.
   */
  sprites(): Sprite[] | null;
  /**
   * The keys of this element's sprites that are on layers of their own now.
   * Called in the frame that changes the set, before it paints; `paint`
   * leaves a lifted part out from then on, and draws again one the set no
   * longer holds.
   */
  spritesLifted(keys: ReadonlySet<string>): void;
  /** The render server is done with animation `id` on sprite `key`: it ran
   * out (`finished`), or it was taken off with its layer. */
  spriteAnimationEnded(key: string, id: string, finished: boolean): void;
  /** Ask for the frame in which `sprites()` is asked again, when the parts
   * changed and nothing the element draws did. A no-op where nothing asks. */
  spritesChanged(): void;
  /**
   * "The pixels in `rect` moved by (dx, dy); the rest of it is new" — for an
   * element with a viewport of its own, whose pan is a scroll in every way
   * but the bookkeeping.
   *
   * Claims `rect`, and arms the frame to blit the surviving band inside the
   * backing store instead — after which the claim is narrowed to the band
   * the shift exposed, which is what `paintDamage()` hands the paint. The
   * element draws the strip and nothing else, without asking whether the
   * blit happened.
   *
   * `dx`/`dy` are how far the **pixels** moved, the sense `Surface.copyWithin`
   * uses rather than a scroll offset's, and whole. `rect` is in window
   * coordinates and inside this node. The return says whether the frame is
   * still a blit candidate; the gates that matter close at frame time, and
   * every one of them falls back to repainting `rect`.
   *
   * `riders` are other nodes whose pixels in `rect` are part of what moves —
   * a layer of widgets the element lays out over its own drawing and pans
   * with it. Each is to move by exactly (dx, dy) in this frame's layout pass
   * and change nothing else; then it does not decline the blit, and only
   * what it leaves or reaches outside `rect` is repainted, so keep what it
   * can paint inside the element (a box that clips it). Anything else it
   * does is claimed as usual, which declines the blit.
   *
   * `pinned` is the other way round: furniture inside `rect` that stays put
   * while everything around it moves — a minimap, zoom controls — as rects
   * in the same coordinates. The copy drags a stale image of each along, so
   * the frame repaints the pinned rect and that image on every pan frame,
   * changed or not; a claim inside a pinned rect, or a node that lies inside
   * one, leaves the blit standing. Pin furniture in a corner rather than
   * carving it out of `rect`: what shifts is one rectangle, so a carved
   * corner takes the rows beside it too.
   */
  scrollContents(
    rect: Rect,
    dx: number,
    dy: number,
    riders?: Iterable<Node> | null,
    pinned?: Iterable<Rect> | null,
  ): boolean;
  /**
   * Did anything this node draws change? True damages the whole node, false
   * contributes no damage at all, and the default answers true for any prop
   * that is not identical to the one it replaced — conservative, because a
   * wrong "no" is a stale pixel nothing comes back to fix.
   *
   * Overridden by an element that claims its own damage and can say so only
   * by looking at the values; an element that can say so by *name* declares
   * `selfDamagedProps` instead. Either way, call `super.paintChanged` for
   * everything the element does not know about — `style` is compared by the
   * caller and is never yours to excuse.
   */
  paintChanged(
    nextProps: Record<string, unknown>,
    prevProps: Record<string, unknown>,
  ): boolean;
  /**
   * Implemented by an element whose size comes from its content — a gauge, a
   * chart, a terminal, an editor. Called during layout whenever the box's
   * size is the element's to give, and by the content-floor pass behind
   * `minWidth: 'auto'` with `{ width: 0, widthMode: 'at-most' }`, whose
   * answer is the smallest size the content can be drawn at.
   *
   * Must be a **method on the class**: the base constructor is what wires it
   * to layout. An element that implements it may not have children, and it
   * has to answer from what it can read at any time (props, loaded data) —
   * never from `this.abs`, which is the result of the layout doing the
   * asking. Call `invalidateMeasure()` when the answer would change.
   */
  measureContent?(constraints: MeasureConstraints): MeasuredSize;
  /** The inputs to `measureContent` changed — a prop it reads, data that
   * arrived — so the next layout has to ask again. `reason` joins the closed
   * set the diagnostics print.
   *
   * The element is repainted whole unless `claim` is `false`: then only a
   * move or resize of its box is claimed for it, and what changed inside
   * is the element's to claim with `invalidate(false, rect)` — from
   * `measureContent` during the layout pass (in `this.abs` coordinates as
   * they stand then; the claim follows the node if the pass moves it), or
   * before the frame. */
  invalidateMeasure(reason?: string, options?: { claim?: boolean }): void;
  /**
   * The element's own behaviour for a key, run **after** the application's
   * `onKeyDown` handlers and not at all if one of them called
   * `preventDefault()` — the ordering that lets an app veto or extend an
   * interactive element without knowing how it is built.
   *
   * Tab arrives here like any other key. Consuming it — an editor that
   * indents — means calling `ev.preventDefault()`, which suppresses the
   * default action left after this one: the focus cycle. An element that
   * takes Tab owes the user a way back out; see docs/extending.md.
   */
  defaultKeyDown?(ev: KeyboardEvent): void;
  /**
   * Text the user is still typing: a dead key waiting for its letter, or a
   * Compose sequence half entered. `ev.type` is `compositionStart`,
   * `compositionUpdate` or `compositionEnd`, and `ev.data` is what to show
   * — or, at the end, the text that was committed.
   *
   * An element that implements this shows the preedit at its caret and
   * inserts only what the end carries; the keys that made it never reach
   * `defaultKeyDown`. See docs/extending.md.
   */
  defaultComposition?(ev: CompositionEvent): void;
  /**
   * The element's own behaviour for a press, after `onMouseDown` handlers:
   * placing a caret, grabbing a scrollbar thumb, arming a drag.
   *
   * The base class implements this (and the two below, and `defaultKeyDown`)
   * to hand the gesture to the nearest `selectable` ancestor, so a press on
   * anything inside a document reaches the selection. An element that
   * overrides it and does not call `super` is, by that alone, not part of
   * one — which is right for anything that edits, and wrong for anything
   * that only draws.
   */
  defaultMouseDown?(ev: MouseEvent): void;
  /** Pointer motion while this element holds the press — it keeps receiving
   * these wherever the pointer goes, as `onMouseMove` does not. */
  defaultMouseDrag?(ev: MouseEvent): void;
  /** The press this element received has been released. */
  defaultMouseUp?(ev: MouseEvent): void;
  /**
   * Plain pointer motion over this element, with no button down — the hook
   * for an element that paints its own hover state, a scene where the node
   * or handle under the pointer lights up.
   *
   * The element under the pointer gets it, so the first one after the
   * pointer arrives is also the enter. Not delivered while a pointer
   * capture is in force: that motion belongs to the gesture, and
   * `defaultMouseDrag` is where it goes.
   */
  defaultMouseMove?(ev: MouseEvent): void;
  /** The pointer left this element — clear what `defaultMouseMove` lit. A
   * node that unmounts while hovered is *forgotten* rather than left, the
   * way focus is, so a subtree torn down under the pointer never sees it. */
  defaultMouseLeave?(ev: MouseEvent): void;
  /**
   * The wheel over this element, before the scroll chain gets it: a pane
   * whose wheel is a zoom about the pointer rather than a scroll, which
   * needs `ev.x`/`ev.y` and the modifiers as much as the deltas.
   *
   * `ev.preventDefault()` consumes it, and the chain then never runs — the
   * answer for a gesture that is handled whether or not anything moved. An
   * element whose wheel really is a scroll implements `canScroll`/`scrollBy`
   * instead and joins the chain. Deltas are pixels, fractional where the
   * device measured a fraction: the whole-pixel rule is the chain's.
   */
  defaultWheel?(ev: WheelEvent): void;
  /** Right-click, after `onContextMenu` handlers: open the element's own
   * menu. Separate from the press so suppressing the menu does not also
   * give up the caret placement `defaultMouseDown` did. */
  defaultContextMenu?(ev: MouseEvent): void;
  /** This element became the focused node, or its window regained the X
   * focus while it was: start a caret blinking, arm an IME. No event —
   * focus is a state, and `onFocus` is where the app hears about it. */
  defaultFocus?(): void;
  /** Focus left, or the window lost it: stop whatever `defaultFocus`
   * started. A node that unmounts while focused is *forgotten* rather than
   * blurred, so anything with a lifetime — a blink timer — is released in
   * `destroySubtree` as well, the way `<textinput>` does. */
  defaultBlur?(): void;
  /** Whether this element is a tab stop and a focus target with nothing in
   * the props saying so — `<textinput>` is, a `<box>` with something to
   * scroll is. `focusable`/`tabIndex` props override it either way. An
   * element with default actions for keys has to set this, or nothing will
   * ever focus it. */
  focusableByDefault?: boolean;
  /** Whether dead keys and Compose run while this element has focus.
   * Defaults to on. Set it false for an element that forwards raw key
   * events to something with an input method of its own — `<foreign>` does,
   * and composing on this side would swallow the dead key on its way to the
   * embedded client. */
  composes?: boolean;
  /** The cursor to show over this element when nothing in the style says
   * otherwise — `'text'` for something editable. A `cursor` style wins. */
  defaultCursor?: Cursor;
  /**
   * The cursor for a point inside this element, for one that draws parts
   * only it can tell apart — a link in a document, a handle in a graph, the
   * text in an editor. Asked on every motion over it, with the pointer in
   * device pixels, the unit `abs` is in. Null says nothing in particular is
   * there, and `defaultCursor` answers. A `cursor` style still wins, and a
   * capture holding the pointer freezes the cursor with the rest of hover,
   * unless the element has `capturedCursorAt`.
   *
   * A picture in place of a name is shown where the backend can show one,
   * and its `fallback` elsewhere. Return the same object for the same
   * picture: it is what the native cursor is cached by.
   */
  cursorAt?(x: number, y: number): Cursor | null;
  /**
   * `cursorAt` for while this element holds the pointer capture, asked on
   * every motion of the gesture wherever the pointer is. An element without
   * it keeps the cursor the gesture began with.
   */
  capturedCursorAt?(x: number, y: number): Cursor | null;
  /**
   * The answer of `cursorAt` changed with the pointer standing still: it is
   * asked again for the point the pointer was last at.
   */
  cursorChanged(): void;
  /**
   * The ARIA role this element is when the application writes none — the
   * registered-element counterpart of `<textinput>` defaulting to
   * `textbox`. A `role` prop still wins, and an unknown name warns in
   * development. Assign it in the constructor.
   */
  a11yRole?: string;
  /**
   * What text this element holds, for the AT-SPI `Text` interface and the
   * test spy (docs/accessibility.md). `null` when it holds none. Implement
   * it and an editor, a viewer or a terminal is readable, navigable and
   * announced through the same paths `<textinput>` uses.
   *
   * Called several times per change, so answer from state the element
   * already holds — never a shaping pass or a copy of a buffer.
   */
  a11yTextState?(): A11yTextState | null;
  /**
   * An assistive technology moved the caret or the selection: `start` and
   * `end` are code-point offsets into the reported `value`, and the caret
   * belongs at `end`. Return false to refuse. Without it an AT can read
   * this element but not navigate it.
   */
  a11ySetSelection?(start: number, end: number): boolean;
  /**
   * An assistive technology edited the text: replace `[start, end)` with
   * `text`. Insert, delete and replace-everything all arrive here. Only an
   * element that implements this exposes AT-SPI's `EditableText`, so an
   * editor without it is read but never typed into.
   */
  a11yReplaceText?(start: number, end: number, text: string): boolean;
  /**
   * The text reported by `a11yTextState()` may have moved — an edit, a
   * caret move, a selection change, a composition. Free when no assistive
   * technology is listening, so call it from every path that changes the
   * text rather than guarding it.
   */
  notifyA11yTextChanged(): void;
  /**
   * The interactive things this element draws, as accessible children
   * (docs/extending.md). Without it a scene of any size is one accessible
   * — "Flow graph, group" — and nothing in it can be found, named or
   * activated.
   *
   * Called once per question asked about this element's children, so
   * answer from state the element already holds: no layout pass, no copy.
   */
  a11yScene?(): A11ySceneItem[];
  /**
   * An assistive technology acted on one of them: `id` is the one this
   * element gave it. Return `true` to claim the action; anything else
   * falls back to core — a synthetic click at the item's rect for
   * `activate`, focusing the element for `focus`, revealing the element
   * for `scroll` — so an element only answers what it has a better answer
   * for.
   */
  a11ySceneAction?(id: string, action: A11ySceneAction): boolean | void;
  /**
   * The scene reported by `a11yScene()` has changed — an item added or
   * removed, one selected, the keyboard cursor moved. A commit re-reads it
   * on its own, so this is for what the element does between commits: a
   * drag, an animation, its own arrow keys. Free when nothing is
   * listening.
   */
  notifyA11ySceneChanged(): void;
  /** Props changed. A subclass calls `super.applyProps(next, prev)`. */
  applyProps(
    nextProps: Record<string, unknown>,
    prevProps: Record<string, unknown>,
  ): void;
  /** Take the keyboard focus, as clicking this node would: focus moves
   * here, `onBlur` fires on whatever had it, `onFocus` here. Also pulls the
   * X input focus back to the window if the window manager gave it away.
   * Returns this node, so an element can hand it out of a method. */
  focus(): this;
  /** Give up focus, leaving the window with nothing focused. */
  blur(): this;
  /** Whether this node has the owning window's focus. */
  readonly focused: boolean;
  /** Whether focus is on this node or inside it — CSS `:focus-within`. A
   * `<popup>` counts as inside the node it hangs off in the JSX tree. */
  readonly focusWithin: boolean;
  /** Whether `node` is this node or a descendant of it (DOM `contains`). */
  contains(node: Node | null): boolean;
  /** The deepest node containing the point, or null. */
  hitTest(x: number, y: number): Node | null;
  containsPoint(x: number, y: number): boolean;
  /** Drawn, visible children in paint order. */
  paintOrder(): Node[];
  insertBefore(child: Node, beforeChild: Node | null): void;
  removeChild(child: Node): void;
  destroySubtree(): void;
  /** Ask the owning window to repaint — every node has this; the window
   * node is where it lands. `damage` is what changed: pass `this`, or a
   * rect when you know a tighter one, because an invalidation with no bound
   * repaints the whole window. `reason` joins the closed set the
   * diagnostics print (docs/debugging.md). */
  invalidate(
    layout?: boolean,
    damage?: Node | Rect | null,
    reason?: string,
  ): void;
  getClientRects(): Rect[];
  /** React Native's measure contract — position in the parent, size, then
   * position in the window — which DevTools' style editor calls to draw
   * the box model. Calls back with nothing for a node with no laid-out
   * rect. */
  measure(
    callback: (
      x?: number,
      y?: number,
      width?: number,
      height?: number,
      left?: number,
      top?: number,
    ) => void,
  ): void;
}

/**
 * Scrolling as a mixin: `class Pane extends Scrollable(Node)` gives a
 * registered element the same `overflow: 'scroll'` behaviour `<box>` and
 * `<window>` have — wheel, keys, bars, and the AT-SPI scroll-pane role.
 *
 * An element whose content is **painted rather than laid out** overrides
 * `measureScrollContent`; everything else follows from the numbers it
 * returns. See docs/extending.md.
 */
export declare function Scrollable<T extends typeof Node>(
  Base: T,
): T & {
  new (...args: any[]): {
    scrollX: number;
    scrollY: number;
    contentWidth: number;
    contentHeight: number;
    isScroller(): boolean;
    scrollTo(to: number | { x?: number; y?: number }): void;
    scrollBy(by: number | { x?: number; y?: number }): void;
    /** Chain membership: has this node room to move on the axis the delta
     * names? The wheel asks it before scrolling this node rather than the
     * next one out. */
    canScroll(dx: number, dy: number): boolean;
    /** How far the content reaches. The default walks the children;
     * override it when the content is pixels this element paints. */
    measureScrollContent(): { width: number; height: number };
    scrollIntoView(node: Node): void;
  };
};

export declare class BoxNode extends Node {
  constructor(props: Record<string, unknown>, app: NtkApp);
}

export declare class TextNode extends Node {}
export declare class ImageNode extends Node {}
export declare class CanvasNode extends Node {}
export declare class TextInputNode extends Node {}
export declare class TextAreaNode extends TextInputNode {}
export declare class WindowNode extends Node {}
export declare class PopupNode extends WindowNode {}
/** The precedents for an element owning a real child X window — a surface of
 * its own, and one holding somebody else's window. */
export declare class GlAreaNode extends Node {
  /**
   * `true`: the pointer over the surface is dispatched through the owning
   * window's event manager, at this node, on this backend. So an element
   * built on `<glarea>` must not listen for the pointer on `node.window` —
   * on X11 that selects the event on the surface's own window, and X then
   * delivers it there instead of to the tree. Readable without rendering,
   * as `GlAreaNode.prototype.forwardsPointer`; absent on a core that does
   * not deliver it.
   */
  readonly forwardsPointer: true;
}
export declare class ForeignNode extends Node {}
