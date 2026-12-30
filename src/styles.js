// Style props → yoga setters (layout) and paint metadata. Flat, ink-style
// props: <box flexDirection="row" padding={8} backgroundColor="#eee">.
// Lengths are logical pixels — a number, or a string like '12px' that the
// funnel reads into one — and '50%' / 'auto' pass through to yoga; CSS's
// shorthands expand into the longhands here (src/shorthands.js).
// The engine is ours (`./yoga.js`) — the enum tables below are built at
// module scope, which is what that module's synchronous half is for.
import { cssColorStraight } from 'ntk/color';

import { isCurrentColor, mentionsCurrentColor } from './currentcolor.js';
import {
  parseBoxShadow,
  parseLinearGradient,
  shadowSpecs,
} from './decorations.js';
import { OBJECT_FITS } from './nodes/fit.js';
import {
  validateGridValue,
  GRID_CONTAINER_PROPS,
  GRID_ITEM_PROPS,
} from './grid.js';
import {
  LENGTH_FORMS,
  LINE_STYLES,
  PROBE,
  SHORTHAND_PROPS,
  SHORTHANDS_OF,
  borderProblem,
  checkShorthand,
  expandStyle,
  isShorthandValue,
  locate,
  needsExpanding,
  readLength,
  readLineHeight,
} from './shorthands.js';
import { Yoga, layoutLoaded } from './yoga.js';

const FLEX_DIRECTION = {
  row: Yoga.FLEX_DIRECTION_ROW,
  'row-reverse': Yoga.FLEX_DIRECTION_ROW_REVERSE,
  column: Yoga.FLEX_DIRECTION_COLUMN,
  'column-reverse': Yoga.FLEX_DIRECTION_COLUMN_REVERSE,
};

const JUSTIFY = {
  'flex-start': Yoga.JUSTIFY_FLEX_START,
  center: Yoga.JUSTIFY_CENTER,
  'flex-end': Yoga.JUSTIFY_FLEX_END,
  'space-between': Yoga.JUSTIFY_SPACE_BETWEEN,
  'space-around': Yoga.JUSTIFY_SPACE_AROUND,
  'space-evenly': Yoga.JUSTIFY_SPACE_EVENLY,
};

const ALIGN = {
  auto: Yoga.ALIGN_AUTO,
  'flex-start': Yoga.ALIGN_FLEX_START,
  center: Yoga.ALIGN_CENTER,
  'flex-end': Yoga.ALIGN_FLEX_END,
  stretch: Yoga.ALIGN_STRETCH,
  baseline: Yoga.ALIGN_BASELINE,
  'space-between': Yoga.ALIGN_SPACE_BETWEEN,
  'space-around': Yoga.ALIGN_SPACE_AROUND,
};

const FLEX_WRAP = {
  nowrap: Yoga.WRAP_NO_WRAP,
  wrap: Yoga.WRAP_WRAP,
  'wrap-reverse': Yoga.WRAP_WRAP_REVERSE,
};

const POSITION = {
  static: Yoga.POSITION_TYPE_STATIC,
  relative: Yoga.POSITION_TYPE_RELATIVE,
  absolute: Yoga.POSITION_TYPE_ABSOLUTE,
};

/**
 * Yoga's position type for a `position` value. `static`, `relative` and
 * `absolute` are yoga's own. Everything else — `sticky`, and every position
 * registered with `registerPosition` (src/layouts.js) — is laid out in flow
 * exactly as `relative` is and moved afterwards: placing is not something
 * layout does (nodes/position.js, `WindowNode._placeNodes`). What differs is the
 * insets, which are the placement's to read — thresholds, for sticky — so
 * yoga must never see them as offsets (`applyLayoutStyle`).
 */
const positionTypeOf = (v) =>
  typeof v === 'string' && Object.hasOwn(POSITION, v)
    ? POSITION[v]
    : Yoga.POSITION_TYPE_RELATIVE;

/** Whether a `position` is placed after layout rather than by it. */
const isPlacedPosition = (v) =>
  v != null && !(typeof v === 'string' && Object.hasOwn(POSITION, v));

/** The properties that are an offset under `relative` and `absolute`, and the
 *  placement's to read under any other — see `applyLayoutStyle`. */
const INSETS = new Set(['top', 'right', 'bottom', 'left', 'start', 'end']);

/** `'grid'` is a flex item to yoga: the box takes its place in its parent's
 *  line like any other, and its own children are the grid's to arrange — a
 *  layout host (src/grid.js, nodes/layouthost.js). */
const DISPLAY = {
  flex: Yoga.DISPLAY_FLEX,
  grid: Yoga.DISPLAY_FLEX,
  none: Yoga.DISPLAY_NONE,
};

const OVERFLOW = {
  visible: Yoga.OVERFLOW_VISIBLE,
  hidden: Yoga.OVERFLOW_HIDDEN,
  scroll: Yoga.OVERFLOW_SCROLL,
};

/**
 * CSS's `direction`. `'inherit'` is yoga's own default and the value every
 * node keeps having, so writing it is the same as leaving it out — it is
 * spelled anyway because "take it from the box around me" is a thing a style
 * has to be able to say back after saying `'rtl'`.
 */
const DIRECTION = {
  ltr: Yoga.DIRECTION_LTR,
  rtl: Yoga.DIRECTION_RTL,
  inherit: Yoga.DIRECTION_INHERIT,
};

const pick = (map, value, name) => {
  if (value === undefined) return undefined;
  if (!(value in map)) {
    throw new Error(
      `react-x11: invalid ${name} "${value}" (expected one of ${Object.keys(map).join(', ')})`,
    );
  }
  return map[value];
};

// Each entry: prop name -> (yogaNode, value) applier. `undefined` resets.
const LAYOUT_APPLIERS = {
  width: (n, v) => n.setWidth(v),
  height: (n, v) => n.setHeight(v),
  minWidth: (n, v) => n.setMinWidth(v),
  minHeight: (n, v) => n.setMinHeight(v),
  maxWidth: (n, v) => n.setMaxWidth(v),
  maxHeight: (n, v) => n.setMaxHeight(v),
  flexDirection: (n, v) =>
    n.setFlexDirection(
      pick(FLEX_DIRECTION, v, 'flexDirection') ?? Yoga.FLEX_DIRECTION_COLUMN,
    ),
  justifyContent: (n, v) =>
    n.setJustifyContent(
      pick(JUSTIFY, v, 'justifyContent') ?? Yoga.JUSTIFY_FLEX_START,
    ),
  alignItems: (n, v) =>
    n.setAlignItems(pick(ALIGN, v, 'alignItems') ?? Yoga.ALIGN_STRETCH),
  alignSelf: (n, v) =>
    n.setAlignSelf(pick(ALIGN, v, 'alignSelf') ?? Yoga.ALIGN_AUTO),
  alignContent: (n, v) =>
    n.setAlignContent(pick(ALIGN, v, 'alignContent') ?? Yoga.ALIGN_FLEX_START),
  flexWrap: (n, v) =>
    n.setFlexWrap(pick(FLEX_WRAP, v, 'flexWrap') ?? Yoga.WRAP_NO_WRAP),
  flexGrow: (n, v) => n.setFlexGrow(v ?? 0),
  flexShrink: (n, v) => n.setFlexShrink(v ?? 1),
  flexBasis: (n, v) => n.setFlexBasis(v),
  position: (n, v) => n.setPositionType(positionTypeOf(v)),
  // Which way the boxes under this one run. Everything else in this file is
  // physical; this is the one property that decides what "start" means, and
  // yoga inherits it down its own tree — so a `<box>` that sets it mirrors
  // that subtree and nothing above it.
  direction: (n, v) =>
    n.setDirection(pick(DIRECTION, v, 'direction') ?? Yoga.DIRECTION_INHERIT),
  top: (n, v) => n.setPosition(Yoga.EDGE_TOP, v),
  right: (n, v) => n.setPosition(Yoga.EDGE_RIGHT, v),
  bottom: (n, v) => n.setPosition(Yoga.EDGE_BOTTOM, v),
  left: (n, v) => n.setPosition(Yoga.EDGE_LEFT, v),
  margin: (n, v) => n.setMargin(Yoga.EDGE_ALL, v),
  marginTop: (n, v) => n.setMargin(Yoga.EDGE_TOP, v),
  marginRight: (n, v) => n.setMargin(Yoga.EDGE_RIGHT, v),
  marginBottom: (n, v) => n.setMargin(Yoga.EDGE_BOTTOM, v),
  marginLeft: (n, v) => n.setMargin(Yoga.EDGE_LEFT, v),
  padding: (n, v) => n.setPadding(Yoga.EDGE_ALL, v),
  paddingTop: (n, v) => n.setPadding(Yoga.EDGE_TOP, v),
  paddingRight: (n, v) => n.setPadding(Yoga.EDGE_RIGHT, v),
  paddingBottom: (n, v) => n.setPadding(Yoga.EDGE_BOTTOM, v),
  paddingLeft: (n, v) => n.setPadding(Yoga.EDGE_LEFT, v),
  // The **logical** edges — the side the text starts on and the side it ends
  // on, whichever those turn out to be. A stylesheet written in these is the
  // same stylesheet in both directions, which is the whole reason `direction`
  // is worth having: a physical `paddingLeft` under `direction: 'rtl'` is a
  // gutter on the wrong side of the text it was meant to indent.
  //
  // Yoga's edge precedence is start/end over the physical side over
  // `EDGE_HORIZONTAL` over `EDGE_ALL` — so `paddingStart` beats `paddingLeft`
  // even in LTR where the two name the same edge, the way CSS's
  // `padding-inline-start` beats `padding-left`. Pinned in a test rather than
  // trusted, since it is the opposite of what the vertical shorthands do.
  start: (n, v) => n.setPosition(Yoga.EDGE_START, v),
  end: (n, v) => n.setPosition(Yoga.EDGE_END, v),
  marginStart: (n, v) => n.setMargin(Yoga.EDGE_START, v),
  marginEnd: (n, v) => n.setMargin(Yoga.EDGE_END, v),
  paddingStart: (n, v) => n.setPadding(Yoga.EDGE_START, v),
  paddingEnd: (n, v) => n.setPadding(Yoga.EDGE_END, v),
  gap: (n, v) => n.setGap(Yoga.GUTTER_ALL, v ?? 0),
  rowGap: (n, v) => n.setGap(Yoga.GUTTER_ROW, v),
  columnGap: (n, v) => n.setGap(Yoga.GUTTER_COLUMN, v),
  aspectRatio: (n, v) => n.setAspectRatio(v),
  display: (n, v) =>
    n.setDisplay(pick(DISPLAY, v, 'display') ?? Yoga.DISPLAY_FLEX),
  overflow: (n, v) =>
    n.setOverflow(pick(OVERFLOW, v, 'overflow') ?? Yoga.OVERFLOW_VISIBLE),
  borderWidth: (n, v) => n.setBorder(Yoga.EDGE_ALL, v ?? 0),
  // per-side widths resolve the way padding does: the side overrides the
  // shorthand, and yoga's own edge precedence (EDGE_TOP over EDGE_ALL) is
  // what implements the override
  borderTopWidth: (n, v) => n.setBorder(Yoga.EDGE_TOP, v),
  borderRightWidth: (n, v) => n.setBorder(Yoga.EDGE_RIGHT, v),
  borderBottomWidth: (n, v) => n.setBorder(Yoga.EDGE_BOTTOM, v),
  borderLeftWidth: (n, v) => n.setBorder(Yoga.EDGE_LEFT, v),
  borderStartWidth: (n, v) => n.setBorder(Yoga.EDGE_START, v),
  borderEndWidth: (n, v) => n.setBorder(Yoga.EDGE_END, v),
};

// Every length a setter is handed goes through the length grammar first, so
// what yoga is asked to take is what the grammar says a length is — at a
// commit, in a frame, and in development's check, which asks these same
// appliers (`layoutRefusal`). Yoga's own string handling is `parseFloat`
// with a `%` check: it read `'2em'` as two pixels, and its border setter
// coerced a string to a number, so `'2px'` was NaN. By here the funnel has
// read every length it could into a number (`resolveComputedStyle`), so a
// string is a percentage, `'auto'`, or one the grammar refuses — which this
// throws, naming its unit.
for (const key of LENGTH_FORMS.keys()) {
  const set = LAYOUT_APPLIERS[key];
  if (set === undefined) continue;
  LAYOUT_APPLIERS[key] = (n, v) =>
    set(n, typeof v === 'string' ? readLength(key, v) : v);
}

// Props that only affect painting, not geometry.
//
// `outline*` is here rather than beside `border*` in LAYOUT_APPLIERS for the
// reason CSS grew a second property at all: a focus ring must not move the
// thing it is drawn around. It is painted outside the border box and takes
// no part in yoga, so switching it on is a repaint of one node and nothing
// under it reflows.
const PAINT_PROPS = new Set([
  'backgroundColor',
  // The two decorations that are not a colour (issue #345, src/decorations.js).
  // Paint props like the rest of this set, which is what makes them legal in
  // a state block — a card that lifts on `:hover` is the case they exist for
  // — and what keeps them out of layout: a gradient is painted in the box the
  // layout already decided on, and a shadow is drawn outside it and moves
  // nothing.
  'backgroundImage',
  'boxShadow',
  'borderColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderStartColor',
  'borderEndColor',
  'borderRadius',
  'zIndex',
  'outlineWidth',
  'outlineColor',
  'outlineOffset',
  // How opaque the node is **with everything in it**: the subtree is drawn
  // once and composited at this alpha (`NodePaint._paintGroup`), so a card, its
  // border, its icon and its text fade as one — the thing a colour's own
  // alpha cannot do for more than one flat fill (#587). A number from 0 to 1,
  // which transitions and loops like any other.
  'opacity',
  // Whether the node and everything under it is drawn at all — `'hidden'`
  // keeps every box where layout put it and skips the subtree: no paint, no
  // hit, no focus, no accessible (src/visibility.js). Paint for the reason
  // `outline*` is: switching it is a repaint of one subtree's area and
  // nothing reflows, which is also what makes it legal in a state block.
  'visibility',
]);

