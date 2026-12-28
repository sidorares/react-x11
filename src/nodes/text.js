// <text> and its chunks: shaped, wrapped and elided text, the line bands a
// selection paints, and the glyph strip.

import {
  alignmentOf,
  lineHeightOf,
  localTextStyleChanged,
  TEXT_REMEASURE,
} from '../styles.js';
import { cssColorStraight } from 'ntk/color';
import { hooks as a11yHooks } from '../a11y.js';
import { codePointAtOffset, codeUnitOffsets } from '../textrange.js';
import { DAMAGE_SLOP, NO_DAMAGE, layoutDiff } from './damage.js';
import { Node } from './node.js';
import { insetRect, unionRect } from './rects.js';

/**
 * Yoga's measure modes, in words. Indexed by the integer yoga hands a
 * measure function, so `MEASURE_MODES[widthMode]` is the name.
 *
 * The names are the public vocabulary (`measureContent`) and the integers
 * are not: an element that wrote `widthMode === 0` would be pinned to
 * yoga's ABI through us, which is exactly what the seam exists to stop.
 */
/**
 * Text smaller than this many logical pixels is painted as a strip in its
 * ink instead of as glyphs (`TextNode._paintsStrip`). Six is under the
 * smallest size any UI sets on purpose and over what a zoomed-out view
 * shrinks its labels to; `createRoot({ textStripBelow })` is the seam.
 */
export const TEXT_STRIP_BELOW = 6;
// The band a strip covers, in ems around the baseline — the x-height and a
// little of the ascenders above it, the descenders below — and the share of
// the ink it is painted at, which is roughly how much of that band small
// text actually inks.
const STRIP_ABOVE_BASELINE = 0.6;
const STRIP_BELOW_BASELINE = 0.1;
const STRIP_COVERAGE = 0.45;

const textStripBelow = new WeakMap();

/** `ink`, when any of it lies outside `box`; else null. */
function outside(ink, box) {
  if (!ink) return null;
  return ink.x < box.x ||
    ink.y < box.y ||
    ink.x + ink.width > box.x + box.width ||
    ink.y + ink.height > box.y + box.height
    ? ink
    : null;
}

/** `TextNode._trim`'s answer, per layout. */
const trims = new WeakMap();

/** {@link glyphInk}'s answer, per layout. */
const glyphInks = new WeakMap();

/**
 * Where a layout's glyphs put ink past its lines' boxes, from its origin —
 * or null where the engine cannot say. A glyph inks past its advance: a `j`
 * that starts a line hooks back over the line's start and an `f` that ends
 * one reaches past its end, by their own boxes (`glyphExtents`, ntk's). And
 * a line set tighter than its face has ascenders over its top and
 * descenders under its bottom, by the face's own reach (`metrics`).
 *
 * Found once per layout, and only where it can leave the layout's box: at a
 * line's two ends, and over the first line and under the last. A glyph an
 * em inside a line's ends reaches neither end, and measuring every glyph
 * cost about as much again as laying the paragraph out.
 */
function glyphInk(layout) {
  const known = glyphInks.get(layout);
  if (known !== undefined) return known;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const lines = layout.lines;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const outer = i === 0 || i === lines.length - 1;
    const start = line.x;
    const end = line.x + line.width;
    for (const placed of line.runs ?? []) {
      const run = placed.run;
      if (!run?.glyphs) continue;
      if (outer) {
        const m = run.font?.metrics?.(run.size);
        if (m && m.ascent >= 0 && m.descent >= 0) {
          top = Math.min(top, line.baseline - m.ascent);
          bottom = Math.max(bottom, line.baseline + m.descent);
        }
      }
      // the pen as `layout.draw` moves it
      let pen = line.x + placed.x;
      for (const glyph of run.glyphs) {
        const gx = pen + glyph.dx;
        const gy = line.baseline - glyph.dy;
        pen += glyph.ax;
        if (gx - run.size > start && gx + run.size < end) continue;
        // a face that cannot say leaves its glyphs to the lines' boxes, and
        // a blank glyph — a space — has no ink to reach anywhere with
        const face = glyph.font ?? run.font;
        const e = face?.glyphExtents?.(glyph.id, run.size);
        if (!e || !(e.maxX > e.minX && e.maxY > e.minY)) continue;
        left = Math.min(left, gx + e.minX);
        right = Math.max(right, gx + e.maxX);
        if (outer) {
          top = Math.min(top, gy + e.minY);
          bottom = Math.max(bottom, gy + e.maxY);
        }
      }
    }
  }
  const ink =
    left <= right || top <= bottom ? { left, top, right, bottom } : null;
  glyphInks.set(layout, ink);
  return ink;
}

