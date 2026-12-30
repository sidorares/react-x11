/**
 * The `style` prop: layout (yoga), paint, text, and the three block forms —
 * pseudo-states, window size queries, transitions. See docs/styling.md.
 */

/**
 * A CSS colour string (`'#2980b9'`, `'tomato'`, `'rgba(0,0,0,.5)'`), or a
 * `$token` resolved against the nearest `theme` prop — see
 * {@link https://github.com/sidorares/react-x11/blob/master/docs/styling.md#theme-tokens Theme tokens}.
 */
export type Color = string;

/**
 * A colour in a style: any {@link Color}, or `'currentColor'` — the node's
 * ink, its own `color` or the one it inherits, followed wherever it moves.
 * See
 * {@link https://github.com/sidorares/react-x11/blob/master/docs/styling.md#currentcolor currentColor}.
 */
export type StyleColor = 'currentColor' | (string & {});

/**
 * CSS's relative units, resolved for the node they are written on, in
 * logical pixels: `em` is its own font size (on `fontSize`, the one it
 * inherits), `rem` the palette's `fontSize`, and the viewport units the
 * window it is in — the size a `'@width >= 600'` block asks about. Each is
 * resolved again when what it is relative to moves. See docs/styling.md,
 * "Lengths and shorthands".
 */
export type RelativeLength =
  `${number}${'em' | 'rem' | 'vw' | 'vh' | 'vmin' | 'vmax'}`;

/**
 * CSS's length functions over pixels and the relative units, resolved to one
 * number where the style is: `'calc(1rem + 2px)'`, `'clamp(14px, 2vw,
 * 20px)'`. A percentage takes part only alone — yoga takes one unit per
 * value — so `'calc(100% - 16px)'` is an error saying so.
 */
export type LengthFunction = `${'calc' | 'min' | 'max' | 'clamp'}(${string})`;

/**
 * A distance in logical pixels: a number, the same number written `'12px'`,
 * a relative length or a length function. The display scale turns what it
 * comes to into device pixels. CSS's other units — `ex`, `ch`, the container
 * units, print units — are an error naming the unit rather than a guess.
 */
export type Pixels = number | `${number}px` | RelativeLength | LengthFunction;

/** A yoga length: pixels, a percentage, or `'auto'`. */
export type Dimension = Pixels | `${number}%` | 'auto';

/** A yoga length that has no `auto` form. */
export type Length = Pixels | `${number}%`;

/** A border's or an outline's width: pixels, or CSS's three keywords —
 *  `'thin'` 1, `'medium'` 3, `'thick'` 5. */
export type LineWidth = Pixels | 'thin' | 'medium' | 'thick';

/**
 * CSS's one-to-four rule, as one string: `'8px 16px'` is top and bottom,
 * then right and left; `'1px 2px 3px'` is top, the sides, bottom. Typed as a
 * first value and whatever follows; the rest is checked when the style is.
 */
export type Edges<T extends string | number> = T | `${T} ${string}`;

/** A first value and a second, the second the first when left out:
 *  `gap: '4px 8px'` is a row gap and a column gap. */
export type Pair<T extends string | number> = T | `${T} ${T}`;

/**
 * A line — `border` and its sides, `outline` — as CSS writes it: a width, a
 * style and a colour in any order, each at most once, or `'none'`.
 * `'1px solid $border'`, `'2px dashed #c0392b'`. A number is the width. A
 * width left out is CSS's `'medium'`, 3px; the style is `'solid'` or
 * `'dashed'` (an outline is solid only); and a colour left out is
 * `currentColor`, unless the style names one for that side elsewhere.
 */
export type Line = number | 'none' | (string & {});

export type FlexDirection = 'row' | 'row-reverse' | 'column' | 'column-reverse';

export type Justify =
  | 'flex-start'
  | 'center'
  | 'flex-end'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';

export type Align =
  | 'auto'
  | 'flex-start'
  | 'center'
  | 'flex-end'
  | 'stretch'
  | 'baseline'
  | 'space-between'
  | 'space-around';

export type FlexWrap = 'nowrap' | 'wrap' | 'wrap-reverse';
export type PositionType = 'static' | 'relative' | 'absolute' | 'sticky';
/** `'grid'` lays the box's children out as a CSS grid — see docs/styling.md,
 *  "Grid"; `'none'` hides the box and everything in it. */
export type Display = 'flex' | 'grid' | 'none';

/**
 * A grid line, as CSS's `grid-column` / `grid-row` write it: a number
 * counting from 1 at the start or from -1 at the end, `'span 2'`, or a
 * start and an end — `'2 / 4'`, `'1 / -1'`, `'2 / span 3'`.
 */