// Text style props. All affect measurement except color.
export const TEXT_LAYOUT_PROPS = new Set([
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  // a variable font's axes, `{ wght: 460 }` — the `wght` axis is already
  // driven by `fontWeight`, so this is for the rest. Compared by value, not
  // identity, since it is written as an object literal in a render
  'fontVariationSettings',
  'textAlign',
  'lineHeight',
  // read by TextNode rather than passed to ntk: it trims the box the layout
  // produced, it does not change the layout
  'textBoxTrim',
  // read by TextNode too, and it *is* the layout: `'nowrap'` measures at
  // unbounded width, so the text is one line and whatever contains it decides
  // what to do about the overflow
  'textWrap',
  // read by <textarea>: `'break-spaces'` breaks its lines after every space
  'whiteSpaceCollapse',
  // and `'normal'` keeps a word longer than its line whole
  'overflowWrap',
  // The truncation pair. Both are handed straight to ntk's TextLayout, which
  // does the careful version — the ellipsis in the cut run's own font, the
  // cut on a grapheme boundary with the tail re-shaped, and on the visually
  // last run rather than the logically last one. `textOverflow` changes what
  // fits on a line, so it is a measurement input like the rest of this set.
  'textOverflow',
  'maxLines',
  // CSS's letter-spacing, in px: added after every character, the last on a
  // line included, which is how both text engines add it (#588)
  'letterSpacing',
  // Figures and the rest of the OpenType features. `fontVariantNumeric` is
  // CSS's keywords for the numeric ones — `tabular-nums` for a readout that
  // holds its width while it changes — and `fontFeatureSettings` names any
  // feature by tag, winning over the keyword where the two meet, as in CSS
  'fontVariantNumeric',
  'fontFeatureSettings',
]);

/**
 * `fontVariantNumeric` keywords → the OpenType feature each one turns on, and
 * the group it belongs to. CSS allows several keywords at once but one from
 * each group, since the two in a group contradict each other: `'tabular-nums
 * slashed-zero'` is a value, `'lining-nums oldstyle-nums'` is not.
 */
const NUMERIC_VARIANTS = {
  'lining-nums': ['lnum', 'figures'],
  'oldstyle-nums': ['onum', 'figures'],
  'proportional-nums': ['pnum', 'spacing'],
  'tabular-nums': ['tnum', 'spacing'],
  'diagonal-fractions': ['frac', 'fractions'],
  'stacked-fractions': ['afrc', 'fractions'],
  ordinal: ['ordn', 'ordinal'],
  'slashed-zero': ['zero', 'slashed-zero'],
};

/** The feature tags a `fontVariantNumeric` value turns on, or null when the
 *  value is not one CSS would accept. `'normal'` turns none on. */
function numericVariantTags(value) {
  if (typeof value !== 'string') return null;
  const words = value.trim().split(/\s+/);
  if (words.length === 1 && words[0] === 'normal') return [];
  const tags = [];
  const groups = new Set();
  for (const word of words) {
    const [tag, group] = NUMERIC_VARIANTS[word] ?? [];
    if (!tag || groups.has(group)) return null;
    groups.add(group);
    tags.push(tag);
  }
  return tags;
}

/** An OpenType feature tag: four printable ASCII characters. */
const FEATURE_TAG = /^[\x20-\x7e]{4}$/;

/** Whether `value` is a `fontFeatureSettings`: an array of tags to turn on,
 *  or an object of tag → on or off, or the number of the alternate a feature
 *  picks. */
function isFeatureSettings(value) {
  if (Array.isArray(value)) {
    return value.every(
      (tag) => typeof tag === 'string' && FEATURE_TAG.test(tag),
    );
  }
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).every(
    ([tag, v]) =>
      FEATURE_TAG.test(tag) &&
      (typeof v === 'boolean' || (Number.isInteger(v) && v >= 0)),
  );
}

// the resolved `features` for one (variant, settings) pair, kept so that the
// same pair is the same object every time: a cascade compares two resolved
// styles with `!==` (`resolvedTextDelta`), and a fresh object per node would
// read as a change and re-measure text that did not move
const resolvedFeatures = new Map();

/**
 * What the text engines are handed: every feature the two properties set, as
 * tag → value (1 on, 0 off, or the alternate), `fontFeatureSettings` over
 * the keywords. `undefined` when neither says anything, which is nearly
 * every node.
 */
export function featuresOf(variantNumeric, featureSettings) {
  if (variantNumeric === undefined && featureSettings === undefined) {
    return undefined;
  }
  const key = `${variantNumeric ?? ''}\u0000${JSON.stringify(featureSettings ?? null)}`;
  if (resolvedFeatures.has(key)) return resolvedFeatures.get(key);
  const features = {};
  for (const tag of numericVariantTags(variantNumeric) ?? []) features[tag] = 1;
  if (Array.isArray(featureSettings)) {
    for (const tag of featureSettings) features[tag] = 1;
  } else if (featureSettings) {
    for (const [tag, value] of Object.entries(featureSettings)) {
      features[tag] = value === true ? 1 : value === false ? 0 : value;
    }
  }
  const out =
    Object.keys(features).length > 0 ? Object.freeze(features) : undefined;
  if (resolvedFeatures.size > 256) resolvedFeatures.clear();
  resolvedFeatures.set(key, out);
  return out;
}

/**
 * A `textAlign` as the text engines take it: `'justify'` is where its last
 * line goes, `start`, and the option that sets the lines before it to fill
 * the width.
 */
export function alignmentOf(textAlign) {
  return textAlign === 'justify'
    ? { align: 'start', justify: true }
    : { align: textAlign ?? 'start' };
}

/**
 * Text style props that change how the text is **drawn** and provably not
 * where any of it lands. They still invalidate the cached layout — the value
 * rides on the spans inside it — but never the box, so changing one repaints
 * without reflowing.
 *
 * `textRendering` is CSS's, and picks the glyph path: `geometricPrecision`
 * puts glyph origins exactly where shaping asked, `optimizeSpeed` keeps them
 * on ntk's cached-bitmap path, `auto` lets size decide. Only rounding at
 * draw time differs — ntk's layout answers byte-identically for all three,
 * down to per-run offsets — which is what makes it safe to keep out of the
 * measurement set.
 */
export const TEXT_PAINT_PROPS = new Set(['textRendering']);

/**
 * The text properties that **inherit** — the ones a node hands down to
 * everything drawing text inside it, so `<box style={{ color: theme.textMuted }}>`
 * dims the labels under it the way it would in CSS.
 *
 * This is CSS's inherited set narrowed to what a *descendant* can act on: the
 * face, the size, the ink, the glyph rounding, the spacing between letters
 * and the OpenType features. `textAlign`, `lineHeight`,
 * `textWrap`, `textOverflow`, `maxLines` and `textBoxTrim` stay out even
 * though CSS inherits the first two — here they are read by the node that
 * owns the **box** the text flows in, and a box is not something a descendant
 * has. A `<box>` that wants its children aligned says so in the styles it
 * gives them.
 */
export const INHERITED_TEXT_PROPS = new Set([
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontVariationSettings',
  'textRendering',
  'color',
  'letterSpacing',
  'fontVariantNumeric',
  'fontFeatureSettings',
]);

/**
 * The text props that do **not** inherit — `TEXT_LAYOUT_PROPS` minus
 * `INHERITED_TEXT_PROPS`. They shape the box a node's own text flows in, so
 * no cascade can bring one in from above and the node that owns them is the
 * only one that has to react.
 */
export const LOCAL_TEXT_PROPS = new Set(
  [...TEXT_LAYOUT_PROPS].filter((key) => !INHERITED_TEXT_PROPS.has(key)),
);

/** Did anything that shapes this node's own text box change? */
export function localTextStyleChanged(style, before) {
  if (style === before) return false;
  for (const key of LOCAL_TEXT_PROPS) {
    if (style[key] !== before[key]) return true;
  }
  return false;
}

/** Did anything a descendant inherits change between two style bags? The
 * gate on re-resolving a subtree, so a commit that moved `padding` walks
 * nothing. */
export function inheritedTextChanged(style, before) {
  if (style === before) return false;
  for (const key of INHERITED_TEXT_PROPS) {
    if (key === 'fontVariationSettings' || key === 'fontFeatureSettings') {
      if (!axesEqual(style[key], before[key])) return true;
    } else if (style[key] !== before[key]) return true;
  }
  return false;
}

/** What a change in resolved text style costs the node that draws with it:
 * a glyph may have moved. */
export const TEXT_REMEASURE = 2;
/** …or only the ink or the rounding did, so the box cannot have changed. */
export const TEXT_REPAINT = 1;

/**
 * Compare two **resolved** text styles (`textStyleFrom`'s shape, which is
 * ntk's) and price the difference.
 *
 * The split is what keeps a colour cascade off the layout path: `color` and
 * `textRendering` ride on the spans inside a cached layout, so the layout
 * still has to go — but neither moves a glyph, so nothing needs measuring
 * again. Conflating the two is why `:hover { color }` used to be able to
 * cost a full layout pass per pointer move.
 */
export function resolvedTextDelta(a, b) {
  if (a === b) return 0;
  if (
    a.family !== b.family ||
    a.size !== b.size ||
    a.weight !== b.weight ||
    a.style !== b.style ||
    !axesEqual(a.variations, b.variations) ||
    a.letterSpacing !== b.letterSpacing ||
    a.features !== b.features
  ) {
    return TEXT_REMEASURE;
  }
  if (a.color !== b.color || a.textRendering !== b.textRendering) {
    return TEXT_REPAINT;
  }
  return 0;
}

/**
 * Every text layout prop is a scalar and compares by value, except the one
 * that is a bag of axis coordinates. `fontVariationSettings` is written as
 * an object literal in a render, so a fresh one arrives on every commit and
 * `!==` would call it a change every time — re-shaping the paragraph and
 * re-rasterizing its glyphs to arrive at the same pixels. Small and flat, so
 * comparing it is cheaper than believing it.
 */
export function axesEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export const isLayoutProp = (name) =>
  Object.prototype.hasOwnProperty.call(LAYOUT_APPLIERS, name);
export const isPaintProp = (name) => PAINT_PROPS.has(name);
/**
 * A handler prop. `unstable_`-prefixed ones count: the prefix marks an API as
 * provisional (React's own idiom), it does not stop the prop being a handler.
 * Both callers care — a handler must not reach `CreateWindow` as a window
 * attribute, and `paintChanged` must not claim a repaint every time a render
 * passes a fresh inline arrow.
 */
export const isEventProp = (name) => /^(?:unstable_)?on[A-Z]/.test(name);

/**
 * State blocks, lowest precedence first. These are *node* states, not
 * selectors: each one is something the node itself knows about, so
 * resolving them needs no specificity and no matching. Anything relational
 * — `:hover > child`, a sibling selector, `:nth-child` — stays in React,
 * where composition already answers it.
 *
 * The two that read as relational are not. `:hover` and `:active` mark the
 * whole ancestor chain because the node the pointer actually landed on is
 * whatever the control happens to be built out of, and `:focus-within` is
 * the same fact about the focus path — each of them is still "something
 * true of this node", diffed over a path the event manager has already
 * computed. What a child does about an ancestor's state is inheritance
 * rather than a selector: a `:hover` block that sets `color` reaches the
 * labels inside, the way it does in CSS.
 */
export const STATE_KEYS = [
  // The pointer is heading here but has not arrived (ntk#37). Lowest
  // precedence of the lot, because it is the only *prediction* in the list
  // and every other state is a fact: once the pointer actually lands,
  // `:hover` is the truth and has to win.
  ':attention',
  ':hover',
  // Focus is on this node or inside it — CSS's `:focus-within`. Below
  // `:focus` on purpose: it is the broader fact, so a node that is itself
  // focused should be able to say something narrower and win.
  ':focus-within',
  ':focus',
  // Focus that came from the keyboard rather than from a press — CSS's
  // `:focus-visible`, and for the same reason: a ring on every click is
  // noise, a ring on Tab is the only way a keyboard user can tell where
  // they are. `focus()` decides which it was; see EventManager.
  ':focus-visible',
  ':active',
  ':disabled',
  ':drag-over',
  ':dragging',
];

// What a state block may change. Deliberately paint-only: a state block that
// could set `padding` or `fontSize` would reflow the tree on pointer move,
// which is both a jitter bug and the end of the "hover is a repaint, not a
// React render" property that makes this worth having at all.
// The two shorthands that are paint all the way down — `background` sets a
// colour and a gradient, `outline` a ring's width and colour — are legal here
// for the same reason their longhands are. `border` is not: its width is
// layout.
const STATE_PROPS = new Set([...PAINT_PROPS, 'color', 'background', 'outline']);

