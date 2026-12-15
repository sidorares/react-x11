// A field's custom highlights: `highlights` on <textinput> and <textarea>,
// ranges of the value drawn with a background and a text colour of their
// own, besides the field's selection — what a find-in-field marks, what a
// spelling checker underlines with a tint, and what `@react-x11/components`'
// `<Html>` draws for a page's `CSS.highlights` over an `OpaqueRange` of a
// form field (`::highlight(name) { background-color; color }`).
//
// Four decisions, each of which the next reader would otherwise relitigate.
//
// **The offsets are UTF-16 code units**, as `selectionStart` and
// `setSelectionRange` are (fieldselection.js says why), and an offset
// between the two halves of a surrogate pair goes to the character's start.
//
// **Order is paint order.** A later range is drawn over an earlier one, and
// every range under the field's own selection band, which is translucent and
// is the user's: a highlight never hides what they selected.
//
// **The background is the selection's geometry** — `rangeBands`, one band
// per line and per direction run, the bands `textRangeRects` reports — so a
// highlight and a selection over the same range cover the same pixels.
//
// **The colour partitions the text, it does not paint over it.** A run of
// text in another colour is drawn by laying the same text out again in that
// colour and drawing it clipped to its bands, and the field's own ink is
// drawn clipped to everything else (`inkRegions`). Drawing the recoloured
// glyphs over the field's would have been one pass less, and it leaves the
// antialiased edge of every glyph underneath showing as a fringe of the old
// colour. Splitting the layout into runs of different colours would reshape
// at every boundary, and a highlight must never move a glyph. Clipping is a
// rectangle per region, which every backend's context has a fast path for,
// and a range with no `color` costs no draw at all.

import { codePointAtOffset, codeUnitOffsets } from '../textrange.js';
import { rangeBands } from './text.js';

/** How many recoloured layouts a field keeps: one per colour on screen. */
const INK_CACHE = 8;

/**
 * Split a field's box into the regions each ink owns.
 *
 * `lines` are the layout's lines in device rows — `{ y }`, top to bottom —
 * and `bands` the coloured ranges' bands in paint order, each
 * `{ line, x0, x1, color }` with `line` an index into `lines`. Every pixel of
 * `clip` lands in exactly one region: `{ x, y, width, height, color }`, with
 * `color: null` for the field's own ink. A line's strip runs from its top to
 * the next line's, the first from the clip's top and the last to its
 * bottom, so ink that overhangs a line box is drawn by whichever region it
 * lands in rather than lost. Edges are whole pixels, so two neighbours that
 * share one round it the same way and neither leaves a seam nor draws a
 * column twice.
 */
export function inkRegions(lines, bands, clip) {
  const left = Math.floor(clip.x);
  const right = Math.ceil(clip.x + clip.width);
  const top = Math.floor(clip.y);
  const bottom = Math.ceil(clip.y + clip.height);
  if (right <= left || bottom <= top || lines.length === 0) return [];
  // per line, the coloured intervals once later ranges have painted over
  // earlier ones
  const byLine = new Map();
  for (const band of bands) {
    const x0 = Math.max(left, Math.round(band.x0));
    const x1 = Math.min(right, Math.round(band.x1));
    if (x1 <= x0) continue;
    const kept = [];
    for (const iv of byLine.get(band.line) ?? []) {
      if (iv.x1 <= x0 || iv.x0 >= x1) kept.push(iv);
      else {
        if (iv.x0 < x0) kept.push({ x0: iv.x0, x1: x0, color: iv.color });
        if (iv.x1 > x1) kept.push({ x0: x1, x1: iv.x1, color: iv.color });
      }
    }
    kept.push({ x0, x1, color: band.color });
    kept.sort((a, b) => a.x0 - b.x0);
    byLine.set(band.line, kept);
  }
  const regions = [];
  // a run of untouched lines is one region of the field's own ink
  let plainFrom = null;
  const endPlain = (at) => {
    if (plainFrom !== null && at > plainFrom) {
      regions.push({
        x: left,
        y: plainFrom,
        width: right - left,
        height: at - plainFrom,
        color: null,
      });
    }
    plainFrom = null;
  };
  const last = lines.length - 1;
  for (let i = 0; i <= last; i++) {
    const y0 = Math.max(top, i === 0 ? top : Math.round(lines[i].y));
    const y1 = Math.min(
      bottom,
      i === last ? bottom : Math.round(lines[i + 1].y),
    );
    if (y1 <= y0) continue;
    const intervals = byLine.get(i);
    if (!intervals) {
      plainFrom ??= y0;
      continue;
    }
    endPlain(y0);
    let x = left;
    const push = (x0, x1, color) => {
      if (x1 > x0) {
        regions.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, color });
      }
    };
    for (const iv of intervals) {
      push(x, iv.x0, null);
      push(iv.x0, iv.x1, iv.color);
      x = iv.x1;
    }
    push(x, right, null);
  }
  endPlain(bottom);
  return regions;
}