export type GridLine =
  | number
  | 'auto'
  | `span ${number}`
  | `${number} / ${number}`
  | `${number}/${number}`
  | `${number} / span ${number}`
  | `span ${number} / ${number}`
  | `${number} / auto`
  | `auto / ${number}`
  | `auto / span ${number}`;

export type GridAutoFlow =
  | 'row'
  | 'column'
  | 'dense'
  | 'row dense'
  | 'column dense'
  | 'dense row'
  | 'dense column';

export type JustifyItems = 'flex-start' | 'center' | 'flex-end' | 'stretch';
export type JustifySelf = 'auto' | JustifyItems;
export type Overflow = 'visible' | 'hidden' | 'scroll';
export type BorderStyle = 'solid' | 'dashed';
/**
 * Where an `<image>`'s or a `<video>`'s picture goes in its content box —
 * CSS's `object-fit`, centred. `'fill'` stretches it to the box (`<image>`'s
 * default); `'contain'` fits it inside, with bars of the background
 * (`<video>`'s); `'cover'` fills the box and cuts what overflows; `'none'`
 * keeps its own size; `'scale-down'` is the smaller of `'none'` and
 * `'contain'`.
 */
export type ObjectFit = 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';
/**
 * Whether the pointer can land on a node. `'none'`: not on it nor anything
 * inside it. `'box-none'` (React Native's): not on the node itself, but on
 * its children — a press on the node's own area goes through to what is
 * behind it. The shape an overlay wants when it holds controls but must not
 * swallow the clicks between them, `<glarea>` included.
 */
export type PointerEvents = 'auto' | 'none' | 'box-none';
/** Whether a node and its subtree are drawn — see `PaintStyle.visibility`. */
export type Visibility = 'visible' | 'hidden';
export type TextAlign =
  'left' | 'right' | 'center' | 'start' | 'end' | 'justify';
export type FontStyle = 'normal' | 'italic' | 'oblique';
export type FontWeight = number | 'normal' | 'bold';

/**
 * The cursor names: every keyword CSS has for `cursor`. Any other string is
 * passed to the backend, and one it does not know shows the default.
 */
export type CursorName =
  | 'default'
  | 'auto'
  | 'none'
  | 'context-menu'
  | 'help'
  | 'pointer'
  | 'progress'
  | 'wait'
  | 'cell'
  | 'crosshair'
  | 'text'
  | 'vertical-text'
  | 'alias'
  | 'copy'
  | 'move'
  | 'no-drop'
  | 'not-allowed'
  | 'grab'
  | 'grabbing'
  | 'e-resize'
  | 'n-resize'
  | 'ne-resize'
  | 'nw-resize'
  | 's-resize'
  | 'se-resize'
  | 'sw-resize'
  | 'w-resize'
  | 'ew-resize'
  | 'ns-resize'
  | 'nesw-resize'
  | 'nwse-resize'
  | 'col-resize'
  | 'row-resize'
  | 'all-scroll'
  | 'zoom-in'
  | 'zoom-out'
  | (string & {});

/**
 * A cursor made of a picture. Keep the object for as long as the picture is
 * the same — the native cursor is cached by it — and hand over a new one to
 * change it.
 */
export interface CursorImage {
  width: number;
  height: number;
  /** Straight-alpha RGBA, `width * height * 4` bytes. */
  data: Uint8Array | Uint8ClampedArray;
  /** The pixel of the picture that is the pointer's position. */
  hotX?: number;
  hotY?: number;
  /** Picture pixels to a logical pixel: 2 for one drawn for a 2x display. */
  scale?: number;
  /** Shown where the backend cannot show a picture. `'default'` if absent. */
  fallback?: CursorName;
}

export type Cursor = CursorName | CursorImage;

/**
 * Which way the boxes under this one run — CSS's `direction`.
 *
 * `'inherit'` is the default and means "whatever is around me"; the floor
 * under the whole tree is the palette's `direction`, which is seeded from the
 * locale. Setting it mirrors this subtree: rows run the other way, and every
 * `*Start`/`*End` edge below swaps sides with it.
 */
export type Direction = 'ltr' | 'rtl' | 'inherit';