const STYLE_PROPS = new Set([
  ...Object.keys(LAYOUT_APPLIERS),
  // CSS's shorthands — `flex`, `border` and its sides, `inset`, `outline`,
  // `background`, the logical pairs — which no setter and no paint reads:
  // `resolveComputedStyle` expands them into the longhands first
  // (src/shorthands.js)
  ...SHORTHAND_PROPS,
  ...PAINT_PROPS,
  ...TEXT_LAYOUT_PROPS,
  ...TEXT_PAINT_PROPS,
  'color',
  'borderStyle',
  // Where an `<image>`'s or a `<video>`'s picture goes in its box — CSS's
  // `object-fit`. Paint: the box is laid out the same whichever it is.
  'objectFit',
  'transition',
  // a loop rather than a change with an end — see `animationsOf`
  'animation',
  // CSS concepts even though they read as behaviour; React Native has been
  // moving pointerEvents into style for the same reason
  'cursor',
  'pointerEvents',
  // Whether a press here moves a window that draws in its title bar — CSS's
  // `app-region`. Neither layout nor paint (nodes/window/dragregions.js).
  'windowDrag',
  // How far outside the box the pointer still counts as hitting it. Neither
  // layout nor paint — the one thing it must never do is grow the visuals,
  // since the whole point is a 24px target under a 16px control.
  'hitSlop',
  // Declares this node a container that the `'@container …'` blocks below
  // it ask about — CSS's `container-type` and `container-name` in one
  // property: `true` answers the unnamed queries, a name answers those and
  // the ones that say it. Neither layout nor paint: it changes nothing about
  // this node, only what the blocks under it resolve against.
  'container',
  // A registered layout algorithm that arranges this node's children — CSS's
  // `display: layout(name)`, with the algorithm's options written beside the
  // name — and what a child tells the one arranging it, CSS's child input
  // properties (docs/styling.md, "Custom layouts"). Layout in every sense
  // but yoga's: the node side reads them (nodes/layouthost.js).
  'layout',
  'layoutItem',
  // CSS grid's own properties, on a `display: 'grid'` box and on each of its
  // children (docs/styling.md, "Grid"). Layout in every sense but yoga's, like
  // the two above: the grid reads them off the style (src/grid.js).
  ...GRID_CONTAINER_PROPS,
  ...GRID_ITEM_PROPS,
]);

export const isStyleProp = (name) => STYLE_PROPS.has(name);

/** Every style property, by name. DevTools' style editor takes this list as
 * `nativeStyleEditorValidAttributes` — what it offers to add to an element
 * — so it is the same set `isStyleProp` answers for rather than a second
 * list that could drift from it. */
export const STYLE_PROP_NAMES = Object.freeze([...STYLE_PROPS].sort());

const isState = (key) => key.charCodeAt(0) === 58; /* ':' */

/**
 * Window size queries: `'@width >= 600'`. The X11 analogue of `@media` —
 * what a style can usefully ask about here is the window it is being laid
 * out in, not the screen.
 *
 * The threshold is **logical** pixels, like every other number in a style
 * block: `'@width >= 620'` flips where `width: 620` would fit, whatever
 * the display scale (the window node divides its device size out before
 * matching — `_resolveSizeQueries`).
 *
 * Unlike a state block, a size query *may* set layout properties. That is
 * not an inconsistency: pointer state changes must never reflow the tree,
 * but a size query is only ever re-evaluated during a layout pass that a
 * resize has already triggered, so it costs nothing extra.
 */
const SIZE_QUERY = /^@(width|height)\s*(>=|<=|>|<)\s*(\d+(?:\.\d+)?)$/;

/**
 * Container queries: `'@container width >= 400'`, or
 * `'@container sidebar width >= 400'` naming the container. Where a size
 * query asks about the window, this asks about the box the node is inside
 * — the nearest ancestor whose style declares `container` (any container
 * for the unnamed form; for the named form, the one carrying that name,
 * however many nearer containers it has to reach past).
 *
 * The same operators and the same logical pixels as a size query, and the
 * same licence: a container block may set layout properties. It differs in
 * *when* it is answered — a container's size is what a layout pass
 * produces, not what one starts from, so the blocks are resolved after the
 * pass and the tree laid out once more if an answer moved
 * (nodes/queries.js, `_resolveContainerQueries`).
 */
const CONTAINER_QUERY =
  /^@container(?:\s+([A-Za-z_][\w-]*))?\s+(width|height)\s*(>=|<=|>|<)\s*(\d+(?:\.\d+)?)$/;
const CONTAINER_NAME = /^[A-Za-z_][\w-]*$/;

/**
 * Capability queries: `'@supports transparency'`. Where a size query asks
 * about the window, this asks about the *server* — what will actually be
 * shown if the style asks for it.
 *
 * `transparency` is true only when the window really has an alpha channel
 * (it was created on a 32-bit visual) *and* a compositor is running to
 * blend it. Either half missing and a transparent corner is a black corner,
 * so the honest answer is no. It is per window, not per display: a plain
 * `<window>` never composites anything, so the same component nested in one
 * gets the opaque design without being told twice.
 */
const SUPPORTS_QUERY = /^@supports\s+(transparency)$/;
const SUPPORTS_FEATURES = ['transparency'];
const isQuery = (key) => key.charCodeAt(0) === 64; /* '@' */

const parsedQueries = new Map();
function parseQuery(key) {
  let q = parsedQueries.get(key);
  if (q === undefined) {
    const size = SIZE_QUERY.exec(key);
    const container = size ? null : CONTAINER_QUERY.exec(key);
    const supports = size || container ? null : SUPPORTS_QUERY.exec(key);
    q = size
      ? { kind: 'size', axis: size[1], op: size[2], value: Number(size[3]) }
      : container
        ? {
            kind: 'container',
            // `''` is the unnamed query, and the key the nearest container
            // of any name answers under
            name: container[1] ?? '',
            axis: container[2],
            op: container[3],
            value: Number(container[4]),
          }
        : supports
          ? { kind: 'supports', feature: supports[1] }
          : null;
    parsedQueries.set(key, q);
  }
  return q;
}

function sizeMatches(q, size) {
  const v = size?.[q.axis];
  if (v == null) return false;
  return q.op === '>='
    ? v >= q.value
    : q.op === '<='
      ? v <= q.value
      : q.op === '>'
        ? v > q.value
        : v < q.value;
}

const hasQueryOfKind = (style, kind) => {
  for (const key of Object.keys(style)) {
    if (isQuery(key) && parseQuery(key)?.kind === kind) return true;
  }
  return false;
};

/** Re-resolved when the window is laid out at a new size. */
export const styleHasSizeQueries = (style) => hasQueryOfKind(style, 'size');

/** Re-resolved when the server's answer changes — a compositor starting or
 *  stopping — rather than on every layout. The two registries are kept
 *  apart because the triggers are: a resize must not walk every node that
 *  only ever asked about transparency. */
export const styleHasSupportsQueries = (style) =>
  hasQueryOfKind(style, 'supports');

/** Re-resolved after a layout pass moved a container the style asks about. */
export const styleHasContainerQueries = (style) =>
  hasQueryOfKind(style, 'container');

/**
 * Which kinds of `@` block a style carries, in **one** pass over its keys —
 * a mask of the three below, or 0. What `_syncStyle` asks of every node on
 * every restyle, so it is asked once rather than once per kind.
 */
export const QUERY_SIZE = 1;
export const QUERY_SUPPORTS = 2;
export const QUERY_CONTAINER = 4;
const QUERY_KIND_BITS = {
  size: QUERY_SIZE,
  supports: QUERY_SUPPORTS,
  container: QUERY_CONTAINER,
};
export function queryKinds(style) {
  let kinds = 0;
  for (const key of Object.keys(style)) {
    if (!isQuery(key)) continue;
    const q = parseQuery(key);
    if (q) kinds |= QUERY_KIND_BITS[q.kind];
  }
  return kinds;
}

/** The container names a style asks about — `''` for the unnamed blocks —
 *  or null when it asks about none. */
export function containerQueryNames(style) {
  let names = null;
  for (const key of Object.keys(style)) {
    if (!isQuery(key)) continue;
    const q = parseQuery(key);
    if (q?.kind === 'container') (names ??= new Set()).add(q.name);
  }
  return names;
}

/**
 * Which of a style's container blocks match, as one string with a character
 * per block in declaration order. What a node remembers between layout
 * passes so a re-resolution runs only when an answer actually moved, and
 * what the oscillation check compares (nodes/queries.js `_resolveContainerQueries`).
 */
export function containerAnswers(style, containers) {
  let out = '';
  for (const key of Object.keys(style)) {
    if (!isQuery(key)) continue;
    const q = parseQuery(key);
    if (q?.kind !== 'container') continue;
    out += containers && sizeMatches(q, containers[q.name]) ? '1' : '0';
  }
  return out;
}

/** A style value is a container declaration: `true`, a name, or `false` to
 *  take one back from a style earlier in the array. */
export const isContainerDeclaration = (value) =>
  value === true ||
  value === false ||
  (typeof value === 'string' && CONTAINER_NAME.test(value));

/**
 * Merge the query blocks that match, in declaration order, over the base.
 * Size and capability blocks resolve in one pass so that ordering between
 * them is the order they were written in. Returns the style itself when
 * nothing matches, so the identity fast path survives the common case.
 *
 * `supports` is the map of capability answers, or null while they are still
 * unknown — in which case a capability block does not apply, which is the
 * safe way round: the fallback design is the one that works everywhere.
 */
/**
 * `resolveQueries` with only the size half, the shape this had before
 * capability blocks existed. Kept because `react-x11/style` is a public
 * entry and a registered element outside the package may be calling it.
 */
export function resolveSizeQueries(style, size) {
  return size ? resolveQueries(style, { size }) : style;
}

export function resolveQueries(
  style,
  { size = null, supports = null, containers = null } = {},
) {
  let out = style;
  for (const key of Object.keys(style)) {
    if (!isQuery(key)) continue;
    const q = parseQuery(key);
    if (!q || !queryMatches(q, size, supports, containers)) continue;
    if (out === style) out = { ...style };
    Object.assign(out, style[key]);
  }
  return out;
}

/**
 * `containers` maps a container name (`''` for the unnamed query) to that
 * container's size in the node's logical pixels; a name it does not hold is
 * a container the node has not got — above it, or laid out yet — and the
 * block does not apply. That is the rule that lets one component render
 * inside and outside a `sidebar` container with the same style.
 */
function queryMatches(q, size, supports, containers) {
  switch (q.kind) {
    case 'size':
      return Boolean(size) && sizeMatches(q, size);
    case 'container':
      return Boolean(containers) && sizeMatches(q, containers[q.name]);
    default:
      return Boolean(supports?.[q.feature]);
  }
}

const GRID_VALUES = new Set([...GRID_CONTAINER_PROPS, ...GRID_ITEM_PROPS]);

// The properties whose value is one colour.
const COLOR_PROPS = new Set([
  'backgroundColor',
  'borderColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderStartColor',
  'borderEndColor',
  'outlineColor',
  'color',
]);

/** …and the ones a node paints with, as against `color`, the ink itself. */
const PAINTED_COLOR_PROPS = [...COLOR_PROPS].filter((key) => key !== 'color');

/**
 * Whether this style paints anything in the node's ink — a colour that is
 * `currentColor`, a gradient stop that is, or a shadow that names no colour
 * of its own. Such a node repaints when its ink moves, which nothing in its
 * own style says (`NodeCascade._retext`): a `:hover { color }` on the row
 * around it is where the change was written.
 *
 * Asked only once the ink has moved, of a node that has resolved one, so a
 * style swap pays nothing for it.
 */
export function paintsCurrentColor(style) {
  for (const key of PAINTED_COLOR_PROPS) {
    if (isCurrentColor(style[key])) return true;
  }
  if (mentionsCurrentColor(style.backgroundImage)) return true;
  const shadow = style.boxShadow;
  if (typeof shadow !== 'string' || shadow === 'none') return false;
  return Boolean(shadowSpecs(shadow)?.some((s) => s.color === null));
}

/**
 * The style values that are a small language rather than a number — a
 * gradient, a shadow, and grid's track lists, areas and lines — and
 * therefore the ones that can be *wrong* rather than merely absent. Parsed in
 * development wherever they are written — including inside a state block,
 * which is the half of the surface a `continue` used to skip — so the error
 * naming the property and the expected spelling arrives at the call site
 * instead of as a blank panel three commits later. A grid value goes through
 * the parser the layout itself runs (src/grid.js), so the two agree.
 *
 * A colour is the smallest of these languages and is checked the same way,
 * on its own and inside a gradient or a shadow: `'nonsense'` or `7` used to
 * pass here and throw from the frame, where no boundary could catch it.
 * Tokens are still unresolved here (`$accent` is a colour as far as the
 * grammar is concerned), so a colour is checked only where it is written
 * out; one a token resolves to is dropped at the paint if it does not parse
 * (`isColor`), since a theme is not a call site.
 */
// `visibility`'s keywords. No `'collapse'`: on the web it means
// `display: 'none'` for a table row and `'hidden'` for everything else, and
// both of those are already a word here.
const VISIBILITIES = new Set(['visible', 'hidden']);
const WINDOW_DRAGS = new Set(['drag', 'no-drag']);