/** The size under which this connection's text is painted as strips. */
export function setTextStripBelow(app, below) {
  if (below === undefined) return;
  if (typeof below !== 'number' || !(below >= 0)) {
    throw new Error(
      `react-x11: createRoot({ textStripBelow: ${JSON.stringify(below)} }) ` +
        '— a size in logical pixels, or 0 to paint glyphs at every size.',
    );
  }
  textStripBelow.set(app, below);
}

// `REACT_X11_TEXT_STRIP_BELOW` is the same line for a process that cannot
// reach `createRoot` — a bench comparing the strip against glyphs, an app
// run under a harness — read once
const textStripBelowEnv = Number(process.env.REACT_X11_TEXT_STRIP_BELOW);

const textStripBelowFor = (app) =>
  textStripBelow.get(app) ??
  (Number.isFinite(textStripBelowEnv) && textStripBelowEnv >= 0
    ? textStripBelowEnv
    : TEXT_STRIP_BELOW);

/** A selected line with nothing on it still shows, so a blank line inside a
 * selection does not read as the highlight having stopped. */
const EMPTY_LINE_BAND = 4;

/**
 * The rectangles a highlight over `[start, end)` code points fills, in the
 * layout's own coordinates — one per line, and one per **direction run**
 * inside a line.
 *
 * The per-run walk is the whole reason this is not four lines of caret
 * arithmetic. A selection is contiguous in *logical* order and a line is
 * laid out in *visual* order, so in "the file مرحبا here" a range that
 * crosses into the Arabic covers two disjoint stretches of pixels, and a
 * single rect from one caret x to the other paints over text nobody
 * selected. Each run is intersected with the range in code units — the space
 * ntk reports run extents in — and only a boundary falling *inside* a run
 * costs a `caretPosition`; a fully covered run is its own two edges, which
 * with the merge below is what keeps a plain paragraph at one rect per line.
 *
 * It belongs in ntk's `TextLayout`, beside the private offset table it
 * rebuilds here. It is here because the selection needs it now.
 */
export function rangeBands(layout, text, start, end) {
  const lines = layout.lines;
  if (!lines?.length || end <= start) return [];
  const offsets = codeUnitOffsets(text);
  const last = offsets.length - 1;
  const from = offsets[Math.max(0, Math.min(start, last))];
  const to = offsets[Math.max(0, Math.min(end, last))];
  if (to <= from) return [];
  const bands = [];
  for (const line of lines) {
    if (line.end <= from || line.start >= to) continue;
    const spans = [];
    for (const positioned of line.runs) {
      const a = Math.max(from, positioned.start);
      const b = Math.min(to, positioned.end);
      if (b <= a) continue;
      const rtl = positioned.run?.direction === 'rtl';
      const near = line.x + positioned.x;
      const far = near + positioned.width;
      // a boundary at the run's own logical edge is that edge — which side
      // of the pixels it is on is what the run's direction decides
      const edgeAt = (cu, logicalStart) => {
        if (logicalStart ? cu <= positioned.start : cu >= positioned.end) {
          return rtl === logicalStart ? far : near;
        }
        return layout.caretPosition(codePointAtOffset(offsets, cu)).x;
      };
      const x1 = edgeAt(a, true);
      const x2 = edgeAt(b, false);
      spans.push([Math.min(x1, x2), Math.max(x1, x2)]);
    }
    if (!spans.length) {
      bands.push({
        x: line.x,
        y: line.y,
        width: EMPTY_LINE_BAND,
        height: line.height,
      });
      continue;
    }
    // Runs also split at every style span, so an ordinary line with a bold
    // word in it is three rectangles that touch. Merging keeps the common
    // case at one per line.
    spans.sort((p, q) => p[0] - q[0]);
    let [left, right] = spans[0];
    for (let i = 1; i <= spans.length; i++) {
      const next = spans[i];
      if (next && next[0] <= right + 0.5) {
        right = Math.max(right, next[1]);
        continue;
      }
      if (right > left) {
        bands.push({
          x: left,
          y: line.y,
          width: right - left,
          height: line.height,
        });
      }
      if (next) [left, right] = next;
    }
  }
  return bands;
}

/** Raw string/number children of <text>. */
export class TextChunkNode extends Node {
  constructor(text, app) {
    super('textchunk', {}, app, { yoga: false });
    this.text = String(text);
  }

  setText(text) {
    this.text = String(text);
    this.parent?._textContentChanged();
    a11yHooks.textContent?.(this);
    // the chunk has no geometry of its own — the ancestor that owns a yoga
    // node is the box that rewraps, and its before/after rects are the
    // bound on what a new string can repaint
    let owner = this.parent;
    while (owner && !owner.yoga) owner = owner.parent;
    if (owner) owner._invalidateLayout('text');
    else this.root?.invalidate(true, null, 'text');
  }