/** Everything yoga lays out. */
export interface LayoutStyle {
  width?: Dimension;
  height?: Dimension;
  minWidth?: Length;
  minHeight?: Length;
  maxWidth?: Length;
  maxHeight?: Length;
  flexDirection?: FlexDirection;
  justifyContent?: Justify;
  alignItems?: Align;
  alignSelf?: Align;
  alignContent?: Align;
  flexWrap?: FlexWrap;
  /**
   * CSS's shorthand: `flex: 1` is `flexGrow: 1, flexShrink: 1,
   * flexBasis: 0` — take this share of what is left, from a base size of
   * nothing. `'auto'` grows and shrinks from the content's own size,
   * `'none'` does neither, `'initial'` shrinks only. And CSS's long form —
   * `'1 1 0'`, `'0 0 240px'`, `'2 200px'`, `'240px'`. A longhand written
   * beside it wins.
   */
  flex?:
    | number
    | 'auto'
    | 'none'
    | 'initial'
    | `${number}`
    | Length
    | `${number} ${string}`
    | `${Length} ${number}`;
  flexGrow?: number;
  /** How eagerly this item gives up the space it has **above its content**;
   *  `1` by default, as in CSS. It never shrinks past what is inside it —
   *  say `minWidth: 0` (or an `overflow` that clips) for that. */
  flexShrink?: number;
  flexBasis?: Dimension;
  /**
   * `'relative'` (the default) and `'absolute'` move the box by its insets.
   * `'sticky'` lays it out in flow like `'relative'`, then holds it inside
   * the nearest scroll pane's edges by its insets — `top: 0` keeps a header
   * at the top of the pane until its parent scrolls away and takes it
   * along. A position registered with `registerPosition` (react-x11/host)
   * is written the same way, by name or with its options, and also lays the
   * box out in flow and then moves it. Either paints over its siblings of
   * the same `zIndex`. See docs/styling.md, "Sticky positioning" and
   * "Custom positions".
   */
  position?: import('../host.js').PositionValue;
  /**
   * A layout algorithm arranging this box's children in place of flexbox,
   * by name or written with its options — `'equal-row'`,
   * `{ name: 'masonry', columns: 3 }`. It runs inside the layout pass; the
   * box's own `gap`, `justifyContent` and `alignItems` are what it spaces
   * and aligns by. See docs/styling.md, "Custom layouts".
   */
  layout?: import('../host.js').LayoutValue;
  /** What this box tells the layout arranging it — `masonry`'s `span`. */
  layoutItem?: import('../host.js').CustomLayoutItem;
  /**
   * A `display: 'grid'` box's columns: a CSS track list — `'200px 1fr'`,
   * `'auto 1fr'`, `'repeat(auto-fill, minmax(200px, 1fr))'` — with lengths
   * in logical pixels written `px`, `%` of the grid and `fr` shares; or a
   * number, that many equal columns (`repeat(n, minmax(0, 1fr))`). A list
   * that would not lay out is an error naming it. See docs/styling.md,
   * "Grid".
   */
  gridTemplateColumns?: number | string;
  /** …its rows, the same way. */
  gridTemplateRows?: number | string;
  /** Named areas: one quoted string per row, as CSS writes them —
   *  `'"head head" "side main"'` — or an array of the rows. */
  gridTemplateAreas?: string | readonly string[];
  /** The size of a column the grid adds for an item placed past its
   *  template: a track list taken in turn, or a number — a length, here. */
  gridAutoColumns?: number | string;
  /** …and of a row, the same way. */
  gridAutoRows?: number | string;
  /** How a child with no place of its own is placed: along the rows (the
   *  default) or the columns — and `dense` to back-fill a hole. */
  gridAutoFlow?: GridAutoFlow;
  /** Where each child sits across its area when it is narrower than the
   *  area; `alignItems` is the other axis. */
  justifyItems?: JustifyItems;
  /** A grid child's columns: `2`, `'span 2'`, `'1 / -1'`. */
  gridColumn?: GridLine;
  /** …and its rows. */
  gridRow?: GridLine;
  /** The name of an area in the grid's `gridTemplateAreas`, or CSS's four
   *  lines; `gridColumn` and `gridRow` beside it win for their axis. */
  gridArea?: string | number;
  /** Where this child sits across its area; `'auto'` is the grid's
   *  `justifyItems`. */
  justifySelf?: JustifySelf;
  /** An offset from the edge — or, under sticky or a registered position,
   *  the scheme's to read: how close to the scroll pane's edge the box may
   *  come, for sticky, where a percentage is of the pane's size. The same
   *  holds for the other five. */
  top?: Dimension;
  right?: Dimension;
  bottom?: Dimension;
  left?: Dimension;
  /** CSS's `inset`: `top`, `right`, `bottom` and `left` in one, by the
   *  one-to-four rule — `inset: 0` pins all four edges. */
  inset?: Edges<Dimension>;
  /** One value for all four sides, or CSS's one-to-four rule:
   *  `'0 auto'`, `'8px 16px 4px'`. A side written beside it wins. */
  margin?: Edges<Dimension>;
  marginTop?: Dimension;
  marginRight?: Dimension;
  marginBottom?: Dimension;
  marginLeft?: Dimension;
  /** One value for all four sides, or CSS's one-to-four rule:
   *  `'8px 16px'`. A side written beside it wins, wherever it is written. */
  padding?: Edges<Length>;
  paddingTop?: Length;
  paddingRight?: Length;
  paddingBottom?: Length;
  paddingLeft?: Length;
  /**
   * The **logical** horizontal edges: the side the text starts at and the
   * side it ends at, whichever those are under the direction in force. They
   * override their physical counterparts even in LTR, the way CSS's
   * `padding-inline-start` overrides `padding-left`.
   */
  start?: Dimension;
  end?: Dimension;
  marginStart?: Dimension;
  marginEnd?: Dimension;
  paddingStart?: Length;
  paddingEnd?: Length;
  /** CSS's logical pairs: `paddingInline` is `paddingStart` then
   *  `paddingEnd`, `paddingBlock` is `paddingTop` then `paddingBottom` —
   *  one value for both, or two. */
  paddingInline?: Pair<Length>;
  paddingBlock?: Pair<Length>;
  marginInline?: Pair<Dimension>;
  marginBlock?: Pair<Dimension>;
  /** One gap for both directions, or CSS's two: `'4px 8px'` is the row gap,
   *  then the column gap. */
  gap?: Pair<Length>;
  rowGap?: Length;
  columnGap?: Length;
  aspectRatio?: number;
  display?: Display;
  overflow?: Overflow;
  /**
   * CSS's `border`: a width, a style and a colour in one —
   * `'1px solid $border'`. It sets `borderWidth`, `borderStyle` and
   * `borderColor`, and each of those written beside it wins. Layout, since
   * the width is: not legal in a state block, where `borderColor` is.
   */
  border?: Line;
  /** One side's width and colour — `borderBottom: '1px solid $border'` is a
   *  row's rule. A side's style is the box's: one `borderStyle` per box. */
  borderTop?: Line;
  borderRight?: Line;
  borderBottom?: Line;
  borderLeft?: Line;
  /** …and the logical sides, which win over the physical ones. */
  borderStart?: Line;
  borderEnd?: Line;
  /** One width for all four sides, or CSS's one-to-four rule. */
  borderWidth?: Edges<LineWidth>;
  /** Per-side widths override `borderWidth` the way `paddingTop` overrides
   *  `padding`. Layout properties: yoga sees each edge, so a 3px left bar
   *  insets content on the left only. */
  borderTopWidth?: LineWidth;
  borderRightWidth?: LineWidth;
  borderBottomWidth?: LineWidth;
  borderLeftWidth?: LineWidth;
  /** The logical sides, which win over the physical ones. */
  borderStartWidth?: LineWidth;
  borderEndWidth?: LineWidth;
  direction?: Direction;
}