function validateValue(key, value, where) {
  // A shorthand — or a longhand written with several values, `padding:
  // '8px 16px'` — is read the way the funnel will expand it, a `$token`
  // standing in for one value of whatever it resolves to. A whole token is
  // one value of a shape nobody knows yet, and is answered by the frame.
  if (isShorthandValue(key, value)) {
    if (isToken(value)) return;
    try {
      checkShorthand(key, value);
    } catch (err) {
      throw locate(err, where);
    }
    return;
  }
  // A length written as a string is read into the number it means before
  // anything below looks at it, so `'12px'` passes where 12 does and `'2em'`
  // is an error naming its unit — yoga's own setters read it as 2.
  if (
    LENGTH_FORMS.has(key) &&
    typeof value === 'string' &&
    value !== '' &&
    !isToken(value) &&
    !mentionsToken(value)
  ) {
    try {
      // relative units resolve against the probe: the question here is
      // whether the value reads, and what it comes to is the node's to say
      value = readLength(key, value, undefined, PROBE);
    } catch (err) {
      throw locate(err, where);
    }
    // a percentage radius is of the box, and read where the corner is drawn
    if (key === 'borderRadius') return;
  }
  if (key === 'lineHeight') {
    if (
      value == null ||
      value === '' ||
      isToken(value) ||
      mentionsToken(value)
    ) {
      return;
    }
    try {
      readLineHeight(value, PROBE);
    } catch (err) {
      throw locate(err, where);
    }
    return;
  }
  if (key === 'windowDrag') {
    if (value == null || WINDOW_DRAGS.has(value) || isToken(value)) return;
    throw new Error(
      `react-x11: invalid windowDrag ${JSON.stringify(value)} in ${where} ` +
        `(expected 'drag' or 'no-drag')`,
    );
  }
  if (key === 'borderStyle') {
    if (value == null || LINE_STYLES.has(value) || isToken(value)) return;
    throw new Error(
      `react-x11: invalid borderStyle ${JSON.stringify(value)} in ${where} ` +
        `(expected ${[...LINE_STYLES].map((v) => `'${v}'`).join(' or ')}` +
        (value === 'none' || value === 'hidden'
          ? ' — a box with no border is borderWidth: 0)'
          : ')'),
    );
  }
  const text = TEXT_VALUE_CHECKS.get(key);
  if (text !== undefined) {
    // unset, the way a conditional writes it
    if (value == null || value === '' || isToken(value)) return;
    const [valid, expected] = text;
    if (!valid(value)) {
      throw new Error(
        `react-x11: invalid ${key} ${JSON.stringify(value)} in ${where} ` +
          `(expected ${expected})`,
      );
    }
    return;
  }
  if (COLOR_PROPS.has(key)) {
    // unset, the way a conditional writes it — `on ? accent : undefined`,
    // or `''`, which has always painted nothing
    if (value == null || value === '') return;
    if (isColor(value) || isToken(value) || mentionsToken(value)) return;
    // the node's own ink, resolved where it is painted — and on `color`
    // itself, the ink it inherits, which is what CSS makes of it there
    if (isCurrentColor(value)) return;
    throw new Error(
      `react-x11: invalid ${key} ${JSON.stringify(value)} in ${where} ` +
        "(expected a CSS colour — '#2980b9', 'tomato', 'rgba(0, 0, 0, 0.5)', " +
        "'transparent' or 'currentColor' — or a $token)",
    );
  }
  if (key === 'letterSpacing') {
    if (
      value != null &&
      !(typeof value === 'number' && Number.isFinite(value)) &&
      !isToken(value)
    ) {
      throw new Error(
        `react-x11: invalid letterSpacing ${JSON.stringify(value)} in ${where} ` +
          '(expected a number of pixels, like letterSpacing: 1.5, or a $token)',
      );
    }
    return;
  }
  if (key === 'fontVariantNumeric') {
    if (
      value != null &&
      numericVariantTags(value) === null &&
      !isToken(value)
    ) {
      throw new Error(
        `react-x11: invalid fontVariantNumeric ${JSON.stringify(value)} in ` +
          `${where} (expected 'normal', or keywords from ` +
          `${Object.keys(NUMERIC_VARIANTS).join(', ')} with at most one of ` +
          'lining/oldstyle, proportional/tabular and diagonal/stacked, like ' +
          "'tabular-nums' or 'tabular-nums slashed-zero')",
      );
    }
    return;
  }
  if (key === 'fontFeatureSettings') {
    if (value != null && !isFeatureSettings(value) && !isToken(value)) {
      throw new Error(
        `react-x11: invalid fontFeatureSettings ${JSON.stringify(value)} in ` +
          `${where} (expected four-letter OpenType tags — an array of tags to ` +
          "turn on, ['tnum'], or an object of tag to on/off or an alternate, " +
          '{ tnum: true, liga: false, salt: 2 })',
      );
    }
    return;
  }
  if (key === 'objectFit') {
    if (value == null || OBJECT_FITS.includes(value) || isToken(value)) return;
    throw new Error(
      `react-x11: invalid objectFit ${JSON.stringify(value)} in ${where} ` +
        `(expected ${OBJECT_FITS.map((v) => `'${v}'`).join(', ')})`,
    );
  }
  if (key === 'visibility') {
    // unset, the way a conditional writes it: `hovered ? undefined : 'hidden'`
    if (value == null || VISIBILITIES.has(value) || isToken(value)) return;
    throw new Error(
      `react-x11: invalid visibility ${JSON.stringify(value)} in ${where} ` +
        "(expected 'visible' or 'hidden'" +
        (value === 'collapse'
          ? " — a box that gives up its space is display: 'none')"
          : value === false || value === 'none'
            ? " — visibility: 'hidden' keeps the box, display: 'none' removes it)"
            : ')'),
    );
  }
  if (key === 'opacity') {
    // unset, the way a conditional writes it: `opacity: dim ? 0.5 : undefined`
    if (value == null) return;
    // A string that is not a token is the one mistake worth stopping for:
    // `'50%'` or `'0.5'` would otherwise compare as not-below-1 and paint
    // the node fully opaque, silently. A number outside 0..1 is clamped
    // where it is painted, as CSS clamps it.
    if (
      !(typeof value === 'number' && !Number.isNaN(value)) &&
      !isToken(value)
    ) {
      throw new Error(
        `react-x11: invalid opacity ${JSON.stringify(value)} in ${where} ` +
          '(expected a number from 0 to 1 — opacity: 0.5 is half — or a $token)',
      );
    }
    return;
  }
  // A layout value the layout cannot take — `width: 'hidden'`, `padding:
  // 'auto'`, `flexDirection: 'sideways'` — throws where it is applied, and
  // inside a query block that is a frame, not a commit: a block that starts
  // matching on a resize took the process down. So it is asked here, of the
  // same appliers, wherever it is written. A `$token` is not a length until
  // it resolves, and is answered by the frame then (`_sizeQueriesChanged`).
  const refused =
    isToken(value) || mentionsToken(value) ? null : layoutRefusal(key, value);
  if (refused) {
    // an enum's own message lists the choices; yoga's names only itself
    if (refused.message.startsWith('react-x11:')) throw locate(refused, where);
    const auto = layoutRefusal(key, 'auto') === null ? ", or 'auto'" : '';
    throw new Error(
      `react-x11: invalid ${key} ${JSON.stringify(value)} in ${where} ` +
        "(expected a number of logical pixels, like 12 or '12px', or a " +
        `percentage like '50%'${auto})`,
    );
  }
  const grid = GRID_VALUES.has(key);
  if (!grid && key !== 'backgroundImage' && key !== 'boxShadow') return;
  try {
    if (grid) validateGridValue(key, value);
    else if (key === 'backgroundImage') parseLinearGradient(value);
    else parseBoxShadow(value);
  } catch (err) {
    // the parser names the property and the grammar; only the call site is
    // missing, and it is what turns the message into a place to look
    err.message += `\n  in ${where}`;
    throw err;
  }
}

const ALGORITHM_NAME = /^[A-Za-z_][\w-]*$/;

/** A plain object of options — what `layoutItem` is, and what a `layout` or
 *  a registered `position` written with its options is. */
const isOptionBag = (v) =>
  v == null || (typeof v === 'object' && !Array.isArray(v));

/** A `layout` / `position` value: a name, or one written with its options —
 *  `'masonry'`, `{ name: 'masonry', columns: 3 }`. Whether the name is
 *  registered is the node's to find out when it resolves the style: an
 *  algorithm may be registered after the style that names it is written. */
const isAlgorithm = (v) =>
  v == null ||
  (typeof v === 'string' && ALGORITHM_NAME.test(v)) ||
  (isOptionBag(v) && typeof v.name === 'string' && ALGORITHM_NAME.test(v.name));

const CORNERS =
  'corners are not rounded one at a time yet; borderRadius rounds all four';
const PICTURE =
  'a box paints a colour and a gradient; a picture is an <image>, fitted ' +
  'with objectFit';

/**
 * The CSS and React Native names an app reaches for that are not properties
 * here, and what to write instead. Each is the property somebody coming from
 * the web or from React Native writes first — the ones a typo's distance
 * cannot find, because the right answer is a different word.
 */
const INSTEAD = {
  font:
    'the font shorthand is not supported; write fontSize, fontFamily, ' +
    'fontWeight, fontStyle and lineHeight',
  paddingHorizontal:
    "that is React Native's name; write paddingInline (start and end), or " +
    'paddingLeft and paddingRight',
  paddingVertical: "that is React Native's name; write paddingBlock",
  marginHorizontal:
    "that is React Native's name; write marginInline (start and end), or " +
    'marginLeft and marginRight',
  marginVertical: "that is React Native's name; write marginBlock",
  insetInline: 'write start and end',
  insetBlock: 'write top and bottom',
  borderTopLeftRadius: CORNERS,
  borderTopRightRadius: CORNERS,
  borderBottomLeftRadius: CORNERS,
  borderBottomRightRadius: CORNERS,
  boxSizing: 'every box is border-box here, so there is nothing to set',
  whiteSpace:
    "write textWrap: 'nowrap' to keep text on one line, and " +
    "whiteSpaceCollapse: 'break-spaces' for a <textarea>'s spaces",
  placeItems: 'write alignItems and justifyItems',
  placeContent: 'write alignContent and justifyContent',
  placeSelf: 'write alignSelf and justifySelf',
  backgroundSize: PICTURE,
  backgroundPosition: PICTURE,
  backgroundRepeat: PICTURE,
  textDecoration: 'text decorations are not supported',
};

/** Edit distance, for "did you mean": two names one or two keystrokes
 *  apart, which is what a typo is. */
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }
  return prev[b.length];
}

/**
 * What to say after "unknown style property": the camelCase spelling of a
 * kebab-case name, what to write instead of a name with no property here,
 * or the nearest property names. Empty when none of those finds anything —
 * a name nothing is near is better left unanswered than guessed at.
 */
function unknownPropertyHint(key) {
  const camel = key.includes('-')
    ? key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    : key;
  if (camel !== key && STYLE_PROPS.has(camel)) {
    return ` — style names are camelCase: ${camel}`;
  }
  if (Object.hasOwn(INSTEAD, camel)) return ` — ${INSTEAD[camel]}`;
  const lower = camel.toLowerCase();
  const reach = camel.length <= 5 ? 1 : 2;
  const near = [];
  for (const name of STYLE_PROPS) {
    if (Math.abs(name.length - camel.length) > reach) continue;
    const d =
      name.toLowerCase() === lower
        ? 0
        : editDistance(lower, name.toLowerCase());
    if (d <= reach) near.push([d, name]);
  }
  if (near.length === 0) return '';
  near.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  const names = near.slice(0, 3).map(([, name]) => name);
  return ` — did you mean ${names.join(' or ')}?`;
}

function validateStyle(style, where, nested = false) {
  for (const key of Object.keys(style)) {
    if (isQuery(key)) {
      if (!parseQuery(key)) {
        throw new Error(
          `react-x11: bad query "${key}" in ${where} (expected a size query ` +
            'like "@width >= 600", a container query like ' +
            '"@container width >= 400" or "@container sidebar width >= 400", ' +
            'or a capability query like ' +
            `"@supports ${SUPPORTS_FEATURES.join('" / "@supports ')}")`,
        );
      }
      validateStyle(style[key] ?? {}, `${where} ${key}`, true);
      continue;
    }
    if (isState(key)) {
      if (!STATE_KEYS.includes(key)) {
        throw new Error(
          `react-x11: unknown style state "${key}" in ${where} ` +
            `(expected one of ${STATE_KEYS.join(', ')})`,
        );
      }
      for (const inner of Object.keys(style[key] ?? {})) {
        if (STATE_PROPS.has(inner)) {
          validateValue(inner, style[key][inner], `${where} ${key}`);
          continue;
        }
        throw new Error(
          `react-x11: "${inner}" is not allowed inside "${key}" in ${where}. ` +
            'State blocks may only change paint properties ' +
            `(${[...STATE_PROPS].join(', ')}) — anything that reflows the ` +
            'tree on hover belongs in React state.',
        );
      }
      continue;
    }
    if (!STYLE_PROPS.has(key)) {
      throw new Error(
        `react-x11: unknown style property "${key}" in ${where}` +
          unknownPropertyHint(key),
      );
    }
    // The one style value that describes motion rather than a state, so the
    // one whose mistakes are invisible: a loop with a bad `to` does not draw
    // anything wrong, it simply never moves.
    if (key === 'animation') animationsOf(style, where, 1, PROBE);
    validateValue(key, style[key], where);
    if (key === 'container' && !isContainerDeclaration(style[key])) {
      throw new Error(
        `react-x11: invalid container ${JSON.stringify(style[key])} in ` +
          `${where} (expected true, or a name like 'sidebar' — letters, ` +
          "digits, '_' and '-', not starting with a digit)",
      );
    }
    if (key === 'layout' && !isAlgorithm(style[key])) {
      throw new Error(
        `react-x11: invalid layout ${JSON.stringify(style[key])} in ${where} ` +
          "(expected a registered name like 'masonry', or { name: 'masonry' } " +
          "with the layout's options beside it)",
      );
    }
    if (key === 'position' && !isAlgorithm(style[key])) {
      throw new Error(
        `react-x11: invalid position ${JSON.stringify(style[key])} in ` +
          `${where} (expected 'static', 'relative', 'absolute', 'sticky', or ` +
          'a position registered with registerPosition — its name, or ' +
          "{ name: '…' } with its options beside it)",
      );
    }
    if (key === 'layoutItem' && !isOptionBag(style[key])) {
      throw new Error(
        `react-x11: invalid layoutItem ${JSON.stringify(style[key])} in ` +
          `${where} (expected an object of the options the layout arranging ` +
          'this node reads, like { span: 2 })',
      );
    }
  }
  // what no single value can be wrong about on its own: two line styles on
  // one box. Once, on the whole style, which is where its blocks are.
  if (!nested) {
    const problem = borderProblem(style);
    if (problem) throw new Error(`${problem}\n  in ${where}`);
  }
}