  _textContentChanged() {
    this.parent?._textContentChanged();
  }
}

/**
 * <text>. The outermost <text> owns a yoga node with a measure function;
 * nested <text> elements are style spans (no yoga node) — the paragraph is
 * laid out as one run list so wrapping spans the whole content
 * (ntk TextLayout accepts [{ text, ...style overrides, color }] spans).
 */
export class TextNode extends Node {
  constructor(props, app, { span = false } = {}) {
    super('text', props, app, { yoga: !span });
    this.isSpan = span;
    this._layouts = new Map();
    // how far the ink of the last paint reached past the box (`_keepInkReach`)
    this._inkReach = null;
  }

  /** Height for a width: the paragraph shaped into whatever is on offer.
   * The offer is `Infinity` when nothing bounds it, which is also what
   * `textWrap: 'nowrap'` asks for, so neither needs a mode.
   *
   * Both answers are **whole pixels**, the trimmed one included — see
   * `_trim` for why the rounding is not cosmetic. The glyphs are placed
   * from the unrounded trim (`_placedLayout`), so what the rounding moves
   * is the bottom edge of the box, by less than half a pixel. */
  measureContent({ width }) {
    const layout = this._layoutFor(this._wrapWidth(width));
    if (!layout) return { width: 0, height: 0 };
    const trim = this._trim(layout);
    return {
      width: Math.ceil(layout.width),
      height: Math.max(
        0,
        trim
          ? Math.round(Math.ceil(layout.height) - (trim.top + trim.bottom))
          : Math.ceil(layout.height),
      ),
    };
  }

  _textContentChanged() {
    if (this.isSpan) {
      this.parent?._textContentChanged();
      return;
    }
    this._layouts.clear();
    // the ink goes with the layout it was placed from (`_ownPaintBounds`)
    this._clearPaintBounds();
    if (this.yoga) this.yoga.markDirty();
  }

  /**
   * The cached layout is stale, but the box it reported cannot have moved.
   *
   * `textRendering` rides on the spans inside a layout, so a cached one keeps
   * answering with the old value and has to go — but it decides only how
   * glyph origins are rounded at draw time, and ntk's layout measures
   * byte-identically whichever way it is set. So the layout is dropped
   * without marking yoga dirty: the next paint calls `_layoutFor` and
   * rebuilds it, and nothing reflows on the way.
   */
  _textPaintChanged() {
    if (this.isSpan) {
      this.parent?._textPaintChanged();
      return;
    }
    this._layouts.clear();
    this._clearPaintBounds();
  }

  /**
   * The base direction is an input to shaping, not just to painting: it sets
   * the level every neutral character resolves against and the edge
   * `textAlign: 'start'` means. So a paragraph whose direction moved is a
   * paragraph that has to be laid out again, at the same cost as a font
   * change.
   */
  _directionMoved() {
    this._textContentChanged();
    const owner = this._textBoxOwner();
    if (owner) owner._invalidateLayout('direction');
    else this.root?.invalidate(true, null, 'direction');
  }

  /** The node that owns the box this text flows in. A span has none of its
   * own, so its geometry — and its damage — belong to the nearest ancestor
   * with a yoga node. */
  _textBoxOwner() {
    let owner = this;
    while (owner && !owner.yoga) owner = owner.parent;
    return owner;
  }

  /**
   * The type this text is set in moved, from its own style or from an
   * ancestor's. The two costs differ by a layout pass.
   *
   * A re-measure has to *ask* for one. None of `fontSize`, `fontWeight`,
   * `fontFamily` or `fontStyle` is a yoga property, so `applyLayoutStyle`
   * sees nothing move, and none is a paint prop either, so the node
   * contributes no damage — the frame is already decided by the time the
   * layout is dropped. They are all inputs to the *measure function*, and the
   * dirty flag `_textContentChanged` sets is only read by a layout pass:
   * without asking for one the cleared layout is never rebuilt and the old
   * glyphs stay on screen with nothing reporting an error.
   */
  _textStyleMoved(cost) {
    const owner = this._textBoxOwner();
    if (cost === TEXT_REMEASURE) {
      this._textContentChanged();
      if (owner) owner._invalidateLayout('text');
      else this.root?.invalidate(true, null, 'text');
      return;
    }
    // Only the ink or the glyph rounding. Both ride on the spans inside the
    // cached layout, so it still has to go — but the box cannot have moved,
    // and `false` here is the whole point: this is the path a `:hover`
    // arrives by, once per pointer move, and a transitioned colour by, once
    // per frame.
    this._textPaintChanged();
    this.root?.invalidate(false, owner ?? NO_DAMAGE, 'text');
  }