/** The highlight part, installed onto `TextInputNode.prototype` by
 * textinput.js — and so <textarea>'s too. */
export class FieldHighlights {
  /**
   * The `highlights` prop as ranges of the displayed string, in code points
   * — the index space `rangeBands` and the caret speak — in paint order.
   * An entry with no paint, or whose range is empty or reversed once it is
   * clamped to the value, is left out.
   */
  _highlightRanges() {
    const list = this.props.highlights;
    if (!Array.isArray(list) || list.length === 0) return [];
    const value = this.value;
    const shown = this._displayValue();
    const memo = this._highlightMemo;
    if (
      memo &&
      memo.list === list &&
      memo.value === value &&
      memo.shown === shown
    ) {
      return memo.ranges;
    }
    const offsets = codeUnitOffsets(value);
    const ranges = [];
    for (const entry of list) {
      if (!entry) continue;
      const backgroundColor = entry.backgroundColor || null;
      const color = entry.color || null;
      if (!backgroundColor && !color) continue;
      const start = this._clampUnits(entry.start);
      const end = this._clampUnits(entry.end);
      if (end <= start) continue;
      const from = codePointAtOffset(offsets, start);
      const to = codePointAtOffset(offsets, end);
      if (to <= from) continue;
      ranges.push({
        from: this._displayIndex(from),
        to: this._displayIndex(to),
        backgroundColor,
        color,
      });
    }
    this._highlightMemo = { list, value, shown, ranges };
    return ranges;
  }

  /** Each range's bands over `layout` (the value's), in paint order. */
  _highlightBands(layout) {
    const shown = this._displayValue();
    return this._highlightRanges().map((range) => ({
      range,
      bands: rangeBands(layout, shown, range.from, range.to),
    }));
  }

  /**
   * Draw the field's text with the highlights' colours in it: `ink` at
   * (`x`, `y`) as it would be drawn alone, recoloured inside each coloured
   * range. `geometry` is the layout the ranges are measured over — the
   * value's — placed at (`gx`, `gy`), and `inkIn(color)` lays `ink`'s text
   * out again in a colour. With no coloured range this is `ink.draw`.
   */
  _drawHighlightedInk(
    ctx,
    ink,
    x,
    y,
    { highlighted, geometry, gx, gy, clip, inkIn },
  ) {
    const lines = geometry?.lines ?? [];
    const lineAt = new Map(lines.map((line, i) => [line.y, i]));
    const bands = [];
    for (const { range, bands: list } of highlighted) {
      if (!range.color) continue;
      for (const band of list) {
        const line = lineAt.get(band.y);
        if (line === undefined) continue;
        bands.push({
          line,
          x0: gx + band.x,
          x1: gx + band.x + band.width,
          color: range.color,
        });
      }
    }
    if (bands.length === 0) {
      ink.draw(ctx, x, y);
      return;
    }
    const rows = lines.map((line) => ({ y: gy + line.y }));
    const byColor = new Map();
    for (const region of inkRegions(rows, bands, clip)) {
      const list = byColor.get(region.color);
      if (list) list.push(region);
      else byColor.set(region.color, [region]);
    }
    for (const [color, regions] of byColor) {
      const layout = color === null ? ink : inkIn(color);
      for (const r of regions) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(r.x, r.y, r.width, r.height);
        ctx.clip();
        layout.draw(ctx, x, y);
        ctx.restore();
      }
    }
  }

  /** A layout made by `make`, kept under `key` among the field's few
   * recoloured inks. */
  _recoloredInk(key, make) {
    const cache = (this._inkCache ??= new Map());
    let layout = cache.get(key);
    if (!layout) {
      layout = make();
      if (cache.size >= INK_CACHE) cache.delete(cache.keys().next().value);
      cache.set(key, layout);
    }
    return layout;
  }

  /**
   * A new `highlights` array with the same ranges in it is no change: an
   * app that builds the list in render hands a fresh one every commit, and
   * comparing by identity would repaint the field on every keystroke
   * elsewhere. A real change claims the field's own rect, like any other
   * paint-only prop — no layout, and nothing around it.
   */
  paintChanged(next, prev) {
    if (
      next.highlights !== prev.highlights &&
      sameHighlights(next.highlights, prev.highlights)
    ) {
      return super.paintChanged({ ...next, highlights: prev.highlights }, prev);
    }
    return super.paintChanged(next, prev);
  }
}

function sameHighlights(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = b[i];
    if (p === q) continue;
    if (!p || !q) return false;
    if (
      p.start !== q.start ||
      p.end !== q.end ||
      p.backgroundColor !== q.backgroundColor ||
      p.color !== q.color
    ) {
      return false;
    }
  }
  return true;
}