/**
 * Flatten a style prop — an object, or a nested array of them with falsy
 * entries skipped, later entries winning:
 *
 *   style={[styles.card, isWide && styles.wide, { padding: 4 }]}
 *
 * This is what replaces the cascade: precedence is written at the call
 * site instead of being resolved by specificity.
 */
export function flattenStyle(style, into) {
  if (!style) return into ?? EMPTY_STYLE;
  if (Array.isArray(style)) {
    const acc = into ?? {};
    for (const entry of style) flattenStyle(entry, acc);
    return acc;
  }
  // a lone object is returned as-is: no copy, and `===` still identifies a
  // hoisted style across renders
  if (!into) return style;
  for (const key of Object.keys(style)) {
    // a state or query block merges with one already collected rather than
    // replacing it, so [{':hover': {color}}, {':hover': {backgroundColor}}]
    // keeps both — and so does the same '@width >= 600' key written twice
    into[key] =
      (isState(key) || isQuery(key)) && into[key]
        ? { ...into[key], ...style[key] }
        : style[key];
  }
  return into;
}

export const EMPTY_STYLE = Object.freeze({});

/**
 * Declare styles once, outside render. Identity is the point: a hoisted
 * style object lets the renderer skip an update with a `===` check, the
 * same reason RN's StyleSheet.create exists now that its id registry is
 * gone. It also validates keys, which a bare object literal cannot.
 */
export function createStyles(sheet) {
  for (const name of Object.keys(sheet)) {
    validateStyle(sheet[name], `styles.${name}`);
    Object.freeze(sheet[name]);
  }
  return Object.freeze(sheet);
}

/**
 * Overlay the active state blocks on a flattened style, lowest precedence
 * first (hover < focus < active < disabled — a disabled control must never
 * look hovered). Returns the base object itself when no state is active,
 * so the common case allocates nothing and stays `===`-comparable.
 */
export function resolveStyleStates(style, states) {
  let resolved = style;
  for (const key of STATE_KEYS) {
    const block = style[key];
    if (!block || !states[key]) continue;
    if (resolved === style) resolved = { ...style };
    Object.assign(resolved, block);
  }
  return resolved;
}

/** Does this style react to node state at all? */
export function hasStateStyles(style) {
  for (const key of STATE_KEYS) if (style[key]) return true;
  return false;
}

/**
 * Style properties a transition can animate: numbers and colours. Enums
 * (`flexDirection`), `zIndex` (restacking every frame is not an animation)
 * and `transition` itself are excluded — a change to those snaps.
 */
const NOT_ANIMATABLE = new Set([
  'transition',
  // the loop declaration itself: it is an object, and what it describes is
  // already a value changing over time
  'animation',
  // Both are strings that describe several numbers and a colour at once, and
  // `interpolate` works on one value. They snap, which for a state change is
  // what the shorter durations look like anyway; a card that wants to *rise*
  // on hover transitions its `borderColor` or its background beside them.
  'backgroundImage',
  'boxShadow',
  'zIndex',
  'direction',
  'flexDirection',
  'justifyContent',
  'alignItems',
  'alignSelf',
  'alignContent',
  'flexWrap',
  'position',
  'display',
  'overflow',
  'cursor',
  'pointerEvents',
  'windowDrag',
  // a keyword, and a subtree is drawn or it is not: it snaps
  'visibility',
  'borderStyle',
  // a keyword: there is no halfway between filling a box and covering it
  'objectFit',
  'fontFamily',
  'fontWeight',
  'fontStyle',
  // a keyword and a bag of tags: there is no halfway figure
  'fontVariantNumeric',
  'fontFeatureSettings',
  'textAlign',
  // nothing is drawn from it, so there is no frame in which a halfway value
  // would be visible — and it may be an object, which does not lerp
  'hitSlop',
  // a grid's tracks and a child's lines: a count of 3.5 columns, or line
  // 2.5, is no grid at all, and a track list is a string
  ...GRID_CONTAINER_PROPS,
  ...GRID_ITEM_PROPS,
  // A shorthand never reaches a running style — the funnel has expanded it
  // into longhands, which are what animate — so a loop on one would run a
  // property nobody reads. A `transition` keyed by one still reaches its
  // longhands (`transitionFor`).
  ...SHORTHAND_PROPS,
]);

export const isAnimatableProp = (name) =>
  STYLE_PROPS.has(name) && !NOT_ANIMATABLE.has(name);

/**
 * `transition: 150` — every animatable property that changes, over 150ms.
 * `transition: { backgroundColor: 150 }` — only these, with their own
 * durations. Returns the duration in ms, or 0.
 *
 * A duration keyed by a shorthand is its longhands', the nearest shorthand
 * first, as in CSS: `transition: { border: 150 }` fades a `borderColor`
 * that `border: '1px solid …'` set, and `{ padding: 200 }` moves each side a
 * `padding: '8px 16px'` expanded into. The longhand's own entry wins.
 */
export function transitionFor(style, prop) {
  const t = style.transition;
  if (t == null || !isAnimatableProp(prop)) return 0;
  if (typeof t === 'number') return t;
  if (t[prop] != null) return t[prop];
  for (const shorthand of SHORTHANDS_OF.get(prop) ?? []) {
    if (t[shorthand] != null) return t[shorthand];
  }
  return 0;
}

/**
 * The easing curves an `animation` can name. `transition` has one fixed
 * ease-out and keeps it — a change that ends looks right slowing into its
 * new value — but a loop is a different shape: ease-out on a cycle that
 * restarts reads as a stutter at the wrap, so the default here is `linear`
 * and the curve is the author's to pick.
 */
const EASINGS = {
  linear: (t) => t,
  'ease-in': (t) => t ** 3,
  'ease-out': (t) => 1 - (1 - t) ** 3,
  'ease-in-out': (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
};

export const EASING_NAMES = Object.freeze(Object.keys(EASINGS));

/**
 * The same curves as cubic-bezier control points, for a presenter whose
 * render server evaluates them itself (src/cocoa/presenter.js). The two
 * evaluators have to agree on one declaration, and they do: each polynomial
 * above and its bezier twin differ by at most 0.01 over the unit interval
 * (test/style.test.js pins it). Core Animation's *named* curves are not
 * these — its `easeOut` is (0, 0, 0.58, 1), 0.22 away from `ease` at
 * t = 0.35 — which is why the presenter sends points rather than names. A
 * new easing lands in both tables or in neither.
 */
export const EASING_CONTROL_POINTS = Object.freeze({
  linear: Object.freeze([0, 0, 1, 1]),
  'ease-in': Object.freeze([0.32, 0, 0.67, 0]),
  'ease-out': Object.freeze([0.33, 1, 0.68, 1]),
  'ease-in-out': Object.freeze([0.65, 0, 0.35, 1]),
});

/** A value that is still a `$token` reference, or mentions one. */
const unresolvedValue = (v) => isToken(v) || mentionsToken(v);

// Parsed `animation` objects, keyed by the object itself: a hoisted style
// parses once for the process, an inline one once per render. What is cached
// is the *declaration* — `from` may still be defaulting to the property's
// declared value, which belongs to the style rather than to this object.
const parsedAnimations = new WeakMap();

/**
 * `animation` — a property that travels between two values and keeps doing
 * it, as against `transition`, which is how long it takes to arrive
 * somewhere and is over when it gets there.
 *
 * ```js
 * animation: { left: { from: '-40%', to: '100%', duration: 1100 } }
 * ```
 *
 * Per property rather than one config for the object, because the two things
 * a loop needs — where it goes from and where it goes to — are per property
 * already, and a shared `duration` would only be a shorthand for writing it
 * twice.
 *
 * `from` defaults to what the style declares for that property, so a pulse
 * reads as the resting value plus where it goes:
 *
 * ```js
 * { backgroundColor: theme.track,
 *   animation: { backgroundColor: { to: theme.accent, duration: 900,
 *                                   alternate: true } } }
 * ```
 *
 * Everything wrong with a declaration throws here rather than showing up as
 * a thing that does not move: a loop nobody wrote a stop for is exactly the
 * feature where silence is unreadable.
 */
/** What one property's loop may say. */
const LOOP_OPTIONS = ['from', 'to', 'duration', 'easing', 'alternate', 'delay'];

/**
 * One end of a loop on a length, read the way the style's own value is:
 * `'12px'` travels as 12. A percentage stays one, since two of them have a
 * midpoint of their own; a value the grammar refuses is left as written, for
 * the midpoint check to name.
 */
function loopEnd(prop, value, units) {
  if (!LENGTH_FORMS.has(prop) || typeof value !== 'string') return value;
  if (isToken(value) || mentionsToken(value)) return value;
  try {
    return readLength(prop, value, undefined, units);
  } catch {
    return value;
  }
}

function parseAnimation(spec, where) {
  if (typeof spec !== 'object' || spec === null || Array.isArray(spec)) {
    throw new Error(
      `react-x11: invalid animation ${JSON.stringify(spec)} in ${where} ` +
        "(expected { property: { to, duration } }, e.g. { left: { from: '0%', " +
        "to: '100%', duration: 900 } })",
    );
  }
  const entries = [];
  for (const prop of Object.keys(spec)) {
    const at = `"${prop}" in ${where}`;
    if (!isAnimatableProp(prop)) {
      throw new Error(
        `react-x11: ${at} cannot be animated — a loop interpolates, and ` +
          'this property has no midpoint between two values.',
      );
    }
    const entry = spec[prop];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(
        `react-x11: invalid animation for ${at} — expected ` +
          '{ from?, to, duration, easing?, alternate?, delay? }, got ' +
          JSON.stringify(entry),
      );
    }
    for (const key of Object.keys(entry)) {
      if (!LOOP_OPTIONS.includes(key)) {
        throw new Error(
          `react-x11: unknown animation option "${key}" for ${at} ` +
            `(expected ${LOOP_OPTIONS.join(', ')})`,
        );
      }
    }
    if (entry.to === undefined) {
      throw new Error(`react-x11: animation for ${at} has no "to" value`);
    }
    if (
      typeof entry.duration !== 'number' ||
      !Number.isFinite(entry.duration) ||
      entry.duration <= 0
    ) {
      throw new Error(
        `react-x11: animation for ${at} needs a positive "duration" in ms, ` +
          `got ${JSON.stringify(entry.duration)}`,
      );
    }
    const easing = entry.easing ?? 'linear';
    if (!Object.hasOwn(EASINGS, easing)) {
      throw new Error(
        `react-x11: unknown animation easing ${JSON.stringify(easing)} for ` +
          `${at} (expected one of ${EASING_NAMES.join(', ')})`,
      );
    }
    const delay = entry.delay ?? 0;
    if (typeof delay !== 'number' || !Number.isFinite(delay)) {
      throw new Error(
        `react-x11: animation for ${at} needs "delay" in ms — before the ` +
          'loop starts, or negative to start it that far in — got ' +
          JSON.stringify(entry.delay),
      );
    }
    entries.push({
      prop,
      from: entry.from,
      to: entry.to,
      duration: entry.duration,
      easing,
      ease: EASINGS[easing],
      alternate: Boolean(entry.alternate),
      delay,
    });
  }
  return entries;
}

/**
 * The loops a style declares, with `from` resolved against the style itself
 * and both ends checked for a midpoint. Null when there are none, so the
 * common case allocates nothing.
 */
export function animationsOf(
  style,
  where = 'a style',
  scale = 1,
  units = null,
) {
  const spec = style.animation;
  if (spec == null) return null;
  let parsed = parsedAnimations.get(spec);
  if (!parsed) {
    parsed = parseAnimation(spec, where);
    parsedAnimations.set(spec, parsed);
  }
  if (parsed.length === 0) return null;
  return parsed.map((entry) => {
    // The declared ends, read the way the style's own value is: `'12px'`
    // travels as 12, and a relative length — `'2em'`, `'50vw'` — as what
    // it comes to for this node, which is why it is read here rather than
    // in the parse the declaration is cached by.
    if (LENGTH_FORMS.has(entry.prop)) {
      const from = loopEnd(entry.prop, entry.from, units);
      const to = loopEnd(entry.prop, entry.to, units);
      if (from !== entry.from || to !== entry.to)
        entry = { ...entry, from, to };
    }
    // The display scale, only where the caller says the style is already in
    // device pixels (`_syncLoops` passes the node's). The declared ends are
    // logical like everything an app writes; a `from` *defaulted* from the
    // style is a device value already and is left alone — which is why the
    // scaling happens here, where the two can still be told apart.
    if (scale !== 1 && SCALED_LENGTHS.has(entry.prop)) {
      entry = {
        ...entry,
        ...(typeof entry.from === 'number' && { from: entry.from * scale }),
        ...(typeof entry.to === 'number' && { to: entry.to * scale }),
      };
    }
    const from =
      entry.from === undefined
        ? loopEnd(entry.prop, style[entry.prop], units)
        : entry.from;
    if (from === undefined) {
      throw new Error(
        `react-x11: animation for "${entry.prop}" in ${where} has no "from" ` +
          'value and the style does not declare one to start from',
      );
    }
    // A `$token` is not a colour yet — `validateStyle` runs where the style
    // is written, which is before the node has an ancestry to resolve
    // against. The check is not skipped, only deferred: `_syncStyle`
    // resolves the tokens and comes back through here with real values.
    const resolved = from === entry.from ? entry : { ...entry, from };
    if (unresolvedValue(from) || unresolvedValue(entry.to)) return resolved;
    if (isCurrentColor(from) || isCurrentColor(entry.to)) {
      throw new Error(
        `react-x11: animation for "${entry.prop}" in ${where} runs to or ` +
          'from currentColor, which a loop cannot hold still: its ends are ' +
          'fixed for as long as it runs, and currentColor is whatever the ink ' +
          'is. Name the colour — or loop `color` instead, and the ' +
          `${entry.prop} written as currentColor follows it every frame.`,
      );
    }
    if (interpolate(from, entry.to, 0.5) === null) {
      throw new Error(
        `react-x11: animation for "${entry.prop}" in ${where} has no ` +
          `midpoint between ${JSON.stringify(from)} and ` +
          `${JSON.stringify(entry.to)} — a loop interpolates, so both ends ` +
          'have to be numbers, colours, or percentages of the same unit.',
      );
    }
    return resolved;
  });
}