/**
 * Properties that only affect painting, never geometry — the only ones a
 * `:hover`/`:focus`/`:active`/`:disabled`/`:drag-over`/`:dragging` block
 * may set, because a state block that could reflow the tree would jitter
 * on pointer move.
 */
export interface PaintStyle {
  /**
   * CSS's `background`, as much of it as a box paints: a colour, a
   * `linear-gradient(…)`, or both — `'#f5f6fa'`,
   * `'linear-gradient($accent, $accentActive) $accent'`. `'none'` takes both
   * away. A `url()` is an `<image>` here, not a background.
   */
  background?: StyleColor;
  backgroundColor?: StyleColor;
  /**
   * A gradient behind the node, in the box the layout gave it:
   * `'linear-gradient(#2b5876, #4e4376)'`, `'linear-gradient(135deg, $accent,
   * $accentActive)'`, or `'none'`.
   *
   * CSS's grammar and CSS's geometry — an angle in degrees clockwise from
   * "up", the `to bottom right` keywords, `%`/`px` stop positions — with two
   * differences: only `linear-gradient` exists (a radial or conic one is a
   * `<canvas onDraw>`), and a colour stop may be a `$token`. It paints over
   * `backgroundColor`, which is the CSS order, so a translucent gradient
   * tints the colour underneath it.
   */
  backgroundImage?: string;
  /**
   * A shadow cast outside the box:
   * `'0 2px 8px rgba(0, 0, 0, .4)'`, `'0 1px 2px #0003, 0 8px 24px $shadow'`
   * (any `$token` the theme names), or `'none'`.
   *
   * `<x> <y> [blur] [spread] [colour]` per shadow, comma-separated, painted
   * first-on-top like CSS's. The colour may be left out, which means the
   * node's own `color`. Outer shadows only — `inset` throws — and ignored on
   * `<window>`/`<popup>`, which own no pixels outside themselves.
   */
  boxShadow?: string;
  /** One colour for all four sides, or CSS's one-to-four rule:
   *  `'$border transparent'`. */
  borderColor?: StyleColor;
  /** Per-side colours fall back to `borderColor`. Paint properties, legal in
   *  state blocks like it. */
  borderTopColor?: StyleColor;
  borderRightColor?: StyleColor;
  borderBottomColor?: StyleColor;
  borderLeftColor?: StyleColor;
  /** …and the logical sides, matching `borderStartWidth`/`borderEndWidth`. */
  borderStartColor?: StyleColor;
  borderEndColor?: StyleColor;
  /** Rounds the background, the border and the child clip. Requires uniform
   *  borders — same width and colour on all four sides; a non-uniform border
   *  paints square and ignores the radius. */
  /** …in pixels, or a percentage of the box's shorter side: a corner here is
   *  a circle, so `'50%'` is a circle on a square and a pill on anything
   *  longer, where CSS would draw each corner as an ellipse. */
  borderRadius?: Pixels | `${number}%`;
  zIndex?: number;
  /**
   * The focus-ring family. Painted *outside* the border box and never seen
   * by yoga — which is why CSS grew `outline` separately from `border`, and
   * why switching one on cannot move the thing it surrounds.
   *
   * A focusable node draws one on `:focus-visible` with no styling at all;
   * these override it, and `outlineWidth: 0` opts out.
   */
  /** CSS's `outline`: a width and a colour — `'2px solid $accent'` — or
   *  `'none'`, which is `outlineWidth: 0`, the way a focusable node opts out
   *  of its ring. Drawn solid. */
  outline?: Line;
  outlineWidth?: LineWidth;
  outlineColor?: StyleColor;
  /** The gap between the border box and the ring. Default 1. */
  outlineOffset?: Pixels;
  /**
   * How opaque the node is **with everything inside it**, from 0 to 1: the
   * subtree is drawn once and composited at this alpha, so a card, its
   * border, its icon and its text fade as one. A paint property — legal in a
   * state block, and it transitions and loops. `0` draws nothing and is
   * still hit; values outside 0..1 are clamped.
   */
  opacity?: number;
  /**
   * `'hidden'` keeps the node's box and everything under it laid out exactly
   * where it would be, and does nothing else with them: nothing in the
   * subtree is drawn — no `onDraw`, no text rasterized — nothing is hit, nothing
   * takes focus, and none of it is in the accessibility tree. Switching it
   * is a repaint of the subtree's area, never a relayout, so it is the way
   * to reveal something without moving what is around it. A paint property,
   * legal in a state block; it snaps rather than transitions.
   *
   * Unlike CSS, the whole subtree goes: a descendant cannot come back with
   * `'visible'`. Ignored on a `<window>` or `<popup>` (use `hidden`), and a
   * `<popup>` hanging off a hidden node is not hidden by it. Default
   * `'visible'`.
   */
  visibility?: Visibility;
}