  applyProps(newProps, oldProps) {
    const before = this.style;
    super.applyProps(newProps, oldProps);
    // The inherited half of the text style — the face, the size, the ink —
    // travels through `_retarget` and lands in `_textStyleMoved`, whichever
    // route it arrived by. What is left here is what only this node's own box
    // cares about: how its lines are aligned, how tall they are, whether they
    // wrap at all.
    if (!localTextStyleChanged(this.style, before)) return;
    this._textContentChanged();
    const owner = this._textBoxOwner();
    if (owner) owner._invalidateLayout('text');
    else this.root?.invalidate(true, null, 'text');
  }

  /**
   * The paragraph as a flat run list: one entry per chunk of text, carrying
   * the style resolved where that chunk is written.
   *
   * A nested `<text>` is a span, and it inherits from the `<text>` around it
   * by the same mechanism a `<text>` inherits from the `<box>` around it —
   * `resolvedTextStyle()` walks the parents either way, so a span needs no
   * inheritance rule of its own. It also has to *ask*, rather than be handed
   * the answer: filling the cache here is what makes `:hover` on a span work,
   * since an unresolved node is one `_retext` skips.
   */
  collectSpans(out) {
    const style = this.resolvedTextStyle();
    for (const child of this.children) {
      if (child.kind === 'textchunk') {
        out.push({
          text: child.text,
          family: style.family,
          size: style.size,
          weight: style.weight,
          style: style.style,
          variations: style.variations,
          textRendering: style.textRendering,
          color: style.color,
          letterSpacing: style.letterSpacing,
          features: style.features,
        });
      } else if (child.kind === 'text') {
        child.collectSpans(out);
      }
    }
    return out;
  }

  /**
   * `textOverflow: 'ellipsis'` — is this paragraph one that ends in a `…`
   * when it does not fit, rather than one that is sliced?
   *
   * Read in four places, because eliding is not only a drawing decision: it
   * changes how many lines there are, which width the paragraph is shaped
   * against, and therefore what the node reports to layout.
   */
  _elides() {
    return this.style.textOverflow === 'ellipsis';
  }

  /**
   * How many lines are kept — CSS's `-webkit-line-clamp` under the name the
   * platforms that got a clean shot at it chose. Unlimited by default.
   *
   * **`textOverflow: 'ellipsis'` on its own means one line.** ntk elides off
   * a line *count* (`truncated = lineTokens.length > maxLines`), so an
   * ellipsis with no cap can never fire: there is nothing over the cap to
   * stand for. Leaving it inert would make `textOverflow: 'ellipsis'` a
   * property that silently does nothing in the case it is most often
   * written for — a name, a path, a status line — so the cap an author
   * almost certainly meant is the default, and `maxLines` is how they say
   * two or three instead.
   *
   * A cap below one keeps one: a `<text>` that renders nothing at all is
   * conditional rendering, not a truncation setting, and it would look like
   * a missing label rather than like a number.
   */
  _maxLines() {
    const { maxLines } = this.style;
    if (Number.isFinite(maxLines)) return Math.max(1, Math.floor(maxLines));
    return this._elides() ? 1 : Infinity;
  }

  /**
   * `textWrap: 'nowrap'` — CSS's, and the reason a table cell is a table cell
   * rather than a paragraph.
   *
   * A `<text>` measures height-for-width: hand it a narrow box and it wraps
   * to fit, which is right for prose and wrong for a row of a list. A cell is
   * a fixed height, so a date that wraps to two lines is not a taller row —
   * it is a line and a half of date with the rest sliced off, top and bottom,
   * and the same is true of any name longer than its column. Measuring at
   * unbounded width makes the overflow horizontal instead, which is what
   * `overflow: 'hidden'` on the cell already knows how to deal with.
   *
   * **Unless it elides.** Then the unbounded measurement is exactly what has
   * to go: at `maxWidth: Infinity` there is one line, one line is never over
   * the cap, and nothing is ever cut — the single-line ellipsis, which is by
   * a distance the common case, could not be spelled at all. So an eliding
   * `nowrap` is shaped against the width on offer, and the two properties
   * divide up cleanly: `textWrap` says the text does not wrap, `maxLines`
   * says how much of it is kept, and the width is the box's either way.
   *
   * The visible consequence is in what the node reports back to layout. A
   * clipping `nowrap` `<text>` measures its whole string at any offer, so
   * its min-content floor is the full width and the box around it is pushed
   * out to fit (and then clips). An eliding one measures inside the offer,
   * so its floor is small and it gives way instead — which is the point: a
   * column that cannot show a file name should show `Applicati…`, not force
   * every other column narrower to avoid saying so.
   */
  _wrapWidth(maxWidth) {
    if (this.style.textWrap !== 'nowrap') return maxWidth;
    return this._elides() ? maxWidth : Infinity;
  }