/** Whether two resolved loop declarations describe the same motion — what
 *  decides between letting a running loop keep its phase and starting it
 *  again from the top. A re-render that produces an equal declaration must
 *  not make the animation jump. */
export function sameAnimation(a, b) {
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.duration === b.duration &&
    a.easing === b.easing &&
    a.alternate === b.alternate &&
    a.delay === b.delay
  );
}

/**
 * Where a loop is at `elapsed` ms after it started. Pure, and the whole of
 * the looping: the phase comes from a modulo of the elapsed time rather than
 * from a per-cycle restart, so a bar that has been spinning for an hour is
 * exactly where the clock says and no rounding has accumulated.
 *
 * The delay is where the loop's own time starts: `from` until a positive one
 * has passed, and already that far in for a negative one — CSS's
 * `animation-delay` with `animation-fill-mode: backwards`, which is also
 * what Core Animation shows for the same declaration.
 */
export function animationValueAt(spec, elapsed) {
  const cycles = Math.max(0, elapsed - spec.delay) / spec.duration;
  let t = cycles % 1;
  if (spec.alternate && Math.floor(cycles) % 2 === 1) t = 1 - t;
  return interpolate(spec.from, spec.to, spec.ease(t)) ?? spec.from;
}

const PERCENT = /^\s*(-?\d+(?:\.\d+)?)%\s*$/;

const rgba = (c) =>
  c &&
  `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${c[3]})`;

/**
 * Interpolate one style value. Numbers lerp; two percentages of the same
 * unit lerp as numbers and come back as a percentage, so a value expressed
 * against its container animates without anyone having to measure the
 * container; colours lerp per channel through ntk's own CSS colour parser,
 * so anything the paint path accepts animates. Anything else — `auto`, an
 * enum, a percentage against a pixel value — has no meaningful midpoint and
 * returns null, which the caller treats as a snap.
 *
 * The colours are parsed **straight**, not premultiplied. The result is
 * formatted back into an `rgba()` string, and that round trip only closes on
 * unassociated components: premultiplied ones get scaled by alpha a second
 * time when the paint path parses the string again, so a midpoint of a
 * translucent colour would come out darker than either end.
 */
export function interpolate(from, to, t) {
  if (typeof from === 'number' && typeof to === 'number') {
    return from + (to - from) * t;
  }
  if (typeof from === 'string' && typeof to === 'string') {
    // Percentages first, and only percentage against percentage: `'-40%'` to
    // `'100%'` is a number moving in the container's units, which is the one
    // way a loop can travel the width of something it never measured. Mixing
    // one with a pixel value is still a snap — the midpoint of `10` and
    // `'50%'` depends on a layout that has not run yet.
    const pa = PERCENT.exec(from);
    if (pa) {
      const pb = PERCENT.exec(to);
      if (!pb) return null;
      const value = Number(pa[1]) + (Number(pb[1]) - Number(pa[1])) * t;
      return `${Math.round(value * 1000) / 1000}%`;
    }
    if (PERCENT.test(to)) return null;
    const a = cssColorStraight(from);
    const b = cssColorStraight(to);
    if (!a || !b) return null;
    // Interpolate *premultiplied*, then divide the alpha back out, which is
    // what CSS does and for the same reason. `transparent` is black at zero
    // alpha, so lerping straight channels drags the colour towards black on
    // the way: half way from `transparent` to a near-white hover fill lands on
    // mid grey — 0.736 against 0.973 — and the curve is not even monotonic,
    // it darkens and then lightens again. That is the rectangle that flashes
    // when hover crosses two adjacent tabs, one fading out as the other fades
    // in, both passing through grey together.
    const alpha = a[3] + (b[3] - a[3]) * t;
    if (alpha <= 0) return 'rgba(0, 0, 0, 0)';
    const channel = (i) => {
      const from0 = a[i] * a[3];
      return (from0 + (b[i] * b[3] - from0) * t) / alpha;
    };
    return rgba([channel(0), channel(1), channel(2), alpha]);
  }
  return null;
}

/**
 * One more step in the direction `from` → `to`, clamped to the gamut.
 *
 * This is how a palette that named a hover and stopped there still gets a
 * pressed colour (`theme.js`): the press is the hover step taken twice. It
 * reads the *direction* rather than assuming one, so it darkens a light
 * theme and lightens a dark one without being told which it is — which is
 * the whole reason it is not a `darken(colour, 0.1)`.
 *
 * Straight components, like `interpolate`, and for the same round-trip
 * reason. Clamping is what extrapolation needs and interpolation does not:
 * two steps out of a near-white hover leaves the cube.
 */
export function stepBeyond(from, to) {
  const a = cssColorStraight(from);
  const b = cssColorStraight(to);
  if (!a || !b) return to;
  const step = (i) => Math.min(1, Math.max(0, b[i] + (b[i] - a[i])));
  return rgba([step(0), step(1), step(2), step(3)]);
}

/**
 * WCAG relative luminance — the perceptual lightness contrast is measured
 * in, which is not the mean of the channels: green carries most of it and
 * blue almost none, so `#0000ff` and `#00ff00` are worlds apart here and
 * three pixels apart in a channel average.
 */
function luminance(c) {
  const linear = (v) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
}

/**
 * Which of `inks` can be read on `fill` — the one with the most contrast,
 * WCAG's ratio.
 *
 * This is what keeps a palette from having to name the ink on every fill it
 * names. The two candidates a palette always has are its own `text` and its
 * own `background`, and one of them is readable on any fill by construction:
 * a fill light enough to swallow the light one is dark enough to show the
 * dark one. So `resolveTheme` derives `accentText` and the status inks from
 * the family colour, and a theme that names a yellow warning gets dark
 * letters on it without having thought about it.
 *
 * Ratio rather than a lightness threshold because a threshold is exactly the
 * thing that fails on the mid-tones: an accent at L*55 is on whichever side
 * of 50% the theme's own ink is not, and only a comparison knows which.
 *
 * Returns the first ink where a colour will not parse, which is the same
 * "keep going with what you were given" the rest of this file does.
 */
export function readableInk(fill, inks) {
  const bg = cssColorStraight(fill);
  if (!bg) return inks[0];
  const lb = luminance(bg);
  let best = inks[0];
  let bestRatio = -1;
  for (const ink of inks) {
    const c = cssColorStraight(ink);
    if (!c) continue;
    const li = luminance(c);
    const ratio = (Math.max(lb, li) + 0.05) / (Math.min(lb, li) + 0.05);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = ink;
    }
  }
  return best;
}

/**
 * A colour at a given opacity — `tint('#2980b9', 0.3)`.
 *
 * For fills that are drawn *under* text whose colour they do not control: a
 * selection highlight is the case, and an opaque one has to be chosen to
 * contrast with the ink on top of it, which cannot be done once for both a
 * light and a dark palette. A translucent one is chosen against the surface
 * instead, and the ink keeps whatever contrast it already had.
 */
export function tint(color, alpha) {
  const c = cssColorStraight(color);
  if (!c) return color;
  return rgba([c[0], c[1], c[2], c[3] * alpha]);
}

// The answer per spelling, kept apart from the parse's own cache because
// this is asked once a fill on every paint and wants no copy of the
// components. Bounded and dropped whole, like that one: a palette is a few
// dozen strings.
const colorAnswers = new Map();
const COLOR_ANSWERS_MAX = 512;

/**
 * Whether `value` is a colour the backends can paint: a string ntk's parser
 * reads, which is the grammar every context here parses with.
 *
 * What is not one is dropped where a style is painted, as CSS drops a
 * declaration it cannot parse — no fill, no stroke, the inherited ink for
 * text. The alternatives were worse and differed per backend: ntk throws
 * from the frame, taking the process with it, and the shared context paints
 * black. Development says so at the commit instead (`validateValue`).
 */
export function isColor(value) {
  if (typeof value !== 'string') return false;
  let known = colorAnswers.get(value);
  if (known === undefined) {
    known = cssColorStraight(value) !== null;
    if (colorAnswers.size >= COLOR_ANSWERS_MAX) colorAnswers.clear();
    colorAnswers.set(value, known);
  }
  return known;
}

// ease-out cubic: fast to start, settles gently — the shape almost every UI
// toolkit defaults to for state changes
export const ease = (t) => 1 - (1 - t) ** 3;
/** …and the same curve as control points, for the presenter (above). */
export const TRANSITION_CONTROL_POINTS = EASING_CONTROL_POINTS['ease-out'];

/**
 * Theme tokens. A style value of `'$name'` resolves against the nearest
 * `theme` prop above the node, so a style can be hoisted — declared once,
 * outside render, with no access to React context — and still follow the
 * theme. The sigil is what keeps it unambiguous: `'red'` is a CSS colour,
 * `'$red'` is a token.
 *
 * A token also resolves **inside** a value that is a small language of its
 * own — `linear-gradient($accent, $accentActive)`, `boxShadow: '0 2px 8px
 * $shadow'`. Those two are the whole reason: the point of the palette is
 * that a colour is named once, and a decoration that could not name one
 * would push every gradient in an app back into `useTheme()` and out of a
 * hoisted style. It is the same substitution either way, so the value that
 * *is* a token keeps its fast path and the value that *mentions* one goes
 * through the regexp.
 *
 * A whole token is `$name` and nothing else. A value that only *starts* with
 * one is a mention — `padding: '$gutter 0'`, `border: '$hairline solid
 * $border'` — which the shorthands made ordinary; reading it as one token
 * looked up a theme entry called `gutter 0`.
 */
const WHOLE_TOKEN = /^\$[A-Za-z_][A-Za-z0-9_-]*$/;
const isToken = (v) =>
  typeof v === 'string' &&
  v.charCodeAt(0) === 36 /* $ */ &&
  WHOLE_TOKEN.test(v);
/** `$name`, anywhere in a string. Deliberately the same grammar as a whole
 * token, so `'$accent'` and `'linear-gradient($accent, #000)'` cannot
 * disagree about what a name is. */
const TOKEN_IN_VALUE = /\$[A-Za-z_][A-Za-z0-9_-]*/g;
const mentionsToken = (v) =>
  typeof v === 'string' && v.includes('$') && !isToken(v);

/** The nested blocks a token can hide in, one level down: a state block or
 *  a query block, whose values are style values, and `animation`, whose
 *  values are the per-property declarations *whose* values are style
 *  values. All are walked by everything that looks for a `$name`, so a
 *  themed loop resolves by the same rules as a themed hover — and a themed
 *  wide layout too. The query blocks were missed: `'@width >= 600':
 *  { padding: '$gutter' }` handed yoga the string `'$gutter'` the moment
 *  it matched, which threw from the frame. */
const holdsStyle = (key) => isState(key) || isQuery(key);
const animationBlocks = (style) =>
  style.animation && typeof style.animation === 'object'
    ? Object.values(style.animation).filter((e) => e && typeof e === 'object')
    : [];

export function styleUsesTokens(style) {
  for (const key of Object.keys(style)) {
    const v = style[key];
    if (isToken(v) || mentionsToken(v)) return true;
    if (holdsStyle(key) && v && styleUsesTokens(v)) return true;
  }
  return animationBlocks(style).some(styleUsesTokens);
}

/** Every `$name` a style mentions. Not used internally any more — a token
 * that does not resolve now throws, naming itself — but it is part of the
 * style surface `src/style.js` publishes for tooling. */
export function tokenNames(style, out = new Set()) {
  for (const key of Object.keys(style)) {
    const v = style[key];
    if (isToken(v)) out.add(v);
    else if (mentionsToken(v))
      for (const m of v.match(TOKEN_IN_VALUE) ?? []) out.add(m);
    else if (holdsStyle(key) && v) tokenNames(v, out);
  }
  for (const block of animationBlocks(style)) tokenNames(block, out);
  return out;
}

// (style object, theme object) -> resolved style. Two hoisted styles under
// one theme therefore keep their identity across renders, which is what the
// `===` fast path in applyProps relies on.
const resolvedCache = new WeakMap();

/**
 * Before a node is attached it has no ancestors and so no theme yet — one
 * commit tick, but long enough for yoga to be handed a `'$gutter'`. Drop
 * the token-valued properties until the real value is known; the node
 * restyles on attach.
 */
export function stripTokens(style) {
  const out = {};
  for (const key of Object.keys(style)) {
    const v = style[key];
    // a value that *mentions* a token goes too, and whole: half a gradient
    // is not a gradient, and the node restyles on attach either way
    if (isToken(v) || mentionsToken(v)) continue;
    // …and so does a loop with a token at either end, whole: a declaration
    // missing one of its two values is not a shorter animation, it is one
    // that would throw for having no midpoint.
    if (key === 'animation' && animationBlocks(style).some(styleUsesTokens)) {
      continue;
    }
    out[key] = holdsStyle(key) && v ? stripTokens(v) : v;
  }
  return out;
}

/**
 * `strict` says the node's ancestry is complete, so a token that does not
 * resolve is a mistake. While a subtree is still being built its nodes can
 * see only part of their ancestry — the theme two levels up does not exist
 * for them yet — so resolution there is provisional.
 *
 * Both cases drop the property, because a value is either resolved or absent
 * and `'$textMuted1'` is not a colour. What `strict` changes is whether
 * anyone hears about it: mistakes are pushed onto `problems` and the caller
 * decides what one costs. Resolving itself never throws — it runs from a
 * commit and from an X event alike, and only the caller knows whether React
 * is on the stack to route a throw to a boundary (src/nodes/cascade.js).
 *
 * A cache hit replays the problems it recorded, so the second node to wear a
 * misspelled shared style is reported like the first.
 */