/**
 * Which edges of the text a `<text>`'s box is measured to.
 *
 * `'cap-alphabetic'` is CSS's `text-box-trim: trim-both` with
 * `text-box-edge: cap alphabetic`: the box becomes the capitals down to the
 * last baseline, so padding around a label is measured from the letters
 * rather than from the font's ascent and descent — and centring centres what
 * you can see. `lineHeight` is not an alternative: it scales the line box
 * and the leading still splits evenly, moving both edges by the same amount.
 */
export type TextBoxTrim = 'none' | 'cap-alphabetic';
export type TextWrap = 'wrap' | 'nowrap';
export type WhiteSpaceCollapse = 'preserve' | 'break-spaces';

/** CSS's `text-overflow`: what the end of a `<text>` that did not fit looks
 *  like. `'clip'` slices it mid-glyph, `'ellipsis'` ends it in a `…`. A
 *  string in quotes, `'"[...]"'`, ends a `<textinput>`'s or a
 *  `<textarea>`'s line in that string; a `<text>` clips it. */
export type TextOverflow = 'clip' | 'ellipsis' | `"${string}"` | `'${string}'`;

export type TextRendering =
  'auto' | 'optimizeSpeed' | 'optimizeLegibility' | 'geometricPrecision';

/** One `fontVariantNumeric` keyword, and the OpenType feature it turns on. */
export type NumericVariant =
  | 'lining-nums' // lnum
  | 'oldstyle-nums' // onum
  | 'proportional-nums' // pnum
  | 'tabular-nums' // tnum
  | 'diagonal-fractions' // frac
  | 'stacked-fractions' // afrc
  | 'ordinal' // ordn
  | 'slashed-zero'; // zero