  /** The layout at `maxWidth`: kept, or shaped now. With `shape` false, only
   *  a kept one — for a question that must not cost a shaping, such as how
   *  far a paragraph not yet painted will ink (`_inkPlaced`). */
  _layoutFor(maxWidth, shape = true) {
    const fonts = this.app?.fonts;
    if (!fonts) return null; // mock container in tests: no text metrics
    const maxLines = this._maxLines();
    const overflow = this.style.textOverflow;
    // Both truncation options are inputs to the shaping, so a hit has to
    // match them as well as the width. They can only change with the style,
    // which clears the whole map on its way past — but a cache keyed on less
    // than it depends on is one refactor away from answering with the wrong
    // paragraph, and the wrong paragraph here is glyphs on screen that no
    // error mentions.
    //
    // The width is the key as the number it is, and the other two are
    // checked on the entry, rather than all three spelled into one string: a
    // layout pass measures every label several times over, and turning a
    // fractional width into text cost more than the rest of a hit together.
    const entry = this._layouts.get(maxWidth);
    let layout =
      entry !== undefined &&
      entry.maxLines === maxLines &&
      entry.overflow === overflow
        ? entry.layout
        : null;
    if (!layout) {
      layout = this._shapedWider(maxWidth, maxLines, overflow);
      if (layout) this._layouts.set(maxWidth, { layout, maxLines, overflow });
    }
    if (!layout && !shape) return null;
    if (!layout) {
      const spans = this.collectSpans([]);
      const base = this.resolvedTextStyle();
      layout = fonts.layout(spans, base, {
        maxWidth: Number.isFinite(maxWidth) ? maxWidth : undefined,
        ...alignmentOf(this.style.textAlign),
        lineHeight: lineHeightOf(this.style.lineHeight),
        maxLines: Number.isFinite(maxLines) ? maxLines : undefined,
        // 'clip' is ntk's default, so an unset property and the CSS default
        // are the same request rather than two paths through the layout.
        overflow,
        // The paragraph's **base** direction, which is not the same question
        // as which script the characters are in. UAX#9 resolves a run of
        // neutrals — `"(1) 12:30"`, a filename, a lone bracket — against the
        // paragraph level, and the first-strong-character rule is only what
        // to do when nobody said. So handing the box's direction down is what
        // makes an Arabic paragraph parenthesise and punctuate correctly, and
        // it is also what `textAlign: 'start'` resolves against: ntk aligns
        // `start`/`end` to the base level, so a `<text>` with no strong
        // characters at all lands on the right side of an RTL box.
        direction: this.direction,
      });
      if (this._layouts.size > 32) this._layouts.clear();
      this._layouts.set(maxWidth, { layout, maxLines, overflow });
    }
    return layout;
  }

  /**
   * A layout this paragraph already has at a wider width that shaping it at
   * `maxWidth` would come out the same as, or null.
   *
   * ntk fills lines greedily: a line takes tokens while they fit. So if
   * every line a wider layout made fits `maxWidth` as well, the narrower
   * layout breaks at the same tokens — each line was the longest run that
   * fit the wider width, and so is the longest that fits a narrower one it
   * still fits in — and a word too wide for either is cut at the same
   * cluster. Past the breaks, only two things read the width, and both are
   * ruled out here: placing a line anywhere but at the left edge (centred,
   * right-aligned, or the start of a right-to-left paragraph), and eliding
   * one. A line within a thousandth of a pixel of the width is left to be
   * shaped, since the sum the fill tests and the width the line reports are
   * added up in different orders.
   *
   * The paint's request is the common one: a label is laid out in a box the
   * width it measured, a pixel or less narrower than the width it was
   * measured at, and was shaped again for it — 37% of the layouts a fling
   * down a <Tree> built.
   *
   * ntk's layouts only. CoreText and DirectWrite break lines their own way,
   * and their layouts carry no `baseLevel`.
   */
  _shapedWider(maxWidth, maxLines, overflow) {
    if (overflow === 'ellipsis') return null;
    const align = this.style.textAlign;
    if (align !== undefined && align !== 'start' && align !== 'left') {
      return null;
    }
    const fits = maxWidth - 0.001;
    for (const [width, entry] of this._layouts) {
      if (!(width > maxWidth)) continue;
      if (entry.maxLines !== maxLines || entry.overflow !== overflow) continue;
      const layout = entry.layout;
      if (layout?.baseLevel !== 0) continue;
      if (layout.lines.every((line) => line.width <= fits)) return layout;
    }
    return null;
  }