export function resolveTokens(
  style,
  theme,
  where = 'style',
  strict = true,
  problems = null,
) {
  if (!theme) return stripTokens(style);
  let byTheme = strict ? resolvedCache.get(style) : null;
  if (strict && !byTheme) resolvedCache.set(style, (byTheme = new WeakMap()));
  const hit = byTheme?.get(theme);
  if (hit) {
    if (problems && hit.problems) problems.push(...hit.problems);
    return hit.out;
  }

  // collected here rather than pushed straight to `problems` so the cache
  // entry can keep them: the caller that misses is not the only one to hear
  const found = strict ? [] : null;
  const out = {};
  for (const key of Object.keys(style)) {
    const v = style[key];
    if (isToken(v)) {
      const name = v.slice(1);
      if (name in theme) {
        out[key] = theme[name];
        continue;
      }
      if (strict) found.push(unknownToken(v, theme, where));
    } else if (mentionsToken(v)) {
      let unknown = null;
      const substituted = v.replace(TOKEN_IN_VALUE, (token) => {
        const name = token.slice(1);
        if (name in theme) return theme[name];
        unknown ??= token;
        return token;
      });
      // Same rule as a whole-value token, one level down: unknown is a
      // mistake once the ancestry is complete, and provisional before that —
      // and a half-substituted gradient is dropped rather than painted,
      // since `$accent` is not a colour and the parse would fail at the
      // frame instead of at the style.
      if (!unknown) out[key] = substituted;
      else if (strict) {
        found.push(unknownToken(unknown, theme, `${where} ${key}`));
      }
    } else if (holdsStyle(key) && v) {
      out[key] = resolveTokens(v, theme, `${where} ${key}`, strict, found);
    } else if (key === 'animation' && v && typeof v === 'object') {
      const loops = {};
      let incomplete = false;
      for (const prop of Object.keys(v)) {
        const entry = v[prop];
        if (!entry || typeof entry !== 'object') {
          loops[prop] = entry;
          continue;
        }
        const resolved = resolveTokens(
          entry,
          theme,
          `${where} animation ${prop}`,
          strict,
          found,
        );
        // A loop with one end missing is not a shorter loop, so a
        // declaration that lost a value is dropped whole rather than run
        // between a colour and nothing.
        if (Object.keys(resolved).length !== Object.keys(entry).length) {
          incomplete = true;
        }
        loops[prop] = resolved;
      }
      if (!incomplete) out[key] = loops;
    } else {
      out[key] = v;
    }
  }
  if (found?.length && problems) problems.push(...found);
  byTheme?.set(theme, { out, problems: found?.length ? found : null });
  return out;
}

/** The one message, written once: what was named, and what the palette in
 *  force actually has — listing the alternatives is most of the fix. */
function unknownToken(token, theme, where) {
  return (
    `react-x11: unknown theme token "${token}" in ${where} ` +
    `(theme has ${Object.keys(theme).join(', ') || 'nothing'})`
  );
}

export { validateStyle };

/**
 * The style the layout is actually run from: the shorthands expanded into
 * their longhands, every length read into a number (src/shorthands.js) — a
 * relative one against `units`, the node's font sizes and window, which
 * records what it read so the node can resolve it again when one moves
 * (nodes/styling.js) — and the defaults `overflow: 'scroll'` implies folded
 * in. All three are things a
 * style *means* rather than things it says, and doing them here — once, on
 * the resolved object, after the state blocks and the queries have merged
 * into it — is what lets everything downstream stay a flat diff of yoga
 * properties, and the display scale multiply numbers only.
 *
 * Returns `style` itself when there is nothing to add, so identity comparisons
 * upstream keep meaning "the style did not change".
 *
 * The scroll-container half, property by property:
 *
 * - **`min-width/height: 0`** is the spec's own rule, not an invention: CSS
 *   computes `min-*: auto` to `0` on a flex item whose overflow is not
 *   `visible`. It is the one place the automatic minimum size (`Node`'s
 *   content floors) does not apply, and the reason a viewport can be smaller
 *   than what is inside it — which is what scrolling is.
 * - **`flexBasis: 0`** — what CSS's `flex: 1` means — only when the author
 *   asked it to grow and gave it no size of its own. A flex item's base size
 *   is its content, and a window whose scrolling pane holds more rows than
 *   fit grew *past* the window, pushing the footer out of view however small
 *   the window got. Zeroing the basis fixes the whole ancestor chain at once,
 *   since the content stops counting towards any of their heights.
 */
export function resolveComputedStyle(style, units = null) {
  const expands = needsExpanding(style);
  const scrolls = style.overflow === 'scroll';
  if (!expands && !scrolls && style.animation == null) return style;
  // `units` may be a function that makes the context, which is then made
  // only for a style that has a length to read or a loop to resolve: a
  // style written in pixels — nearly every one — allocates none
  const ctx =
    typeof units === 'function'
      ? expands || style.animation != null
        ? units(style)
        : null
      : units;
  // the loops read the expanded style, so a `from` they default to is the
  // longhand's value, in pixels, whatever the style wrote it as
  const out = expands ? expandStyle(style, ctx) : { ...style };
  const loops =
    out.animation == null ? null : animationsOf(out, 'a style', 1, ctx);
  if (!expands && !scrolls && !loops) return style;
  if (scrolls) {
    if (out.minWidth === undefined) out.minWidth = 0;
    if (out.minHeight === undefined) out.minHeight = 0;
    if (
      out.flexBasis === undefined &&
      out.width === undefined &&
      out.height === undefined &&
      (out.flexGrow ?? 0) > 0
    ) {
      out.flexBasis = 0;
    }
  }
  // A loop owns the property it animates, so `from` is what the property
  // *is* when nothing is running it — before the first frame, while the
  // window is off screen, and on a desktop that asked for less motion. Doing
  // it here rather than at the first tick is what makes the resting frame
  // and the animated one the same layout: yoga is set up from this style.
  if (loops) {
    for (const loop of loops) out[loop.prop] = loop.from;
  }
  return out;
}

/**
 * The style lengths that are *distances on the screen*, and therefore the
 * complete set the display scale multiplies (src/scale.js). Everything a
 * style can say that is not here is deliberately not here: `lineHeight` is
 * a multiplier over the font's own height, `aspectRatio` and the flex
 * factors are ratios, `opacity` and `zIndex` are not lengths, and
 * `boxShadow` is a string whose lengths are scaled where it is parsed
 * (src/decorations.js), because its parse is memoized on the raw string.
 *
 * The keys of `LENGTH_FORMS` (src/shorthands.js): a property is scaled
 * exactly when it is one the length grammar reads, because those are the
 * same question asked twice — and two lists of it drifted.
 */
export const SCALED_LENGTH_PROPS = Object.freeze([...LENGTH_FORMS.keys()]);

const SCALED_LENGTHS = new Set(SCALED_LENGTH_PROPS);

/**
 * A resolved style in logical pixels → the same style in device pixels.
 *
 * This is the whole mechanism by which the display scale reaches layout,
 * paint and text: it runs once, at the end of the style funnel
 * (`_syncStyle` → `resolveComputedStyle` → here → `_retarget`), so yoga,
 * every `this.style.borderRadius ?? 0` at a paint site, and the font size
 * the text stack shapes at are all *already* device pixels and none of them
 * ever multiplies again. Numbers scale — and every length is a number by
 * now, since `resolveComputedStyle` read `'12px'` into 12, which is what
 * keeps a px string the size it says at 2x; `'50%'` and `'auto'` mean the
 * same thing at any density and pass through; `hitSlop` scales inside its
 * number-or-per-side shape.
 *
 * Never mutates: `flattenStyle` hands back the app's own hoisted object
 * when it can, and scaling it in place would corrupt the next render.
 * Identity is preserved at scale 1 — the everyday case costs one compare.
 */
export function scaleResolvedStyle(style, scale) {
  if (!style || !scale || scale === 1) return style;
  let out = style;
  for (const key of SCALED_LENGTH_PROPS) {
    const value = style[key];
    if (typeof value !== 'number' || value === 0) continue;
    if (out === style) out = { ...style };
    out[key] = value * scale;
  }
  const slop = style.hitSlop;
  if (typeof slop === 'number') {
    if (out === style) out = { ...style };
    out.hitSlop = slop * scale;
  } else if (slop && typeof slop === 'object') {
    if (out === style) out = { ...style };
    out.hitSlop = {
      ...slop,
      ...(typeof slop.top === 'number' && { top: slop.top * scale }),
      ...(typeof slop.right === 'number' && { right: slop.right * scale }),
      ...(typeof slop.bottom === 'number' && { bottom: slop.bottom * scale }),
      ...(typeof slop.left === 'number' && { left: slop.left * scale }),
    };
  }
  return out;
}

/**
 * The renderer's own yoga config — one for the process, shared by every node
 * — which exists so that a **measurement** can be taken off the pixel grid.
 *
 * Yoga rounds a finished layout to whole pixels, and does it on absolute
 * positions, so a box 36.4 tall reads back as 36 or 37 depending on where it
 * landed. Summing those with exact paddings is how a min-content measurement
 * of 36.4 comes out as 37 — and a floor of 37 does not hold a box at the size
 * it already was, it *grows* it, one pixel per nesting level, all the way up
 * the tree. Measuring with the grid switched off is what keeps a floor a
 * promise not to shrink rather than an instruction to grow.
 *
 * The final layout — the one that decides where anything is actually drawn —
 * always runs rounded, which is what keeps a border on a whole pixel.
 */
let config = null;
const layoutConfig = () => (config ??= Yoga.Config.create());

/** A yoga node in the renderer's config. */
export const createLayoutNode = () => Yoga.Node.create(layoutConfig());

/**
 * Run `measure` with the pixel grid switched off, and put it back however
 * that goes: a throw here would otherwise leave every later layout in the
 * process unrounded, which is a class of blurry-by-a-half-pixel bug nothing
 * would connect back to this.
 */
export function measuringExactly(measure) {
  const cfg = layoutConfig();
  cfg.setPointScaleFactor(0);
  exactDepth++;
  try {
    return measure();
  } finally {
    exactDepth--;
    cfg.setPointScaleFactor(1);
  }
}

let exactDepth = 0;

/** Whether yoga is measuring off the pixel grid right now: a size taken in
 *  here is not the size the same layout comes to on it. */
export const isMeasuringExactly = () => exactDepth > 0;

/**
 * A second config, never rounded, for measuring a box on copies of its
 * boxes (nodes/window/exactcopy.js). Switching the renderer's config off the
 * grid and back is a change yoga answers by treating every layout it has
 * cached as stale, so the pass after any `measuringExactly` lays the whole
 * tree out again; a measurement confined to one box is made in this config
 * instead, and leaves the renderer's, and its caches, alone.
 */
let exactConfig = null;
export const exactLayoutConfig = () => {
  if (exactConfig === null) {
    exactConfig = Yoga.Config.create();
    exactConfig.setPointScaleFactor(0);
  }
  return exactConfig;
};

/** `measure` for layouts made in the exact config: off the grid as far as
 *  `isMeasuringExactly` is concerned, with nothing to switch. */
export function measuringInExactConfig(measure) {
  exactDepth++;
  try {
    return measure();
  } finally {
    exactDepth--;
  }
}

/**
 * The yoga defaults that are not CSS's, written once per node.
 *
 * `applyLayoutStyle` only calls a setter for a property that **changed**, so
 * a style that never mentions `flexShrink` never reaches the `?? 1` in its
 * applier and yoga's own `0` would stand. A default that only exists in the
 * reset path is not a default; this is where it actually happens.
 *
 * The pair to it is the automatic minimum size — a flex item that may shrink
 * still cannot shrink below its content unless it says so. Yoga has no such
 * rule, so the renderer measures the floors itself; see `Node`'s content
 * floors in nodes/window/floors.js.
 */
export function applyLayoutDefaults(yogaNode) {
  yogaNode.setFlexShrink(1);
}

/** Each layout prop's applier, by name — `LAYOUT_APPLIERS` without its
 *  prototype, so a style key that is not a layout prop finds nothing. */
const LAYOUT_APPLIER_OF = new Map(Object.entries(LAYOUT_APPLIERS));

const NO_STYLE = Object.freeze({});

/**
 * Apply changed layout props to a yoga node.
 *
 * Walks the keys the two styles carry rather than every property yoga
 * knows: a style names a handful of the fifty-odd, and a property neither
 * names is `undefined` in both, which is no change. Every applier sets a
 * field of its own, so the order they run in does not matter. Asking every
 * name of both styles was most of the cost of a node that mounts — a
 * virtualized list replaces its rows at input rate.
 *
 * `problems` is for a caller React is not under — a query block that
 * starts matching mid-frame — where a throw would leave the frame and take
 * the process with it. A value the layout cannot take is then dropped, the
 * property going back to its default as CSS drops a declaration it cannot
 * parse, and `{ key, value, error }` is pushed for the caller to report.
 * Without it the value throws, which is what a commit wants: React routes
 * it to a boundary.
 *
 * @returns true if any layout-affecting prop changed
 */