/**
 * CSS's `font-variant-numeric`: `'normal'`, or keywords separated by spaces,
 * at most one of each pair that contradicts — lining or oldstyle,
 * proportional or tabular, diagonal or stacked fractions. Typed as a first
 * keyword and whatever follows; the rest is checked when the style is.
 */
export type FontVariantNumeric =
  'normal' | NumericVariant | `${NumericVariant} ${string}`;

/**
 * CSS's `font-feature-settings`, by OpenType tag: the tags to turn on,
 * `['tnum', 'ss01']`, or tag → on or off, or the alternate a feature picks,
 * `{ liga: false, salt: 2 }`.
 */
export type FontFeatureSettings =
  readonly string[] | Readonly<Record<string, boolean | number>>;

/** Text properties. All affect measurement except `color`. */
export interface TextStyle {
  color?: StyleColor;
  fontFamily?: string;
  /** A size in pixels or relative units; `em` and a percentage are of the
   *  size this node inherits, as in CSS. */
  fontSize?: Pixels | `${number}%`;
  fontWeight?: FontWeight;
  fontStyle?: FontStyle;
  /** A variable font's axes, by OpenType tag: `{ wdth: 87.5, slnt: -8 }`.
   *  The `wght` axis is already driven by `fontWeight`, so this is for the
   *  rest. Axes the font does not have are ignored and values clamp to each
   *  axis's range. Compared by value, so an object literal is fine. */
  fontVariationSettings?: Record<string, number>;
  /** CSS's `text-rendering`, picking the glyph path (ntk >= 7.2.0).
   *  `'geometricPrecision'` puts glyph origins exactly where shaping asked —
   *  what display text and animated variable fonts want, since cached glyphs
   *  can only land on whole pixels. `'optimizeSpeed'` keeps the cached path
   *  at any size. `'auto'` (default) lets size decide. Changing it repaints
   *  without reflowing: it cannot move anything. */
  textRendering?: TextRendering;
  /** CSS's `letter-spacing`, in pixels: added after every character, the
   *  last on a line included, and negative to tighten. Spaced text drops the
   *  optional ligatures (`liga`, `clig`, `dlig`, `hlig`) unless
   *  `fontFeatureSettings` names them. Inherits. */
  letterSpacing?: Pixels;
  /** Which figures: `'tabular-nums'` gives every digit one width, so a
   *  number that changes holds its width while it does. The friendly names
   *  for features `fontFeatureSettings` can also set by tag, and it wins
   *  where the two meet. Inherits, apart from `fontFeatureSettings`. */
  fontVariantNumeric?: FontVariantNumeric;
  /** Any OpenType feature, by tag. A feature the face does not have is
   *  ignored. Compared by value, so an object literal is fine. Inherits. */
  fontFeatureSettings?: FontFeatureSettings;
  /** `'justify'` fills the width of each line that wraps, at its spaces, and
   *  leaves the last at the start. */
  textAlign?: TextAlign;
  /** A multiple of the font's own line height — `1.5`, `'150%'`, `'1.5em'` —
   *  or a length, `'24px'` or `'1.5rem'`, taken as that multiple of this
   *  node's font size. `'normal'` is the font's own. */
  lineHeight?: number | `${number}` | `${number}%` | Pixels | 'normal';
  /** CSS's `text-wrap`. `'nowrap'` measures the text at unbounded width, so
   *  it stays on one line and overflows its box horizontally rather than
   *  wrapping to fit — what a fixed-height row wants, since a wrapped line in
   *  one is sliced rather than shown. Default `'wrap'`.
   *
   *  With `textOverflow: 'ellipsis'` it measures against the box instead:
   *  there is nothing to elide off an unbounded line. See `textOverflow`. */
  textWrap?: TextWrap;
  /** CSS's `white-space-collapse`, read by `<textarea>` alone. Default
   *  `'preserve'`: the spaces a line ends on hang past it. With
   *  `'break-spaces'` every space takes room and a line may break after each. */
  whiteSpaceCollapse?: WhiteSpaceCollapse;
  /** CSS's `overflow-wrap`, read by `<textarea>` alone. Default
   *  `'break-word'`, which cuts a word longer than its line; `'normal'`
   *  keeps it whole, and the text scrolls across to it. */
  overflowWrap?: 'break-word' | 'normal';
  /**
   * CSS's `text-overflow`, on text that was cut short by `maxLines`. Default
   * `'clip'`, which slices mid-glyph; `'ellipsis'` ends the last kept line in
   * a `…` — set in that line's own font, cut on a grapheme boundary with the
   * tail re-shaped, and on the visually last run, so an RTL line ends on the
   * left. What a truncated `<text>` reports to a screen reader, and what its
   * caret indices index into, is the whole string either way.
   *
   * **On its own it means one line**, since there is nothing to elide without
   * a cap: `maxLines` is how to say two or three instead.
   */
  textOverflow?: TextOverflow;
  /**
   * How many lines are kept — CSS's `-webkit-line-clamp`, under the name the
   * platforms that got a clean shot at it chose. Unlimited by default, and
   * `1` when `textOverflow: 'ellipsis'` is set without it. Lines past the cap
   * are dropped before the box is measured, so the height is the kept lines'.
   */
  maxLines?: number;
  /** Default `'none'`. Applies to `<text>`; the editable controls keep their
   *  full line box, which their caret and selection geometry are measured
   *  against. */
  textBoxTrim?: TextBoxTrim;
}