  /**
   * `textBoxTrim: 'cap-alphabetic'` — CSS's `text-box-trim: trim-both` with
   * `text-box-edge: cap alphabetic`. How much of the line box to take off
   * the top and the bottom so the box *is* the letters: from the capitals
   * down to the last baseline.
   *
   * A line box is not the text you can see. It is the font's ascent plus
   * descent plus line gap, and the space over a capital differs from the
   * space under a baseline by `(ascent - capHeight) - descent` — a property
   * of the typeface, which is why padding around an untrimmed label is only
   * ever optically even by luck. `lineHeight` cannot fix it: it scales the
   * box and the leading still splits evenly, so it moves both edges alike.
   *
   * Measured from the baselines the layout reports, which are where it
   * draws them: the engine splits a line's leading above and below the
   * glyphs, and deriving the baseline from the metrics again would silently
   * disagree with it.
   *
   * The amounts are fractions of a pixel and stay that way — the glyphs are
   * placed from them (`_placedLayout`). What must not stay fractional is the
   * **box** they leave behind, which is why `measureContent` rounds the
   * height it reports and this does not (issue #411).
   *
   * A trimmed label measures to the cap band, and a cap height is a fraction
   * of the em — so before the rounding, a column of trimmed titles handed
   * yoga three or four flex items whose main size had a fraction in it and
   * whose content floors (#249) were that same fraction. Yoga freezes a line
   * like that item by item and divides the overflow by a total shrink factor
   * that should have cancelled to zero; a fraction that is not exact in
   * binary leaves a rounding residue there instead, and dividing by it laid
   * the section titles of `examples/configurator` out 5.6 billion pixels
   * tall. See `writeFloors`, which is the other end of it.
   */
  _trim(layout) {
    if (this.style.textBoxTrim !== 'cap-alphabetic') return null;
    const lines = layout?.lines;
    if (!lines?.length) return null;
    // Once per layout rather than once per measure, which a layout pass asks
    // for several times over. A layout never changes once it is shaped, and
    // the face and size read below are the ones it was shaped in: a style
    // that moves either drops every layout on its way past
    // (`_textContentChanged`), so the answer cannot go stale while its layout
    // is still being handed out.
    let trim = trims.get(layout);
    if (trim === undefined) {
      trim = this._trimOf(layout, lines);
      trims.set(layout, trim);
    }
    return trim;
  }

  /** `_trim`'s answer, worked out. */
  _trimOf(layout, lines) {
    const base = this.resolvedTextStyle();
    const font = this.app?.fonts?.match?.(base.family, {
      weight: base.weight,
      style: base.style,
    });
    const measured = font?.metrics?.(base.size)?.capHeight;
    if (!measured) return null; // no metrics: leave the box alone
    // Whole pixels: the trimmed box's top is the baseline less this, so a
    // fractional cap height — 9.15px for a 13px face — puts the baseline
    // between two rows, and the rasteriser lands the letters a row low on
    // one backend and half-covers two rows on the other. Rounded, the
    // baseline sits on a pixel wherever the box does.
    const capHeight = Math.round(measured);
    const firstBaseline = lines[0].baseline;
    const lastBaseline = lines[lines.length - 1].baseline;
    return {
      top: Math.max(0, firstBaseline - capHeight),
      bottom: Math.max(0, Math.ceil(layout.height) - lastBaseline),
    };
  }

  /**
   * The layout as it is on screen: the shaped paragraph, and where its box
   * sits in the window. One place, because painting and every geometry
   * question have to agree about it down to the trim — a caret answered from
   * a differently-placed layout is a caret in the wrong place, and nothing
   * about it would look like a bug in this function.
   */
  _placedLayout(shape = true) {
    const content = this.contentBox();
    const layout = this._layoutFor(
      this._wrapWidth(content.width || Infinity),
      shape,
    );
    if (!layout) return null;
    // the box was shortened from the top, so the glyphs come up with it
    const trim = this._trim(layout);
    return {
      layout,
      x: content.x,
      y: content.y - (trim ? trim.top : 0),
    };
  }

  /** The paragraph as one string — what the indices below index into. A
   * nested `<text>` is a span of this one, so its characters are in here too,
   * at the position they are written at. */
  textContent() {
    return this.collectSpans([])
      .map((span) => span.text)
      .join('');
  }

  textIndexAt(x, y) {
    const placed = this._placedLayout();
    if (!placed) return 0;
    return placed.layout.indexAt(x - placed.x, y - placed.y);
  }