export function applyLayoutStyle(
  yogaNode,
  props,
  oldProps = NO_STYLE,
  problems = null,
) {
  let changed = false;
  // A placed node's insets — sticky's thresholds, or whatever a registered
  // position reads them as — are the placement's, never offsets: yoga gets
  // `undefined` for them, and a node that becomes placed (or stops) has
  // every inset it names re-sent whether or not it changed.
  const placed = isPlacedPosition(props.position);
  const flipped = placed !== isPlacedPosition(oldProps.position);
  for (const key in props) {
    const applier = LAYOUT_APPLIER_OF.get(key);
    if (applier === undefined) continue;
    const inset = INSETS.has(key);
    const moved =
      key === 'position'
        ? !samePosition(props.position, oldProps.position)
        : props[key] !== oldProps[key];
    if (!moved && !(flipped && inset)) continue;
    const value = placed && inset ? undefined : props[key];
    // `null` is unset, the way a conditional writes it — `wide ? 240 :
    // null` — and as it is for every other property in this vocabulary;
    // yoga's own setters throw on it
    if (problems === null) applier(yogaNode, value ?? undefined);
    else applyOrDrop(applier, yogaNode, key, value ?? undefined, problems);
    changed = true;
  }
  // …and the ones the new style dropped, which go back to yoga's default
  for (const key in oldProps) {
    if (key in props) continue;
    const applier = LAYOUT_APPLIER_OF.get(key);
    if (applier === undefined) continue;
    const moved =
      key === 'position'
        ? !samePosition(undefined, oldProps.position)
        : oldProps[key] !== undefined;
    if (!moved && !(flipped && INSETS.has(key))) continue;
    applier(yogaNode, undefined);
    changed = true;
  }
  // An inset neither style names is unset in yoga already, and a flip is a
  // change to `position` itself, so it is counted above.
  return changed;
}

/**
 * One layout property set on its own — a width put back after the content
 * floors pinned it, a minimum restored under a floor — by the rules
 * `applyLayoutStyle` sets it by: `null` is unset, and a value the layout
 * refuses is dropped. A refused one was reported where it was first
 * applied, and throwing here would throw from inside a layout pass.
 */
export function setLayoutValue(yogaNode, key, value) {
  const applier = LAYOUT_APPLIER_OF.get(key);
  try {
    applier(yogaNode, value ?? undefined);
  } catch {
    applier(yogaNode, undefined);
  }
}

/** One declaration, dropped rather than thrown when the layout refuses it
 *  (`applyLayoutStyle`'s `problems`). */
function applyOrDrop(applier, yogaNode, key, value, problems) {
  try {
    applier(yogaNode, value);
  } catch (error) {
    applier(yogaNode, undefined);
    problems.push({ key, value, error });
  }
}

// A yoga node no layout runs on, for development to ask whether a value is
// one the layout can take: the question the frame asks, so the two cannot
// disagree about what a length is.
let scratchNode = null;

// What the layout has already taken, per property, so development asks
// yoga once per spelling rather than once per style it checks: a list of a
// thousand rows checks the same six values a thousand times, and a setter
// is a call into WebAssembly. A property that takes one number takes them
// all — a length, a factor — and one that refuses them is an enum, so
// numbers are remembered as one entry.
const takenValues = new Map(
  [...LAYOUT_APPLIER_OF.keys()].map((key) => [key, new Set()]),
);
const NUMBERS = Symbol('numbers');
const TAKEN_MAX = 256;

/** What applying `value` to `key` throws, or null when the layout takes
 *  it — and for a key that is not a layout property. */
function layoutRefusal(key, value) {
  const taken = takenValues.get(key);
  if (taken === undefined || value == null) return null;
  if (taken.has(typeof value === 'number' ? NUMBERS : value)) return null;
  if (scratchNode === null) {
    // `createStyles` validates at module scope, before `createRoot` has
    // loaded the engine — and the commit validates the same style again
    if (!layoutLoaded()) return null;
    scratchNode = Yoga.Node.create();
  }
  try {
    LAYOUT_APPLIER_OF.get(key)(scratchNode, value);
  } catch (error) {
    return error;
  }
  if (typeof value === 'number') taken.add(NUMBERS);
  // strings alone: a `position` written with its options is an object, which
  // holds whatever the app put in it, and one kept here is kept for good
  else if (typeof value === 'string' && taken.size < TAKEN_MAX) {
    taken.add(value);
  }
  return null;
}

/** Two `position` values asking for the same thing. A registered one written
 *  with its options is an object, and an inline object is a new one every
 *  render — which must not cost a layout pass per commit. */
function samePosition(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
}

/**
 * Whether the only properties that differ between two resolved styles are
 * the insets — `left`, `top` and the rest: a box that moved, and drew
 * nothing differently (issue #644). Every other key counts, whether layout,
 * paint or text reads it, so a style that also changed anything else
 * answers false.
 */
export function onlyInsetsChanged(props, oldProps = {}) {
  let moved = false;
  for (const key of Object.keys(props)) {
    if (props[key] === oldProps[key]) continue;
    if (!INSETS.has(key)) return false;
    moved = true;
  }
  for (const key of Object.keys(oldProps)) {
    if (key in props) continue;
    if (!INSETS.has(key)) return false;
    moved = true;
  }
  return moved;
}

/** @returns true if any paint-only prop changed */
export function paintPropsChanged(props, oldProps = {}) {
  for (const key of PAINT_PROPS) {
    if (props[key] !== oldProps[key]) return true;
  }
  // `color`, `borderStyle` and `objectFit` paint but are deliberately not in
  // PAINT_PROPS: that set also decides what a state block is allowed to set,
  // and widening it would change validation rather than just this comparison
  return (
    props.color !== oldProps.color ||
    props.borderStyle !== oldProps.borderStyle ||
    props.objectFit !== oldProps.objectFit
  );
}

// The text values a style can get wrong in a way the engines do not survive:
// a `fontStyle` of `7` threw from inside ntk's face matching, a `lineHeight`
// of `'24px'` made a paragraph NaN pixels tall — thrown from the layout
// pass, where nothing catches it — and a `fontSize` of `'20px'` set no text
// at all. A number is a number or a numeric string, the way the coercion
// these always went through read one; anything else is not the property,
// and text inherits past it, as CSS inherits past a declaration it cannot
// parse. Development says so where the style is written (`validateValue`).
const NUMERIC_TEXT = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i;
const numericOf = (v) =>
  typeof v === 'number'
    ? v
    : typeof v === 'string' && NUMERIC_TEXT.test(v)
      ? Number(v)
      : NaN;
const FONT_WEIGHT_WORDS = new Set(['normal', 'bold', 'bolder', 'lighter']);
const FONT_STYLE = /^(?:normal|italic|oblique)\b/;

const isFontSize = (v) => {
  const n = numericOf(v);
  return n >= 0 && n < Infinity;
};
const isFontWeight = (v) => {
  if (FONT_WEIGHT_WORDS.has(v)) return true;
  const n = numericOf(v);
  return n >= 1 && n <= 1000;
};
const isFontStyle = (v) => typeof v === 'string' && FONT_STYLE.test(v);
const isFontFamily = (v) => typeof v === 'string' && v.trim() !== '';

/** A `lineHeight` a layout can multiply by, or undefined for the font's own. */
export function lineHeightOf(value) {
  const n = numericOf(value);
  return n >= 0 && n < Infinity ? n : undefined;
}

/** What each of them is, for development's message. */
const TEXT_VALUE_CHECKS = new Map([
  ['fontSize', [isFontSize, 'a number of pixels, like fontSize: 14']],
  [
    'fontWeight',
    [
      isFontWeight,
      "a weight from 1 to 1000, like 600, or 'normal', 'bold', 'bolder' or " +
        "'lighter'",
    ],
  ],
  ['fontStyle', [isFontStyle, "'normal', 'italic' or 'oblique'"]],
  [
    'fontFamily',
    [isFontFamily, "a family's name, like 'Inter' or 'monospace'"],
  ],
]);

/** Resolved text style (TextLayout base style) from props + inherited. */
export function textStyleFrom(props, inherited) {
  const variantNumeric = props.fontVariantNumeric ?? inherited.variantNumeric;
  const featureSettings =
    props.fontFeatureSettings ?? inherited.featureSettings;
  return {
    family: isFontFamily(props.fontFamily)
      ? props.fontFamily
      : inherited.family,
    size: isFontSize(props.fontSize) ? props.fontSize : inherited.size,
    weight: isFontWeight(props.fontWeight)
      ? props.fontWeight
      : inherited.weight,
    style: isFontStyle(props.fontStyle) ? props.fontStyle : inherited.style,
    // ntk's name for it is `variations`; the prop is spelled after the CSS
    // property, like every other name in this vocabulary
    variations: props.fontVariationSettings ?? inherited.variations,
    textRendering: props.textRendering ?? inherited.textRendering,
    // an ink no engine can parse is not an ink: the one above is inherited,
    // as CSS inherits past a `color` it could not read
    color: isColor(props.color) ? props.color : inherited.color,
    letterSpacing: props.letterSpacing ?? inherited.letterSpacing,
    // Inherited apart, as CSS inherits the two properties apart — a child's
    // `fontVariantNumeric` replaces the keyword above it and leaves an
    // inherited `fontFeatureSettings` alone — and resolved together into what
    // the engines read.
    variantNumeric,
    featureSettings,
    features: featuresOf(variantNumeric, featureSettings),
  };
}

/**
 * The floor under `Node.inheritedTextStyle`, which is what text actually
 * reads: the ink, the face and the size all come from the palette in force,
 * and these are only what is left when there is no palette at all — a node
 * that has not been attached yet, or a bare `theme` prop naming neither.
 *
 * `family`, `size` and `color` therefore mirror `DefaultTheme.fontFamily`,
 * `.fontSize` and `.text`; the rest have no token because no theme has ever
 * wanted to set the weight of every label in an app at once.
 */
export const DEFAULT_TEXT_STYLE = {
  family: 'sans-serif',
  size: 14,
  weight: 'normal',
  style: 'normal',
  variations: undefined,
  textRendering: undefined,
  color: 'black',
  letterSpacing: undefined,
  variantNumeric: undefined,
  featureSettings: undefined,
  features: undefined,
};

/**
 * The focus ring a focusable node draws when nothing asked it to.
 *
 * WCAG 2.4.7 is not something an application should have to opt into, and
 * the vocabulary alone would not have delivered it: `outlineWidth` in a
 * `:focus-visible` block is a thing every widget author would then have to
 * remember, on every focusable, forever. So this is the default and
 * `outlineWidth: 0` is the opt-out. A theme overrides the three values with
 * `focusRing`, `focusRingWidth` and `focusRingOffset`.
 *
 * The offset is what keeps it legible against a control whose own border is
 * already coloured — the ring is outside the box with a gap, not a second
 * border on it.
 */
export const DEFAULT_FOCUS_RING = {
  color: '#2980b9',
  width: 2,
  offset: 1,
};

/**
 * Per-side hit slop from `hitSlop: 4` or `hitSlop: { top: 4, bottom: 4 }`,
 * or null when there is none. Sides left out are 0, so the object form only
 * has to name what it grows.
 */
/**
 * Which physical side each logical edge lands on. The one function that knows
 * what `start` means, so a widget or a paint path never has to spell the
 * conditional out again.
 */
export const physicalSides = (direction) =>
  direction === 'rtl'
    ? { start: 'right', end: 'left' }
    : { start: 'left', end: 'right' };

/**
 * Per-side border widths, resolved the way padding resolves: the side
 * property overrides the `borderWidth` shorthand, and a **logical** side
 * overrides the physical one — `borderStartWidth` beats `borderLeftWidth` in
 * LTR, the way `border-inline-start-width` beats `border-left-width` in CSS.
 * This is the paint-side reading of the rule yoga applies on the layout side
 * (EDGE_START over EDGE_LEFT over EDGE_ALL), kept in one place so the two
 * cannot disagree — a border that lays out one width and paints another is a
 * gap along the edge of the box.
 *
 * `direction` is the resolved direction of the node being painted, so this is
 * also where a `borderStartWidth` crosses to the other side of the box.
 */
export function resolveBorderWidths(style, direction) {
  const all = style.borderWidth ?? 0;
  const { start, end } = physicalSides(direction);
  const sides = {
    top: style.borderTopWidth ?? all,
    right: style.borderRightWidth ?? all,
    bottom: style.borderBottomWidth ?? all,
    left: style.borderLeftWidth ?? all,
  };
  if (style.borderStartWidth !== undefined)
    sides[start] = style.borderStartWidth;
  if (style.borderEndWidth !== undefined) sides[end] = style.borderEndWidth;
  return sides;
}

/** …and the same rule for the colours those widths are stroked in. */
export function resolveBorderColors(style, direction) {
  const all = style.borderColor;
  const { start, end } = physicalSides(direction);
  const sides = {
    top: style.borderTopColor ?? all,
    right: style.borderRightColor ?? all,
    bottom: style.borderBottomColor ?? all,
    left: style.borderLeftColor ?? all,
  };
  if (style.borderStartColor !== undefined)
    sides[start] = style.borderStartColor;
  if (style.borderEndColor !== undefined) sides[end] = style.borderEndColor;
  return sides;
}

/**
 * A box's corner radius in the pixels its rect is in: a number as it is, and
 * a percentage of the box's **shorter side** — the one circle a corner here
 * can be, where CSS's would be an ellipse taking each side's share — so
 * `'50%'` is a circle on a square and a pill on anything longer. Read where
 * the corner is drawn and where its damage is measured, from the rect the
 * box has then; every reader of a radius goes through here, since a
 * percentage reaching a `> 0` test is a square box.
 */
export function radiusOf(style, rect) {
  const r = style?.borderRadius;
  if (typeof r === 'number') return r;
  if (typeof r !== 'string' || !rect || !r.trimEnd().endsWith('%')) return 0;
  const share = Number.parseFloat(r);
  if (!Number.isFinite(share)) return 0;
  return (Math.min(rect.width, rect.height) * share) / 100;
}

export function resolveHitSlop(value) {
  if (value == null) return null;
  if (typeof value === 'number') {
    if (!(value > 0)) return null;
    return { top: value, right: value, bottom: value, left: value };
  }
  const slop = {
    top: value.top ?? 0,
    right: value.right ?? 0,
    bottom: value.bottom ?? 0,
    left: value.left ?? 0,
  };
  return slop.top || slop.right || slop.bottom || slop.left ? slop : null;
}