/** What a pseudo-state block may change: paint properties, plus `color`. */
export interface StateStyle extends PaintStyle {
  color?: StyleColor;
}

/** How far outside the box the pointer still counts as hitting it. A number
 * grows every side; the object form grows only the sides it names. */
export type HitSlop =
  number | { top?: number; right?: number; bottom?: number; left?: number };

/** Every property a style may set, before the block forms. */
export interface StyleProperties extends LayoutStyle, PaintStyle, TextStyle {
  borderStyle?: BorderStyle;
  /** `<image>` and `<video>`: where the picture goes in the box. */
  objectFit?: ObjectFit;
  cursor?: Cursor;
  pointerEvents?: PointerEvents;
  /**
   * Whether a press here moves a window that draws in its title bar
   * (`<window titleBar="overlay">`), CSS's `app-region`. The bar itself
   * moves it unless something there takes presses of its own.
   */
  windowDrag?: 'drag' | 'no-drag';
  /**
   * Hit testing only: it never grows the drawing and never reaches yoga, so
   * a 16px control can have a 24px target without the layout moving.
   */
  hitSlop?: HitSlop;
  /**
   * Declares this node a container for the `'@container …'` blocks below it
   * — CSS's `container-type` and `container-name` in one property. `true`
   * answers the unnamed queries; a name answers those and the ones that say
   * it, so `'@container sidebar width >= 400'` reaches past any nearer
   * container to the one called `sidebar`. `false` takes back a declaration
   * from earlier in a style array. Changes nothing about this node itself.
   * See docs/styling.md#container-queries.
   */
  container?: boolean | string;
}

/**
 * How long a change takes: one duration in ms for everything animatable, or
 * a duration per property. Enums, percentages, `'auto'` and `zIndex` snap
 * rather than animate.
 */
export type Transition = number | { [K in keyof StyleProperties]?: number };

/** The easing curves a loop can name. A `transition` has one fixed ease-out
 *  and does not take this: a change that ends looks right slowing into its
 *  new value, where a cycle that restarts would stutter at the wrap. */
export type Easing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

/** One property's loop. `from` defaults to what the style declares for the
 *  property, which is also where it rests when nothing is running it. */
export interface AnimationSpec {
  from?: unknown;
  to: unknown;
  /** One crossing, in ms. */
  duration: number;
  /** Default `'linear'`. */
  easing?: Easing;
  /** Turn around at each end instead of wrapping back to `from`. */
  alternate?: boolean;
  /**
   * When the loop's own time starts, in ms — CSS's `animation-delay`. A
   * positive delay holds `from` that long before the first crossing; a
   * negative one starts the loop that far in. Default `0`. What staggers
   * loops of one duration: three dots at `0`, `-150` and `-300` never move
   * together.
   */
  delay?: number;
}