  textCaretRect(index) {
    const placed = this._placedLayout();
    if (!placed) return null;
    const caret = placed.layout.caretPosition(index);
    return {
      x: placed.x + caret.x,
      y: placed.y + caret.y,
      width: 0,
      height: caret.height,
    };
  }

  textRangeRects(start, end) {
    const placed = this._placedLayout();
    if (!placed) return [];
    return rangeBands(placed.layout, this.textContent(), start, end).map(
      (band) => ({
        x: placed.x + band.x,
        y: placed.y + band.y,
        width: band.width,
        height: band.height,
      }),
    );
  }

  paintContent(ctx) {
    const placed = this._placedLayout();
    if (!placed) return;
    this._keepInkReach(placed);
    this._paintSelection(ctx);
    if (this._paintsStrip()) {
      this._paintStrip(ctx, placed);
      return;
    }
    placed.layout.draw(ctx, placed.x, placed.y);
  }

  /**
   * Where this paragraph puts ink, when that is outside its box: the box
   * grown by the ink it has on the screen now, before a layout pass, and by
   * the ink the frame is about to draw, after one.
   *
   * The glyphs are drawn where the layout puts them, and two things put them
   * past the box. A word too wide for the box and with nowhere to break is
   * drawn whole, across the box's edge. And a box trimmed to its capitals
   * (`textBoxTrim`) leaves every descender and every ascender taller than a
   * capital outside it, by design. A change that repaints the paragraph —
   * its colour, its characters — claimed the box, so the ink outside it kept
   * the old colour, or stayed after the word was gone.
   */
  _ownPaintBounds() {
    let bounds = super._ownPaintBounds();
    // Both, whenever it is asked. A claim made before this frame's layout
    // wants the ink on the screen, one made after it the ink about to be
    // drawn — and so does everything the paint sizes from these bounds,
    // which asks before this paragraph has ever drawn: an ancestor's
    // `opacity` draws the subtree into a surface this big, and one sized
    // before the ink was known cut a word's overflow off at the box, on the
    // first frame only. The union is never smaller than either.
    const shown = this._inkOnScreen();
    if (shown) bounds = unionRect(bounds, shown);
    const placed = this._inkPlaced();
    if (placed) bounds = unionRect(bounds, placed);
    return bounds;
  }

  /**
   * A paragraph that moved claims its ink past its box, where it was and
   * where it lands, beside the claims the box makes (`Node._assignAbs`).
   *
   * Those are the box's rect, grown by its outline and shadow, and a rect
   * of no area claims nothing — there were, or will be, no pixels there. A
   * paragraph squeezed to no height by the row it sits in still draws its
   * lines, though, below a box of none: moved along by a sibling, it left
   * its old glyphs on the screen and drew its new ones nowhere.
   */
  _assignAbs(x, y, width, height) {
    const old = this.abs;
    const shown = this._inkOnScreen();
    super._assignAbs(x, y, width, height);
    if (this.abs === old || !layoutDiff.sink) return;
    const shift = layoutDiff.shift;
    // riding a blit: the ink moved with the pixels, and claims nothing
    if (
      shift &&
      old.x + shift.x === x &&
      old.y + shift.y === y &&
      old.width === width &&
      old.height === height
    ) {
      return;
    }
    if (shown) {
      const was = shift
        ? { ...shown, x: shown.x + shift.x, y: shown.y + shift.y }
        : shown;
      layoutDiff.sink(insetRect(was, -DAMAGE_SLOP), this);
    }
    const placed = this._inkPlaced();
    if (placed) layoutDiff.sink(insetRect(placed, -DAMAGE_SLOP), this);
  }

  /** The rect the lines of a placed layout cover, and their glyphs' ink
   *  where it reaches past them, in window coordinates. */
  _inkOf({ layout, x, y }) {
    const lines = layout.lines;
    if (!lines?.length) return null;
    let left = Infinity;
    let right = -Infinity;
    for (const line of lines) {
      left = Math.min(left, line.x);
      right = Math.max(right, line.x + line.width);
    }
    let top = 0;
    let bottom = layout.height;
    const glyphs = glyphInk(layout);
    if (glyphs) {
      // each is ±Infinity where nothing was found to reach that way
      left = Math.min(left, glyphs.left);
      right = Math.max(right, glyphs.right);
      top = Math.min(top, glyphs.top);
      bottom = Math.max(bottom, glyphs.bottom);
    }
    return {
      x: x + left,
      y: y + top,
      width: right - left,
      height: bottom - top,
    };
  }

  /** The ink the frame will draw, where it reaches past the box. */
  _inkPlaced() {
    // a paragraph not laid out yet has no box to be placed in
    const box = this.abs;
    if (!(box.width > 0 || box.height > 0)) return null;
    // Shaped only once this frame's layout has run, when the paint is about
    // to need the very same layout: before it, a claim at the commit would
    // shape every string a batch of input passes through, painted or not.
    // The measure pass does not always make the one the paint draws — a
    // box of no width is drawn unwrapped — and a paragraph moved into one
    // claimed none of its new ink.
    const placed = this._placedLayout(this.root?._laidOut === true);
    return placed ? outside(this._inkOf(placed), box) : null;
  }

  /** The ink on the screen, where it reaches past the box: kept by the last
   *  paint as distances from the box's edges, so it rides a scroll's shift
   *  with the box. */
  _inkOnScreen() {
    const reach = this._inkReach;
    if (!reach) return null;
    const box = this.abs;
    return {
      x: box.x - reach.left,
      y: box.y - reach.top,
      width: box.width + reach.left + reach.right,
      height: box.height + reach.top + reach.bottom,
    };
  }

  /** Remember how far past the box this paint's ink reaches. A reach that
   *  changed is a changed paint bound, so the cached ones above it go. */
  _keepInkReach(placed) {
    const ink = outside(this._inkOf(placed), this.abs);
    const box = this.abs;
    const reach = ink && {
      left: Math.max(0, box.x - ink.x),
      top: Math.max(0, box.y - ink.y),
      right: Math.max(0, ink.x + ink.width - (box.x + box.width)),
      bottom: Math.max(0, ink.y + ink.height - (box.y + box.height)),
    };
    const was = this._inkReach;
    if (
      reach === was ||
      (reach &&
        was &&
        reach.left === was.left &&
        reach.top === was.top &&
        reach.right === was.right &&
        reach.bottom === was.bottom)
    ) {
      return;
    }
    this._inkReach = reach;
    this._clearPaintBounds();
  }

  /**
   * Whether this paragraph is too small to read, and is painted as a strip
   * where its lines are instead of as glyphs (`_paintStrip`).
   *
   * A zoomed-out view — a minimap, a graph at a tenth of its size, a grid
   * of five thousand cells — is a screen full of labels nobody can read,
   * each of which costs a `CTLineDraw` or a glyph-run composite at exactly
   * the price of a legible one. Below a legible size a label is a smudge
   * of its ink, and a strip of that ink at the coverage of small text is
   * the same smudge for one fill. The size is in logical pixels: what is
   * legible is a physical question, and a 5px label is the same size on a
   * 2x panel as on a 1x monitor. `textStripBelow` on `createRoot` moves
   * the line, and `0` keeps glyphs at every size.
   */
  _paintsStrip() {
    const below = textStripBelowFor(this.app);
    return below > 0 && this.resolvedTextStyle().size / this.scale < below;
  }

  /**
   * One rectangle per line, over the band the letters sit in — from a
   * little above the x-height down past the baseline — in the ink at a
   * coverage that reads the way small text does: solid ink would be a bar,
   * and a paragraph is mostly white space at any size.
   */
  _paintStrip(ctx, { layout, x, y }) {
    const lines = layout.lines;
    if (!lines?.length) return;
    const style = this.resolvedTextStyle();
    const em = style.size;
    const ink = cssColorStraight(style.color);
    if (!ink) return;
    const rects = [];
    for (const line of lines) {
      if (!(line.width > 0)) continue;
      rects.push(
        x + line.x,
        y + line.baseline - em * STRIP_ABOVE_BASELINE,
        line.width,
        em * (STRIP_ABOVE_BASELINE + STRIP_BELOW_BASELINE),
      );
    }
    if (!rects.length) return;
    ctx.fillStyle = `rgba(${Math.round(ink[0] * 255)}, ${Math.round(ink[1] * 255)}, ${Math.round(ink[2] * 255)}, ${ink[3] * STRIP_COVERAGE})`;
    ctx.fillRects(rects);
  }

  /** The band under the glyphs, when a document selection reaches this
   * paragraph. Drawn from the same accessors a registered element would use,
   * so the built-in and the custom surface cannot drift apart. */
  _paintSelection(ctx) {
    const range = this._selRange;
    if (!range || range.end <= range.start) return;
    const rects = [];
    for (const r of this.textRangeRects(range.start, range.end)) {
      rects.push(r.x, r.y, r.width, r.height);
    }
    if (!rects.length) return;
    ctx.fillStyle = range.color;
    // one Render.FillRectangles for the whole highlight, however many lines
    // and however many direction changes it took (ntk >= 7.6)
    ctx.fillRects(rects);
  }
}