/**
 * A property that travels between two values and keeps doing it — the
 * looping sibling of {@link Transition}, which is how long it takes to
 * arrive somewhere and is over when it gets there.
 *
 * ```jsx
 * <box style={{ position: 'absolute', start: '-40%', width: '40%',
 *               animation: { start: { to: '100%', duration: 1100 } } }} />
 * ```
 *
 * Loops run on the window's frame clock, claim the moving node's region as
 * their damage, and stop themselves when the window is unmapped, minimized
 * or fully obscured, when anything above the node hides it, and on a
 * desktop that asked for reduced motion. See docs/styling.md#loops.
 */
export type Animation = { [K in keyof StyleProperties]?: AnimationSpec };

/**
 * A window size query — the X11 analogue of `@media`, asking about the
 * window a style is laid out in: `'@width >= 600'`, `'@height < 400'`.
 * Unlike a state block, a size query may set layout properties.
 */
export type SizeQuery = `@${'width' | 'height'} ${string}`;

/**
 * A container query — `'@container width >= 400'`, or
 * `'@container sidebar width >= 400'` naming the container: what a style
 * can ask about the box it is inside rather than the window it is in. The
 * container is the nearest ancestor whose style declares `container` (for
 * the named form, the nearest carrying that name). Like a size query it may
 * set layout properties; unlike one it is answered *after* the layout pass,
 * since a container's size is what the pass produces.
 */
export type ContainerQuery = `@container ${string}`;

/** A capability query — `'@supports transparency'`: what a style can ask
 *  about the server. */
export type SupportsQuery = `@supports ${string}`;

/** The named blocks a style may carry, beside its own properties. */
export interface StyleBlocks {
  transition?: Transition;
  animation?: Animation;
  /**
   * **Provisional.** A prototype for ntk#37, kept out of `docs/` on purpose:
   * the shape may change or be withdrawn, so do not build on it yet.
   *
   * The pointer is heading for this node but has not arrived — a
   * prediction from its trajectory, not a fact about where it is. Lowest
   * precedence of the state blocks for exactly that reason: once the pointer
   * really lands, `:hover` is the truth and wins.
   *
   * Declaring it registers the node as an attention candidate; see
   * `unstable_onAttention` for the handler half.
   */
  ':attention'?: StateStyle;
  ':hover'?: StateStyle;
  /** Set while focus is on this node **or inside it** — CSS's
   * `:focus-within`, and the way a row highlights while the field in it is
   * being typed into. Lower precedence than `:focus`, which is the narrower
   * statement. */
  ':focus-within'?: StateStyle;
  ':focus'?: StateStyle;
  /** Focus that arrived from the keyboard rather than from a press — CSS's
   * `:focus-visible`. This is where a focus ring belongs: a ring on every
   * click is noise, and a ring on Tab is the only cue a keyboard user has. */
  ':focus-visible'?: StateStyle;
  ':active'?: StateStyle;
  ':disabled'?: StateStyle;
  /** Set while a drag is over this node or a descendant — the same
   * ancestor-path rule `:hover` follows, and like it, not filtered by
   * whether the node would accept the drop. */
  ':drag-over'?: StateStyle;
  /** Set on a drag source for the duration of the drag. */
  ':dragging'?: StateStyle;
}

/**
 * A style: the properties themselves, the state blocks, and any number of
 * query blocks keyed `'@width >= 600'`, `'@container width >= 400'` or
 * `'@supports transparency'`.
 */
export type Style = StyleProperties &
  StyleBlocks & {
    [K in SizeQuery | ContainerQuery | SupportsQuery]?: StyleProperties;
  };

/**
 * What a `style` prop accepts: an object, or a nested array of them with
 * falsy entries skipped and later entries winning. This is what replaces the
 * *selector* cascade — precedence is written at the call site rather than
 * resolved by specificity. Inheritance is a separate thing and does happen:
 * the ink, the face and the size travel down the tree (`INHERITED_TEXT_PROPS`).
 */
export type StyleProp = Style | false | null | undefined | readonly StyleProp[];

/** A sheet of named styles, as returned by `createStyles`. */
export type StyleSheet<T> = { readonly [K in keyof T]: Readonly<Style> };

/**
 * Declare styles once, outside render. Identity is the point: a hoisted
 * style object lets the renderer skip an update with a `===` check. It also
 * validates keys, which a bare object literal cannot — and so does this
 * signature: the parameter is mapped rather than a bare type parameter so
 * each value keeps `Style` as its contextual type, which is what makes
 * TypeScript reject an unknown property instead of widening it away.
 */
export function createStyles<T extends Record<string, unknown>>(sheet: {
  [K in keyof T]: Style;
}): StyleSheet<T>;

/** Flatten a `StyleProp` into a single style object. */
export function flattenStyle(style: StyleProp): Style;
