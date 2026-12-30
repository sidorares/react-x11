// The Cocoa text engine: CoreText behind the same `app.fonts` contract ntk's
// FontManager answers on the X11 backend. The renderer touches exactly this
// surface (design/macos.md §"Text: the engine contract"):
//
//   fonts.layout(spans, base, { maxWidth, align, lineHeight, maxLines,
//                               overflow, direction, overflowWrap })
//     -> { width, height, lines, draw(ctx, x, y),
//          indexAt(x, y), caretPosition(cp), coverage({ pad }) }
//   fonts.match(family, { weight, style }) -> face
//   fonts.fallbackFor(codepoint, family, { weight, style }) -> face | null
//
// and a face is ntk's `Font` as far as a renderer that positions glyphs
// itself reads it — `metrics(size)`, `hasGlyph(cp)`, `glyphIdFor(cp)`,
// `advanceOf(id, size)`, `shape(text, size)` — so a run built here draws
// through `ctx.drawGlyphs` here (issue #432, over @windowkit/appkit 0.3's
// fontGlyphForCodepoint / fontGlyphAdvances / fontFallbackFor /
// fontShapeText / fontWithSize / ctxDrawGlyphs).
//
// Index spaces, because two meet here: `lines[].start/end` and
// `runs[].start/end` are UTF-16 code units (what `rangeBands` in nodes/text.js
// compares against), while `caretPosition()` takes and `indexAt()` returns
// code points (what the selection and caret code speak). CoreText itself is
// UTF-16 end to end; the code-point conversion happens at this boundary and
// nowhere else.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

import { LineBreaker } from 'linebreak';
import { cssColorStraight } from 'ntk/color';
import Font from 'ntk/font';

import { caretOnLine } from '../backend/caret.js';
import { CORETEXT_SHAPED_UNITS, LongText } from './longtext.js';
import { loadNative } from './native.js';

/**
 * WOFF v1 -> sfnt: the same table directory, zlib per table. ~40 lines of
 * unwrapping is what lets every `.woff` an app already ships keep working
 * on this backend without a converter in the build.
 */
function woffToSfnt(woff) {
  const numTables = woff.readUInt16BE(12);
  const flavor = woff.readUInt32BE(4);
  const entries = [];
  for (let i = 0; i < numTables; i++) {
    const at = 44 + i * 20;
    const compLength = woff.readUInt32BE(at + 8);
    const origLength = woff.readUInt32BE(at + 12);
    const offset = woff.readUInt32BE(at + 4);
    const compressed = woff.subarray(offset, offset + compLength);
    entries.push({
      tag: woff.readUInt32BE(at),
      checksum: woff.readUInt32BE(at + 16),
      data: compLength === origLength ? compressed : inflateSync(compressed),
      origLength,
    });
  }
  const headerSize = 12 + numTables * 16;
  let total = headerSize;
  for (const entry of entries) total += (entry.origLength + 3) & ~3;
  const out = Buffer.alloc(total);
  out.writeUInt32BE(flavor, 0);
  out.writeUInt16BE(numTables, 4);
  const pow2 = 1 << Math.floor(Math.log2(numTables));
  out.writeUInt16BE(pow2 * 16, 6); // searchRange
  out.writeUInt16BE(Math.floor(Math.log2(numTables)), 8); // entrySelector
  out.writeUInt16BE(numTables * 16 - pow2 * 16, 10); // rangeShift
  let dataAt = headerSize;
  entries.forEach((entry, i) => {
    const dir = 12 + i * 16;
    out.writeUInt32BE(entry.tag, dir);
    out.writeUInt32BE(entry.checksum, dir + 4);
    out.writeUInt32BE(dataAt, dir + 8);
    out.writeUInt32BE(entry.origLength, dir + 12);
    entry.data.copy(out, dataAt);
    dataAt += (entry.origLength + 3) & ~3;
  });
  return out;
}

/**
 * The system font's two names from before CSS gave it one: `-apple-system`
 * is WebKit's and Gecko's, `BlinkMacSystemFont` is Blink's, and a stack
 * written for the web leads with both — GitHub's is `-apple-system,
 * BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial,
 * sans-serif`. CSS Fonts 4 standardised them as `system-ui`, the name the
 * bridge knows. As families of their own neither exists, so the list moved
 * on to the first one that does and a page written for SF was set in
 * Helvetica. They name this platform's face and mean nothing on another,
 * which is why they are resolved here and not in the X11 engine.
 */
const SYSTEM_UI_ALIASES = new Set(['-apple-system', 'blinkmacsystemfont']);

/** family list string -> array: 'Inter, "SF Pro", sans-serif' */
function familyList(family) {
  const names = Array.isArray(family)
    ? family
    : String(family ?? 'sans-serif')
        .split(',')
        .map((f) => f.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
  return names.map((name) =>
    SYSTEM_UI_ALIASES.has(String(name).toLowerCase()) ? 'system-ui' : name,
  );
}

function numericWeight(weight) {
  if (typeof weight === 'number') return weight;
  if (weight === 'bold') return 700;
  if (weight === 'medium') return 500;
  if (weight === 'semibold') return 600;
  if (weight === 'light') return 300;
  return 400;
}

const isItalic = (style) => style === 'italic' || style === 'oblique';

function parseColor(color) {
  const parsed = cssColorStraight(color ?? '#000');
  return parsed ?? [0, 0, 0, 1];
}

/** UTF-16 offset of each code point boundary, plus the end. */
/** Where each code point of `text` starts, in code units — or null when
 *  the two are the same index, which is all text with no surrogate pair in
 *  it. A table per paragraph was a walk of every character of a document,
 *  every time it was laid out. */
function codeUnitOffsets(text) {
  if (!SURROGATE.test(text)) return null;
  const offsets = [0];
  for (const ch of text) offsets.push(offsets[offsets.length - 1] + ch.length);
  return offsets;
}
const SURROGATE = /[\uD800-\uDFFF]/;
const NO_GEOMETRY = new Float64Array(0);

/**
 * A layout's lines from the bridge's packed geometry (`createLayout`'s
 * `packed`): ten numbers a line, five a run, into the objects the
 * unpacked form has, key for key. A bridge that answered neither form
 * laid out no lines.
 */
function unpackLines(lineData = NO_GEOMETRY, runData = NO_GEOMETRY) {
  const lines = new Array(lineData.length / 10);
  for (let i = 0, l = 0, r = 0; i < lineData.length; i += 10, l++) {
    const runs = new Array(lineData[i + 9]);
    for (let k = 0; k < runs.length; k++, r += 5) {
      runs[k] = {
        x: runData[r],
        width: runData[r + 1],
        start: runData[r + 2],
        end: runData[r + 3],
        rtl: runData[r + 4] === 1,
      };
    }
    lines[l] = {
      x: lineData[i],
      y: lineData[i + 1],
      width: lineData[i + 2],
      height: lineData[i + 3],
      baseline: lineData[i + 4],
      ascent: lineData[i + 5],
      descent: lineData[i + 6],
      start: lineData[i + 7],
      end: lineData[i + 8],
      runs,
    };
  }
  return lines;
}

/**
 * The one line of an empty paragraph, placed the way the native places a
 * line with text in it: a `lineHeight` multiplies the face's natural line,
 * and the leading is split either side of the glyphs (CSS half-leading,
 * which ntk and `@windowkit/appkit` >= 0.15 both follow).
 */
function blankLine(metrics, lineHeight, x) {
  const { ascent, descent } = metrics;
  const natural = metrics.lineHeight ?? ascent + descent;
  const multiple = lineHeight >= 0 && lineHeight < Infinity ? lineHeight : 1;
  const height = natural * multiple;
  return {
    x,
    y: 0,
    width: 0,
    height,
    baseline: (height - (ascent + descent)) / 2 + ascent,
    ascent,
    descent,
    start: 0,
    end: 0,
    runs: [],
  };
}

/** Whether two spans read the same, field for field. */
function sameSpan(a, b) {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
}

class CocoaTextLayout {
  constructor(native, raw, text) {
    this._native = native;
    this._handle = raw.handle;
    this._text = text;
    this._cpToCu = codeUnitOffsets(text);
    this.width = raw.width;
    this.height = raw.height;
    this.lines = raw.lines ?? unpackLines(raw.lineData, raw.runData);
  }

  _cuOf(cp) {
    const t = this._cpToCu;
    if (t === null) return Math.max(0, Math.min(cp, this._text.length));
    return t[Math.max(0, Math.min(cp, t.length - 1))];
  }

  _cpOf(cu) {
    const t = this._cpToCu;
    if (t === null) {
      return cu <= 0 ? 0 : Math.min(Math.ceil(cu), this._text.length);
    }
    // t is sorted; layouts are short, a linear walk is fine
    for (let i = 0; i < t.length; i++) if (t[i] >= cu) return i;
    return t.length - 1;
  }

  /**
   * Hang each run off the span it was laid out from, as ntk's runs hang:
   * `span` is the caller's own object, markers and all — what a painter
   * reads a link's underline or a code chip's background off — and `run`
   * the face and size it was set in, and its direction. CoreText makes one
   * run of two neighbouring spans with the same attributes, a link beside
   * plain text of the same colour, so such a run is cut where the spans
   * meet, at the offset the native gives for that index.
   */
  _hangRuns(sources, runOf) {
    this._sources = sources;
    const starts = [];
    let at = 0;
    for (const source of sources) {
      starts.push(at);
      at += String(source.text).length;
    }
    for (const line of this.lines) {
      const runs = [];
      for (const r of line.runs) this._cutRun(r, line, starts, runOf, runs);
      line.runs = runs;
    }
  }

  _cutRun(r, line, starts, runOf, out) {
    // the span holding the run's first unit
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= r.start) lo = mid;
      else hi = mid - 1;
    }
    const hang = (run, source) => {
      run.span = this._sources[source];
      run.run = runOf(source, run.rtl);
      // which span, for a layout found again with another call's spans; out
      // of sight, so a run is ntk's shape to anything that reads it whole
      Object.defineProperty(run, '_source', { value: source });
      return run;
    };
    let next = lo + 1;
    if (next >= starts.length || starts[next] >= r.end) {
      out.push(hang(r, lo));
      return;
    }
    // where each span that starts inside the run begins, from the line's
    // origin, as the run's own `x` is measured
    const edges = [r.start];
    const at = [r.rtl ? r.x + r.width : r.x];
    const sources = [lo];
    for (; next < starts.length && starts[next] < r.end; next += 1) {
      edges.push(starts[next]);
      at.push(this._native.layoutCaret(this._handle, starts[next]).x - line.x);
      sources.push(next);
    }
    edges.push(r.end);
    at.push(r.rtl ? r.x : r.x + r.width);
    const pieces = [];
    for (let i = 0; i < sources.length; i += 1) {
      const a = at[i];
      const b = at[i + 1];
      pieces.push(
        hang(
          {
            ...r,
            start: edges[i],
            end: edges[i + 1],
            x: Math.min(a, b),
            width: Math.abs(b - a),
          },
          sources[i],
        ),
      );
    }
    // a line's runs go left to right, and a right-to-left run's first span
    // is its rightmost piece
    if (r.rtl) pieces.reverse();
    out.push(...pieces);
  }

  /**
   * This layout for another call's spans: the same text set the same way,
   * which is what found it in the cache. Spans that are the same, or read
   * the same field for field, are the same layout — an immediate-mode caller
   * that builds its spans afresh every paint is answered with the object it
   * had. A caller whose markers differ — a link here, plain text there — has
   * the runs pointed at its own spans, in a copy.
   */
  _forSources(sources) {
    const mine = this._sources;
    if (
      !mine ||
      (mine.length === sources.length &&
        mine.every((source, i) => sameSpan(source, sources[i])))
    ) {
      return this;
    }
    // a paragraph ntk laid out keeps its own kind (longtext.js)
    const copy = Object.create(Object.getPrototypeOf(this));
    Object.assign(copy, this);
    copy._sources = sources;
    copy.lines = this.lines.map((line) => ({
      ...line,
      runs: line.runs.map((r) => {
        const run = { ...r, span: sources[r._source] };
        Object.defineProperty(run, '_source', { value: r._source });
        return run;
      }),
    }));
    return copy;
  }

  draw(ctx, x, y) {
    ctx._drawLayout(this, x, y);
  }

  /**
   * An empty paragraph as ntk lays it out: one line with no runs, as tall as
   * a line of the face it would have been set in. CoreText sets no line for
   * no text, and a layout with no lines has no height and a caret of none —
   * so an empty field's caret was its three-pixel mark padding either side
   * of nothing, and grew to the line the moment the first letter arrived.
   */
  _setBlank(line) {
    this.lines = [line];
    this.height = line.height;
    this._blank = line;
  }

  /** Code point boundary nearest the point, in layout coordinates. */
  indexAt(x, y) {
    return this._cpOf(this._native.layoutIndexAt(this._handle, x, y));
  }

  /** Caret rect for a code-point index: { x, y, height, line }. */
  caretPosition(cp) {
    // an empty paragraph's one line is made here, and the caret on it is
    // where it would be with a letter typed, so typing moves it sideways and
    // nothing else
    const blank = this._blank;
    const caret = blank
      ? { x: blank.x, y: blank.y, height: blank.height, line: 0 }
      : this._native.layoutCaret(this._handle, this._cuOf(cp));
    return caretOnLine(caret, this.lines);
  }

  /**
   * How much of each device pixel the glyphs cover, one byte a pixel,
   * without drawing them anywhere (#673) — for text that is drawn where a 2D
   * context is not, a GL surface's labels. The raster is the layout's box in
   * whole pixels with `pad` round it, the layout's origin at (pad, pad).
   *
   * The bridge's `layoutCoverage`: each glyph's CoreText outline where the
   * run put it, unrounded, filled once by the signed-area accumulation ntk
   * rasterizes with, so the X11 engine and this one give the same bytes for
   * the same outlines — and none of the font smoothing the screen gets. Not
   * CoreText's glyph rasterizer, which shrinks a small glyph's counters even
   * with smoothing off. Null on a bridge that predates it (`@windowkit/appkit`
   * before 0.13.0), so a caller keeps its readback.
   */
  coverage({ pad = 0 } = {}) {
    if (typeof this._native.layoutCoverage !== 'function') return null;
    return this._native.layoutCoverage(this._handle, pad) ?? null;
  }
}

/**
 * What a break at the end of a run consumes: the trailing whitespace ntk's
 * tokenizer strips — a line's width never counts it, on either engine — and
 * a hard line break, which is an opportunity the text already spells out and
 * must not become a second one (an empty line in the measurement).
 */
const RUN_TAIL = /[ \t\u00a0]*(?:\r\n|[\n\r\u2028\u2029])?[ \t\u00a0]*$/;

/**
 * The same spans with a hard break at every UAX#14 line-break opportunity,
 * and the whitespace each break consumes dropped: one unbreakable run per
 * line. Laid out with no width bound, the widest line is then the longest
 * word — which is the answer to "how narrow can you be?", CSS's min-content.
 *
 * **Why the text is broken here rather than by asking CoreText for a narrow
 * line.** CoreText's line breaker must make progress whatever width it is
 * given, so a paragraph offered zero (or a pixel) comes back broken *inside*
 * its words: the caption in examples/animation.jsx measures 61 lines and 13px
 * wide, a floor of one character. A floor under the longest word is worse
 * than no floor at all — it lets a flex column shrink to where the text has
 * nowhere left to wrap. Breaking the text here asks CoreText only to shape
 * and measure, which is the half of it that has no opinion.
 *
 * The opportunities come from the `linebreak` package **ntk breaks its own
 * lines with**, so the two engines agree on where a line may break and a
 * tree measures the same on both backends.
 */
function brokenAtEveryOpportunity(spans) {
  const text = spans.map((span) => span.text).join('');
  if (!text) return spans;
  // Each run is [start, end) with its trailing whitespace trimmed off, so a
  // line is as wide as its ink — the same measurement ntk reports, which
  // strips the trailing run too.
  const runs = [];
  const breaker = new LineBreaker(text);
  let start = 0;
  for (let bk = breaker.nextBreak(); bk; bk = breaker.nextBreak()) {
    const run = text.slice(start, bk.position);
    runs.push([start, bk.position - (RUN_TAIL.exec(run)?.[0].length ?? 0)]);
    start = bk.position;
  }
  if (start < text.length) runs.push([start, text.length]);
  if (runs.length < 2) return spans; // one run: nothing may break anyway

  // Where each span sits in that text, so a run can be cut out of the spans
  // it crosses — a break between two `<text>` children of different sizes is
  // an ordinary opportunity, and the two sides keep their own faces.
  const placed = [];
  let at = 0;
  for (const span of spans) {
    placed.push({ span, start: at, end: (at += span.text.length) });
  }
  const out = [];
  let previous = spans[0];
  runs.forEach(([from, to], i) => {
    // The separator carries the attributes of the span before it: the native
    // needs a font on every span, and a newline draws nothing.
    if (i > 0) out.push({ ...previous, text: '\n' });
    for (const p of placed) {
      const a = Math.max(from, p.start);
      const b = Math.min(to, p.end);
      if (b <= a) continue;
      previous = p.span;
      out.push({
        ...p.span,
        text: p.span.text.slice(a - p.start, b - p.start),
      });
    }
  });
  return out;
}

/** What a paragraph ends in when it did not fit. A face without the mark
 *  gets a substituted one from CoreText, where ntk falls back to three
 *  dots of its own — a difference only a face missing U+2026 can show. */
const ELLIPSIS = '\u2026';

/**
 * The broken spans as a paragraph that **elides**: the first `maxLines - 1`
 * lines, then a line that is only the ellipsis — set in the font of the run
 * the cut fell in, as ntk sets it.
 *
 * This is the min-content floor of a paragraph that ends in a `…`. It is not
 * the same question as a wrapping one's: a paragraph that may wrap has to be
 * at least its longest word, because there is nowhere else for that word to
 * go, while one that elides has somewhere — an offer narrower than its text
 * is answered by cutting the text, so the width it *needs* is the mark that
 * says so. ntk answers exactly that (a `<text textWrap="nowrap"
 * textOverflow="ellipsis">` measures 30.472 at an offer of zero, which is
 * the width of `…` in the same face, to the third decimal), and the two
 * engines are supposed to measure a tree the same way.
 *
 * The cut is made here rather than by the native for a reason worth
 * keeping: eliding is a question about a width, and the min-content probe
 * has none to give. Asked to elide with no bound, CoreText keeps the line
 * count but puts everything that was over it back on the last line — a
 * `<Select>` caption floored at 472.5 against a max-content of 506.9, which
 * pinned every eliding label on this backend at its full width and made it
 * overflow sideways rather than give way — react-x11 #512.
 */
function cappedToEllipsis(broken, maxLines) {
  // A cap below one keeps one, as `_maxLines` does: nothing renders no
  // paragraph at all, and a floor of zero is not a measurement.
  const cap = Math.max(1, Math.floor(maxLines));
  const lines = [[]];
  for (const span of broken) {
    if (span.text === '\n') lines.push([]);
    else lines.at(-1).push(span);
  }
  // Nothing over the cap is nothing to stand for: a paragraph that fits in
  // its lines is measured as the lines, ellipsis or not.
  if (lines.length <= cap) return broken;

  const cut = lines[cap - 1]?.[0] ?? broken[0];
  const out = [];
  for (const line of lines.slice(0, cap - 1)) {
    if (out.length) out.push({ ...out.at(-1), text: '\n' });
    out.push(...line);
  }
  if (out.length) out.push({ ...out.at(-1), text: '\n' });
  out.push({ ...cut, text: ELLIPSIS });
  return out;
}

const ALIGN_FLUSH = { left: 0, center: 0.5, right: 1 };

/** ntk's `justify` as the bridge takes it, in bits: 1 for the lines that go
 * on to another, 2 for the paragraph's last and each a forced break ends. */
function justifyBits(justify) {
  if (justify === true || justify === 'rest') return 1;
  if (justify === 'last') return 2;
  return justify === 'all' ? 3 : 0;
}

function flushFor(align, direction) {
  if (align === 'start' || align === undefined) {
    return direction === 'rtl' ? 1 : 0;
  }
  if (align === 'end') return direction === 'rtl' ? 0 : 1;
  return ALIGN_FLUSH[align] ?? 0;
}

const GENERIC_FAMILIES = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'system-ui',
  'ui-sans-serif',
  'ui-monospace',
  ...SYSTEM_UI_ALIASES,
]);

/** The face of `faces` nearest `weight`, an italic only for an italic. */
function nearestFace(faces, weight, italic) {
  let best = null;
  let bestCost = Infinity;
  for (const face of faces) {
    const cost =
      Math.abs(face.weight - weight) + (face.italic === italic ? 0 : 1000);
    if (cost < bestCost) {
      bestCost = cost;
      best = face;
    }
  }
  return best;
}

/** The size a face is probed at when the question has no size in it. */
const PROBE_SIZE = 14;

/** How many loaded faces have had a face made (`_registeredFace`). */
let registeredFaces = 0;
/** And how many ntk has opened (`_loadedFile`), for a key of each one's own. */
let openedFiles = 0;

/** A character set with the one before it: a mark, a joiner, a variation
 *  selector. */
const MARK = /^\p{M}$/u;
function clings(char) {
  const cp = char.codePointAt(0);
  return (
    cp === 0x200c ||
    cp === 0x200d ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    MARK.test(char)
  );
}

/**
 * A face — what `match()` and `fallbackFor()` answer — in the shape of
 * ntk's `Font` as far as a renderer that positions glyphs itself reads it
 * (ntk docs/text.md#glyph-runs): `metrics`, `hasGlyph`, `glyphIdFor`,
 * `advanceOf`, `shape`. The face defers size the way ntk's does: `_handle`
 * is the CTFont at a concrete pixel size, and every member that needs one
 * asks for it, so one face serves a terminal at 13px and a label at 24px.
 *
 * Glyph ids are the font's own indices in both engines, so a run built
 * from `glyphIdFor` here draws through `ctx.drawGlyphs` here with no
 * translation; `run.font` is simply this object.
 */
export class CocoaFace {
  /**
   * @param manager the CocoaFontManager
   * @param key stable identity (the match key, or the PostScript name of a
   *   face that arrived by substitution)
   * @param sizedHandle (size) => CTFont handle for this face at that size
   */
  constructor(manager, key, sizedHandle) {
    this._manager = manager;
    this.key = key;
    this._sizedHandle = sizedHandle;
    this._sized = new Map(); // size -> handle
    this._covers = new Map(); // code point -> face that covers it | null
    this._names = null;
    // the family list a face from `match()` was asked for: which loaded
    // faces it may borrow from (`_fallbackFrom`); none for any other face
    this._family = null;
  }

  _handle(size) {
    const s = Number.isFinite(size) && size > 0 ? size : PROBE_SIZE;
    let handle = this._sized.get(s);
    if (handle === undefined) {
      handle = this._sizedHandle(s) ?? null;
      this._sized.set(s, handle);
    }
    return handle;
  }

  _name() {
    if (!this._names) {
      const m = this._manager._native.fontMetrics(this._handle(PROBE_SIZE));
      this._names = {
        familyName: m.familyName ?? '',
        postscriptName: m.postScriptName ?? '',
      };
    }
    return this._names;
  }

  /** The family CoreText resolved — `Menlo`, `Apple Color Emoji`. */
  get familyName() {
    return this._name().familyName;
  }

  /** ntk's spelling of the PostScript name, for callers written against
   *  its `Font`. */
  get postscriptName() {
    return this._name().postscriptName;
  }

  /**
   * Scaled to a pixel size. CoreText's names (`leading`) and ntk's
   * (`lineGap`, `lineHeight`) side by side, so a caller written against
   * either reads a finite line height.
   */
  metrics(size) {
    const m = this._manager._native.fontMetrics(this._handle(size));
    return {
      ...m,
      lineGap: m.leading,
      lineHeight: m.ascent + m.descent + m.leading,
    };
  }

  /**
   * Coverage. A code point (ntk's contract) or a string — the two forms
   * `hasGlyph` has been asked in.
   */
  hasGlyph(codepoint) {
    if (typeof codepoint === 'number')
      return this.glyphIdFor(codepoint) !== null;
    return this._manager._native.fontHasGlyph(
      this._handle(PROBE_SIZE),
      String(codepoint),
    );
  }

  /**
   * Glyph id for a code point, or `null` when this face does not map it —
   * the lookup twin of `hasGlyph` (ntk#254). A cmap lookup only: no
   * shaping, so text that needs ligatures or marks goes through `shape()`.
   */
  glyphIdFor(codepoint) {
    if (typeof codepoint !== 'number') return null;
    return this._manager._native.fontGlyphForCodepoint(
      this._handle(PROBE_SIZE),
      codepoint,
    );
  }

  /** Nominal (unshaped) horizontal advance of a glyph id, in pixels at
   *  `size`. */
  advanceOf(glyphId, size) {
    const advances = this._manager._native.fontGlyphAdvances(
      this._handle(size),
      [glyphId],
    );
    return advances[0] ?? 0;
  }

  /**
   * Shape a run of text at a pixel size: `{ font, size, direction, width,
   * glyphs: [{ id, ax, dx, dy }] }`, glyphs in visual order with ntk's
   * pen contract — `ax` the advance, `dx`/`dy` the drawing offset from the
   * pen (y up). One CTLine through the typesetter (`fontShapeText`),
   * which is what a cluster — a base with combining marks, an emoji
   * sequence, a variation selector — needs and a grid renderer bypasses
   * for everything else; the terminal shapes a cluster at a time and
   * caches the run, so the typesetter runs once per distinct cluster.
   *
   * One thing ntk's `shape()` never does happens here: CoreText substitutes
   * a face for characters this one lacks instead of shaping them as
   * `.notdef`, and a glyph from a substituted run carries that face as
   * `font` — an extra field ntk's contract ignores and this backend's
   * `drawGlyphs` honours, so `☺️` in Menlo comes out as the emoji rather
   * than Menlo's glyph at the emoji font's index.
   */
  shape(text, size, opts = {}) {
    const manager = this._manager;
    const raw = manager._native.fontShapeText(this._handle(size), String(text));
    const glyphs = [];
    let pen = 0;
    for (const run of raw.runs) {
      const face = run.font ? manager._faceOfHandle(run.font, size) : null;
      for (let i = 0; i < run.glyphs.length; i++) {
        const ax = run.advances[i];
        const glyph = {
          id: run.glyphs[i],
          ax,
          dx: run.positions[i * 2] - pen,
          dy: run.positions[i * 2 + 1],
        };
        if (face) glyph.font = face;
        glyphs.push(glyph);
        pen += ax;
      }
    }
    return {
      font: this,
      size,
      direction: opts.direction ?? 'ltr',
      width: raw.width,
      glyphs,
    };
  }

  /**
   * A face that covers `codepoint` when this one does not — this face
   * itself when it does, `null` when nothing on the system does. Faces the
   * app loaded that this face's family list names first, then CoreText's
   * cascade off this face (`fontFallbackFor`). Cached per code point.
   */
  _coverFor(codepoint) {
    if (this._covers.has(codepoint)) return this._covers.get(codepoint);
    const found = this._manager._fallbackFrom(this, codepoint, this._family);
    this._covers.set(codepoint, found);
    return found;
  }
}

/**
 * The features a letter-spaced span is set with: CSS's rule, and ntk's, that
 * the optional ligatures come off where letters are spaced — an `fi` drawn as
 * one glyph cannot open in its middle — unless the style names them.
 */
const OPTIONAL_LIGATURES_OFF = Object.freeze({
  liga: 0,
  clig: 0,
  dlig: 0,
  hlig: 0,
});
function spacedFeatures(features, spacing) {
  if (!spacing) return features;
  return features
    ? { ...OPTIONAL_LIGATURES_OFF, ...features }
    : OPTIONAL_LIGATURES_OFF;
}

/** The text the kept typesetters may hold, in UTF-16 units: a document of
 *  about a megabyte, at 25 bytes a unit in CoreText. */
const KEPT_TYPESETTER_UNITS = 1 << 20;

export class CocoaFontManager {
  /**
   * @param native the @windowkit/appkit module; the tests hand in a fake
   * @param options.scale the app's backing scale. A size this engine is
   *   handed is in device pixels, and CoreText reads some of a face's data
   *   by point size — San Francisco's optical size and tracking, Apple Color
   *   Emoji's `trak` — so a font made at the device size is the face as it
   *   is set at twice the size on a 2x display: a 13px label 8% narrower
   *   than AppKit sets it, a 19px emoji 1em wide where it is 23pt at 19pt.
   *   The bridge makes a font at `size / scale` points under a matrix of
   *   `scale` instead (windowkit/appkit#106), and answers in device pixels
   *   as before. A bridge older than that ignores the scale and sets the
   *   text as it always did.
   */
  constructor(native = loadNative(), { scale = 1 } = {}) {
    this._native = native;
    // the trailing argument cgFontWithSize and fontByPostScriptName take,
    // and nothing at 1x, so a 1x app asks the bridge what it always asked
    this._scale = scale > 0 && Number.isFinite(scale) ? scale : 1;
    this._scaleArgs = this._scale === 1 ? [] : [this._scale];
    this._fonts = new Map(); // family|weight|italic|size -> handle
    // handle -> features key -> the handle with those features set
    this._featured = new WeakMap();
    // handle -> variations key -> the handle at those axis values
    this._varied = new WeakMap();
    this._faces = new Map(); // family|weight|italic -> face wrapper
    this._registered = new Map(); // lowercase family -> [{cg, weight, italic}]
    // a list's loaded families after its matched one (`_borrowers`), and a
    // loaded face's CTFont at each size it lends at (`_registeredHandle`)
    this._lenders = new Map();
    this._cgSized = new Map();
    this._byKey = new Map(); // ntk Font key -> { cg } | { ps }
    this._sized = new Map(); // face key|size|variations -> CTFont handle
    this._layouts = new Map(); // layout signature -> CocoaTextLayout (LRU)
    // a paragraph too long for CoreText to shape (longtext.js), and the CGFont
    // each face it was laid out in draws with
    this._long = new LongText();
    this._fileCg = new WeakMap(); // ntk Font -> CGFont
    this._faceByPs = new Map(); // PostScript name -> face CoreText chose itself
    // paragraph -> its typesetter, kept to lay it out at another width
    // (`_keptTypesetter`); LRU, bounded by the UTF-16 units they hold. Only
    // a bridge that keeps them (`@windowkit/appkit` 0.14) has the verb.
    this._keeps = typeof native.releaseTypesetter === 'function';
    this._typesetters = new Map();
    this._typesetterUnits = 0;
  }

  /**
   * Make fonts at another scale from here on — a `<Frame>` pane taking the
   * host's (`CocoaApp.adoptPaneScale`). Every handle made at the old one is
   * let go: a size is in device pixels, so the same size at another scale
   * is another point size, which is another optical size of San Francisco
   * and another tracking. What the app loaded stays loaded.
   */
  setScale(scale) {
    const next = scale > 0 && Number.isFinite(scale) ? scale : 1;
    if (next === this._scale) return;
    this._scale = next;
    this._scaleArgs = next === 1 ? [] : [next];
    this._fonts.clear();
    this._lenders.clear();
    this._cgSized.clear();
    this._faces.clear();
    this._sized.clear();
    this._layouts.clear();
    // a face CoreText chose sizes itself by copying the handle it arrived
    // as, and a copy keeps the scale it was made at
    this._faceByPs.clear();
    for (const faces of this._registered.values()) {
      for (const reg of faces) reg.face = null;
    }
    this._forgetTypesetters();
  }

  /**
   * A paragraph's typesetter, kept from a layout of the same text at any
   * width. Two thirds of a layout is the text becoming glyphs — the
   * attributed string, then CoreText's shaping — and a paragraph laid out
   * at another width breaks the same glyphs into other lines: a window
   * resize lays a document out at every width it passes through, and a
   * paragraph's max-content and wrapped measurements are two layouts of
   * one text. The cache holds `KEPT_TYPESETTER_UNITS` of text, about
   * 25 MB, which is a long document; past that the paragraph laid out
   * least recently is let go.
   */
  _keptTypesetter(key) {
    const kept = this._typesetters.get(key);
    if (kept === undefined) return null;
    this._typesetters.delete(key);
    this._typesetters.set(key, kept);
    return kept.handle;
  }

  _keepTypesetter(key, handle, units) {
    this._typesetters.set(key, { handle, units });
    this._typesetterUnits += units;
    while (this._typesetterUnits > KEPT_TYPESETTER_UNITS) {
      const [oldest, entry] = this._typesetters.entries().next().value;
      this._typesetters.delete(oldest);
      this._typesetterUnits -= entry.units;
      this._native.releaseTypesetter(entry.handle);
    }
  }

  _forgetTypesetters() {
    for (const { handle } of this._typesetters.values()) {
      this._native.releaseTypesetter(handle);
    }
    this._typesetters.clear();
    this._typesetterUnits = 0;
  }

  /** A face the app loaded joins the fallback of every family list that
   *  names it: what the faces that outlive `_faces.clear()` remembered about
   *  coverage is stale. */
  _forgetCovers() {
    for (const face of this._faceByPs.values()) face._covers.clear();
    for (const faces of this._registered.values()) {
      for (const reg of faces) reg.face?._covers.clear();
    }
  }

  /**
   * `openFont()`'s engine seam (src/fonts.js `openThrough`): parse the face
   * with fontkit — the object applications read metrics and axes off — and
   * feed the same bytes to CoreText so the face RENDERS here too, by
   * family name or as a `span.font`. An opened file is a face the user
   * chose to look at; a backend where it measures but draws as the system
   * font answers a different question than the one asked.
   */
  _open(candidate) {
    const { key, path, data, postscriptName } = candidate;
    const font =
      path !== undefined
        ? Font.loadSync(path, postscriptName)
        : Font.fromData(data, candidate);
    try {
      let bytes =
        path !== undefined
          ? readFileSync(path)
          : Buffer.isBuffer(data)
            ? data
            : Buffer.from(data.buffer ?? data);
      const magic = bytes.length >= 4 ? bytes.readUInt32BE(0) : 0;
      if (magic === 0x774f4646) bytes = woffToSfnt(bytes);
      if (magic !== 0x774f4632 /* woff2 stays fontkit-only */) {
        const info = this._native.fontFromData(bytes);
        // a .ttc's data handle is its FIRST face; when a specific face was
        // asked for and this is not it, leave rendering to the PostScript
        // route (installed collections resolve there anyway)
        const face = postscriptName ?? font.postscriptName;
        if (info && (!face || info.postScriptName === face)) {
          this._byKey.set(font.key ?? key, { cg: info.cg });
          const family = (info.familyName ?? '').toLowerCase();
          if (family) {
            const faces = this._registered.get(family) ?? [];
            faces.push({
              cg: info.cg,
              weight: numericWeight(info.weight),
              italic: Boolean(info.italic),
            });
            this._registered.set(family, faces);
          }
          this._fonts.clear();
          this._lenders.clear();
          this._faces.clear();
          this._sized.clear();
          this._forgetCovers();
        }
      }
    } catch {
      // the fontkit face still measures; rendering falls back by family
    }
    return font;
  }

  /**
   * A CTFont for an ntk `Font` face handed over as `span.font` — the way
   * the fonts app renders the face it opened, and the way `loadFont`'s
   * faces reach glyphs. Resolution: an installed face by its exact
   * PostScript name; otherwise the file's own bytes (unwrapping `.woff`),
   * cached per face key.
   */
  _faceFont(face, size, variations) {
    // an instance ntk cut of a variable face is that face at its axis values:
    // its own bytes are the default instance's
    if (face.variationOf) {
      variations = { ...face.variationCoords, ...variations };
      face = face.variationOf;
    }
    // a loaded file's face that `_loadedFile` opened: drawn with the very
    // font it was loaded as. By PostScript name CoreText would answer with
    // another of that name, and web fonts often share one
    const loaded = this._fileCg.get(face);
    if (loaded !== undefined) {
      return this._withVariations(
        this._registeredHandle(loaded, size),
        variations,
      );
    }
    const key = face.key ?? `${face.path ?? ''}#${face.postscriptName ?? ''}`;
    let entry = this._byKey.get(key);
    if (!entry) {
      entry = {};
      const ps = face.postscriptName;
      if (ps && this._native.fontByPostScriptName(ps, 12)) {
        entry.ps = ps;
      } else {
        let data = null;
        if (face.path) {
          try {
            data = readFileSync(face.path);
          } catch {
            data = null;
          }
        }
        if (!data && face.fk?.stream?.buffer) {
          data = Buffer.from(face.fk.stream.buffer);
        }
        if (data) {
          if (data.length >= 4 && data.readUInt32BE(0) === 0x774f4646) {
            data = woffToSfnt(data);
          }
          const info = this._native.fontFromData(data);
          if (info) entry.cg = info.cg;
        }
      }
      this._byKey.set(key, entry);
    }
    const sizedKey = `${key}|${size}|${variations ? JSON.stringify(variations) : ''}`;
    let handle = this._sized.get(sizedKey);
    if (handle) return handle;
    if (entry.ps) {
      handle = this._native.fontByPostScriptName(
        entry.ps,
        size,
        ...this._scaleArgs,
      );
    } else if (entry.cg) {
      handle = this._native.cgFontWithSize(entry.cg, size, ...this._scaleArgs);
    }
    if (!handle) return null;
    handle = this._withVariations(handle, variations);
    this._sized.set(sizedKey, handle);
    return handle;
  }

  /**
   * `handle` with OpenType features set — `fontApplyFeatures`, which
   * `@windowkit/appkit` has from 0.11.0 — for the resolved `features` a
   * style hands the engines, tag → value. Kept per handle, so a paragraph
   * laid out every repaint asks the bridge for a featured font once. A
   * bridge without the verb gets the handle back as it was
   * (`_textAdjustments`).
   */
  _withFeatures(handle, features) {
    if (!handle || !features || !this._textAdjustments()) return handle;
    let perHandle = this._featured.get(handle);
    if (!perHandle) this._featured.set(handle, (perHandle = new Map()));
    const key = JSON.stringify(features);
    let featured = perHandle.get(key);
    if (!featured) {
      featured = this._native.fontApplyFeatures(handle, features);
      perHandle.set(key, featured);
    }
    return featured;
  }

  /**
   * Whether the bridge sets features and letter spacing at all. Both arrived
   * in one `@windowkit/appkit` release, `fontApplyFeatures` with the span's
   * `letterSpacing`; an older bridge takes the span option and ignores it,
   * so the verb is what answers for both.
   *
   * Without them the text draws as the face has it — digits proportional,
   * letters unspaced — and nothing else goes wrong. But a style that asked
   * for either and got nothing is a question with no thread to pull, so
   * development says so, once.
   */
  _textAdjustments() {
    if (typeof this._native.fontApplyFeatures === 'function') return true;
    if (process.env.NODE_ENV !== 'production' && !this._warnedAdjustments) {
      this._warnedAdjustments = true;
      console.warn(
        'react-x11: this @windowkit/appkit has no fontApplyFeatures, so ' +
          'letterSpacing, fontVariantNumeric and fontFeatureSettings do ' +
          'nothing on the Cocoa backend. Update @windowkit/appkit to the ' +
          'version react-x11 lists in its optionalDependencies.',
      );
    }
    return false;
  }

  /**
   * `handle` at the values `variations` gives a variable face's axes —
   * `fontApplyVariations`, tag → value. Kept per handle, as `_withFeatures`
   * keeps a featured one: a paragraph set in a variable web font asked the
   * bridge for a fresh CTFont for every span of every layout, and a font
   * CoreText has never seen is one it shapes with none of its caches warm.
   * The featured font made from it was fresh each time for the same reason,
   * since `_withFeatures` keeps its fonts by the handle it is given. A
   * document in a variable face spent seconds in CoreText setting its text:
   * bun.com's blog, in Archivo and Martian Mono, laid out in 2.3 s, and in
   * 0.2 s with the handles kept. A kept handle lives as long as the one it was
   * made from, which `_fonts`, `_sized` and a face's sizes hold: the map is
   * weak on it, and the bridge's external releases the CTFont when it goes.
   */
  _withVariations(handle, variations) {
    if (
      !handle ||
      !variations ||
      typeof variations !== 'object' ||
      Object.keys(variations).length === 0
    ) {
      return handle;
    }
    let perHandle = this._varied.get(handle);
    if (!perHandle) this._varied.set(handle, (perHandle = new Map()));
    const key = JSON.stringify(variations);
    let varied = perHandle.get(key);
    if (!varied) {
      varied = this._native.fontApplyVariations(handle, variations);
      perHandle.set(key, varied);
    }
    return varied;
  }

  /**
   * The catalogue seam ntk exposes as `fonts.source` — what the fonts app
   * browses. On X that is fontconfig; here it is CoreText's collection.
   * Pattern syntax: the family, with fontconfig's `:modifiers` tolerated
   * and ignored (`Menlo:bold`, `:lang=ru` — the part after the colon is
   * fontconfig vocabulary CoreText does not speak).
   */
  get source() {
    return (this._source ??= {
      matchSortedAsync: async ({ family } = {}) => {
        const pattern = String(family ?? '').trim();
        let name = pattern.split(':')[0].trim();
        if (name && GENERIC_FAMILIES.has(name.toLowerCase())) {
          // Rendering resolves generics to the system face, but its family
          // is a hidden name (`.AppleSystemUIFont`) the catalogue cannot
          // enumerate — a browser wants the visible families instead.
          name =
            {
              serif: 'Times New Roman',
              monospace: 'Menlo',
              'ui-monospace': 'Menlo',
              cursive: 'Snell Roundhand',
            }[name.toLowerCase()] ?? 'Helvetica Neue';
        }
        const rows = this._native.listFonts(
          name ? { family: name } : { limit: 400 },
        );
        return rows
          .filter((row) => row.path)
          .map((row) => ({
            path: row.path,
            postscriptName: row.postScriptName,
            family: row.familyName,
            style: row.styleName,
            charset: '',
          }));
      },
    });
  }

  _font(family, weight, italic, size) {
    const key = `${family}|${weight}|${italic}|${size}`;
    let handle = this._fonts.get(key);
    if (!handle) {
      const names = familyList(family);
      const scaleOpt = this._scale === 1 ? null : { scale: this._scale };
      // The first family in the list that resolves wins, as in CSS and in
      // ntk's FontManager.match: a face the app loaded answers for its
      // family (an app that ships a font means the one it ships,
      // src/fonts.js), and a name in front of it that CoreText resolves —
      // `'Menlo, Icons'` — is taken before it. The walk is only needed when
      // the list names a loaded family; otherwise one matchFont over the
      // whole list is the same answer.
      if (names.some((name) => this._registered.has(name.toLowerCase()))) {
        for (const name of names) {
          const faces = this._registered.get(name.toLowerCase());
          if (faces?.length) {
            handle = this._native.cgFontWithSize(
              nearestFace(faces, weight, italic).cg,
              size,
              ...this._scaleArgs,
            );
            break;
          }
          handle = this._systemFamily(name, size, weight, italic, scaleOpt);
          if (handle) break;
        }
      }
      handle ??= this._native.matchFont({
        families: names,
        size,
        weight,
        italic,
        ...scaleOpt,
      });
      this._fonts.set(key, handle);
    }
    return handle;
  }

  /**
   * `name` as CoreText resolves it on its own, or null when it does not.
   * matchFont never answers null — a list nobody resolves falls back to the
   * system face — so "resolved" is read back the way the bridge decides it
   * for a named family: the face it found has that family or PostScript
   * name. A generic name always resolves.
   */
  _systemFamily(name, size, weight, italic, scaleOpt) {
    const handle = this._native.matchFont({
      families: [name],
      size,
      weight,
      italic,
      ...scaleOpt,
    });
    if (GENERIC_FAMILIES.has(name.toLowerCase())) return handle;
    const m = this._native.fontMetrics(handle);
    const lower = name.toLowerCase();
    return (m.familyName ?? '').toLowerCase() === lower ||
      (m.postScriptName ?? '').toLowerCase() === lower
      ? handle
      : null;
  }

  /**
   * A face by family/weight/style — what `textBoxTrim` reads `capHeight`
   * from and what a terminal builds its glyph runs on. The face defers
   * size, like ntk's: `metrics(size)` answers for a concrete pixel size,
   * and the family re-resolves per size through `_font` (SF's optical
   * sizing is a different face at 13px and at 28px).
   */
  match(family, { weight, style } = {}) {
    const w = numericWeight(weight);
    const italic = isItalic(style);
    const key = `${family}|${w}|${italic}`;
    let face = this._faces.get(key);
    if (!face) {
      face = new CocoaFace(this, key, (size) =>
        this._font(family, w, italic, size),
      );
      face._family = family;
      face._weight = w;
      face._italic = italic;
      this._faces.set(key, face);
    }
    return face;
  }

  /**
   * A face that covers `codepoint` when the one for `family` does not, or
   * `null` when nothing on the system does — ntk's
   * `FontManager.fallbackFor`, in its order: faces the app loaded that
   * `family` names first, in the list's order (an app that ships a font
   * means the one it ships, and `'Inter, Icons'` borrows from a loaded
   * `Icons`), then CoreText's cascade
   * off the matched face (`CTFontCreateForString`), the same substitution
   * `layout()` gets from the typesetter. Cached per family, weight, style
   * and code point; the matched face itself when it already covers the
   * code point, so runs group with the base's.
   */
  fallbackFor(codepoint, family = 'sans-serif', opts = {}) {
    if (typeof codepoint !== 'number') {
      codepoint = String(codepoint).codePointAt(0) ?? -1;
    }
    return this.match(family, opts)._coverFor(codepoint);
  }

  /** `fallbackFor` from a face rather than a family — see `_coverFor`.
   *  A loaded face lends only to a family list that names it, the rule
   *  ntk's FontManager has had since 8.29.2 (ntk#571): one consulted for
   *  every list let a face one document loaded draw the next one's
   *  characters, and the application's own. */
  _fallbackFrom(base, codepoint, family = null) {
    if (base.glyphIdFor(codepoint) !== null) return base;
    let found = null;
    const named = family === null ? [] : familyList(family);
    for (const name of named) {
      const faces = this._registered.get(String(name).toLowerCase());
      if (!faces) continue;
      // the family's face nearest the base's weight and slant, of those
      // with the glyph: a family's faces are often one file a weight, and
      // the first loaded is no answer for a bold
      const having = faces.filter(
        (reg) => this._registeredFace(reg).glyphIdFor(codepoint) !== null,
      );
      if (having.length) {
        found = this._registeredFace(
          nearestFace(having, base._weight ?? 400, base._italic ?? false),
        );
        break;
      }
    }
    if (!found) {
      let text = null;
      try {
        text = String.fromCodePoint(codepoint);
      } catch {
        text = null; // not a scalar value: nothing covers it
      }
      if (text !== null) {
        const probe = base._handle(PROBE_SIZE);
        const handle = this._native.fontFallbackFor(probe, text);
        // the bridge answers the probe handle itself when the face covers
        // the text: no substitution needed
        if (handle === probe) found = base;
        else if (handle) found = this._faceOfHandle(handle, PROBE_SIZE);
        // CoreText's own answer, under another handle to the same face,
        // groups with the base's runs; a loaded face is told apart by its
        // file, whatever PostScript name its file gives (a web font
        // service's split faces all call themselves "Font")
        if (
          found &&
          found !== base &&
          found.postscriptName === base.postscriptName
        ) {
          found = base;
        }
      }
    }
    return found;
  }

  /** The face of a loaded file, over its own CGFont handle. */
  _registeredFace(reg) {
    if (!reg.face) {
      reg.face = new CocoaFace(this, 'registered', (size) =>
        this._native.cgFontWithSize(reg.cg, size, ...this._scaleArgs),
      );
      // the PostScript name and the face's own number: a web font service
      // gives every face it serves one name, and one key for two faces
      // would draw one in the other's place
      reg.face.key = `registered:${reg.face.postscriptName}#${(registeredFaces += 1)}`;
    }
    return reg.face;
  }

  /**
   * The face behind a CTFont handle CoreText chose itself — a fallback, or
   * a substituted run inside `shape()` — one object per PostScript name, so
   * runs from either route group together in `drawGlyphs`. The handle seeds
   * the size it came at; other sizes are copies of it (`fontWithSize`),
   * which is how a face with no family to re-match by answers
   * `metrics(size)` and advances everywhere, as itself.
   */
  _faceOfHandle(handle, size) {
    const ps = this._native.fontMetrics(handle).postScriptName;
    let face = this._faceByPs.get(ps);
    if (!face) {
      face = new CocoaFace(this, `ps:${ps}`, (s) =>
        this._native.fontWithSize(handle, s),
      );
      this._faceByPs.set(ps, face);
    }
    if (!face._sized.has(size)) face._sized.set(size, handle);
    return face;
  }

  /**
   * The CTFont a glyph run draws with (`BackendContext2D.drawGlyphs`): a face
   * of this engine's at the run's size, or an ntk `Font` — `openFont()`'s —
   * resolved to CoreText from the same bytes, so the glyph ids it shaped
   * with hold. Null for anything else, and the run is skipped.
   */
  _runHandle(font, size) {
    if (font instanceof CocoaFace) return font._handle(size);
    if (font && (font.postscriptName || font.path || font.fk)) {
      return this._faceFont(font, size);
    }
    return null;
  }

  /**
   * `loadFont()`'s engine half: register the face with CoreText so the
   * process can match it by family name (with real weight/italic traits —
   * they are read off the file, so four weights of one family resolve the
   * way `fontWeight` expects). `source` is a path or the font bytes, the
   * two shapes `src/fonts.js` hands over.
   *
   * Container rule: CoreText reads sfnt (ttf/otf/ttc). A `.woff` is those
   * same tables zlib-wrapped and is unwrapped here; a `.woff2` is a
   * different compression CoreText cannot take and this engine does not
   * rebuild — the error says what to load instead.
   */
  load(source, opts = {}) {
    let data;
    if (typeof source === 'string') {
      data = readFileSync(source);
    } else if (Buffer.isBuffer(source)) {
      data = source;
    } else if (source instanceof Uint8Array) {
      data = Buffer.from(source.buffer, source.byteOffset, source.byteLength);
    } else {
      throw new Error(
        'react-x11: loadFont — expected a file path or font bytes, got ' +
          typeof source,
      );
    }
    const magic = data.length >= 4 ? data.readUInt32BE(0) : 0;
    if (magic === 0x774f4632 /* wOF2 */) {
      throw new Error(
        'react-x11: loadFont — this is a .woff2 file, and the macOS font ' +
          'loader (CoreText) does not read that container. Load the .ttf, ' +
          '.otf or .woff of the same face instead — @fontsource packages ' +
          'ship a .woff beside every .woff2.',
      );
    }
    if (magic === 0x774f4646 /* wOFF */) data = woffToSfnt(data);
    const info = this._native.fontFromData(data);
    if (!info) {
      throw new Error(
        'react-x11: loadFont — CoreText could not read the font data' +
          (typeof source === 'string' ? ` in ${source}` : '') +
          ' (expected .ttf, .otf, .ttc or .woff).',
      );
    }
    // The process's own handle to the face, kept in a registry family
    // matching consults FIRST — CoreText registration of in-memory data is
    // best-effort at most, and rendering must not depend on it.
    const family = (opts.family ?? info.familyName ?? '').toLowerCase();
    if (family) {
      const faces = this._registered.get(family) ?? [];
      faces.push({
        cg: info.cg,
        data,
        weight: numericWeight(opts.weight ?? info.weight),
        italic: opts.style ? isItalic(opts.style) : Boolean(info.italic),
      });
      this._registered.set(family, faces);
    }
    // matches resolved before this face existed are stale now
    this._fonts.clear();
    this._lenders.clear();
    this._faces.clear();
    this._sized.clear();
    this._layouts.clear();
    if (this._keeps) this._forgetTypesetters();
    this._forgetCovers();
    // `null` on purpose: src/fonts.js keeps the fontkit face it already
    // opened as the handle, which is the one whose metrics apps can read;
    // the registry above is what rendering resolves against.
    return null;
  }

  /**
   * The loaded families a list may borrow characters from: those after the
   * one its face was matched in (`_font`), each with its loaded faces. Empty
   * for a list that names no loaded family past its first that resolves.
   */
  _borrowers(family, weight, italic, size) {
    const key = `${family}|${weight}|${italic}`;
    let known = this._lenders.get(key);
    if (known === undefined) {
      known = [];
      const names = familyList(family);
      const registered = names.map((name) =>
        this._registered.get(name.toLowerCase()),
      );
      const last = registered.findLastIndex((faces) => faces?.length);
      if (last > 0) {
        const scaleOpt = this._scale === 1 ? null : { scale: this._scale };
        let first = 0;
        for (; first < last; first += 1) {
          if (registered[first]?.length) break;
          if (this._systemFamily(names[first], size, weight, italic, scaleOpt))
            break;
        }
        for (let i = first + 1; i <= last; i += 1) {
          if (registered[i]?.length) known.push(registered[i]);
        }
      }
      this._lenders.set(key, known);
    }
    return known;
  }

  /**
   * A span's text cut where a character the matched face lacks is in a
   * loaded family after it (`_borrowers`): pieces of `{ text, cg }`, `cg`
   * null for the matched face's own, or null where no piece is borrowed.
   * A mark, a joiner or a variation selector stays with the character
   * before it, which CoreText shapes it with.
   */
  _borrowedPieces(text, family, weight, italic, size) {
    const lenders = this._borrowers(family, weight, italic, size);
    if (!lenders.length) return null;
    const own = this._font(family, weight, italic, PROBE_SIZE);
    const pieces = [];
    let borrowed = false;
    let current = undefined;
    let from = 0;
    let at = 0;
    for (const char of text) {
      const cp = char.codePointAt(0);
      let cg = current;
      if (current === undefined || !clings(char)) {
        cg = null;
        if (cp > 0x20 && this._native.fontGlyphForCodepoint(own, cp) === null) {
          cg = this._lenderFor(lenders, cp, weight, italic);
        }
      }
      if (cg !== current) {
        if (at > from) pieces.push({ text: text.slice(from, at), cg: current });
        from = at;
        current = cg;
        if (cg !== null) borrowed = true;
      }
      at += char.length;
    }
    if (!borrowed) return null;
    pieces.push({ text: text.slice(from), cg: current });
    return pieces;
  }

  /** The CGFont of the first lending family with a glyph for `cp`, at its
   *  face nearest the weight and slant; null where none has one. */
  _lenderFor(lenders, cp, weight, italic) {
    for (const faces of lenders) {
      const having = faces.filter((reg) => {
        reg.glyphs ??= new Map();
        let has = reg.glyphs.get(cp);
        if (has === undefined) {
          const handle = this._registeredHandle(reg.cg, PROBE_SIZE);
          has = this._native.fontGlyphForCodepoint(handle, cp) !== null;
          reg.glyphs.set(cp, has);
        }
        return has;
      });
      if (having.length) return nearestFace(having, weight, italic).cg;
    }
    return null;
  }

  /**
   * The loaded file a span is set in, as ntk reads it, or null where the span
   * is set in a face the app did not load: the first name of its family list
   * that resolves decides, as in `_font`.
   */
  _loadedFile(span, base) {
    const given = span.font ?? base.font;
    if (given) return given.fk ? given : null;
    const weight = numericWeight(span.weight ?? base.weight);
    const italic = isItalic(span.style ?? base.style);
    const scaleOpt = this._scale === 1 ? null : { scale: this._scale };
    for (const name of familyList(span.family ?? base.family)) {
      const faces = this._registered.get(name.toLowerCase());
      if (faces?.length) {
        const reg = nearestFace(faces, weight, italic);
        if (!reg.file) {
          reg.file = Font.fromData(reg.data, {
            key: `loaded:#${(openedFiles += 1)}`,
          });
          this._fileCg.set(reg.file, reg.cg);
        }
        return reg.file;
      }
      const size = span.size ?? base.size ?? 14;
      if (this._systemFamily(name, size, weight, italic, scaleOpt)) break;
    }
    return null;
  }

  /**
   * A paragraph CoreText would set without its fonts' rules, laid out by ntk
   * (longtext.js), or null where CoreText keeps it.
   */
  _longLayout(spans, base, options) {
    let units = 0;
    for (const span of spans) units += String(span.text ?? '').length;
    if (units <= CORETEXT_SHAPED_UNITS) return null;
    const sources = spans.filter((span) => String(span.text ?? ''));
    const layout = this._long.layout(sources, base, options, (span) =>
      this._loadedFile(span, base),
    );
    if (layout) layout._forSources = CocoaTextLayout.prototype._forSources;
    return layout;
  }

  /** Keep a layout for the next paint of the same paragraph. */
  _keepLayout(signature, layout) {
    this._layouts.set(signature, layout);
    if (this._layouts.size > 64) {
      this._layouts.delete(this._layouts.keys().next().value);
    }
    return layout;
  }

  /** A CTFont for a loaded face's CGFont at a size, made once. */
  _registeredHandle(cg, size) {
    let sized = this._cgSized.get(cg);
    if (!sized) this._cgSized.set(cg, (sized = new Map()));
    let handle = sized.get(size);
    if (!handle) {
      handle = this._native.cgFontWithSize(cg, size, ...this._scaleArgs);
      sized.set(size, handle);
    }
    return handle;
  }

  layout(spans, base, options = {}) {
    // ntk's contract: a bare string or a single span are one-span
    // paragraphs. TextInputNode's value layout passes the string form, and
    // iterating a string as spans was a caret pinned to x = 0.
    if (typeof spans === 'string') spans = [{ text: spans }];
    else if (!Array.isArray(spans)) spans = [spans];
    // Memoized: an immediate-mode caller (the fonts app's specimen canvas,
    // a hover pass) lays the same paragraph out every repaint, and a
    // CTFramesetter per pointer move is what sluggish feels like. The key
    // is everything shaping reads — the paragraph, `shape`, which is also
    // what its kept typesetter is found by — and then everything breaking
    // it into lines reads; ~64 entries covers a screenful.
    const shape = JSON.stringify([
      spans.map((sp) => [
        sp.text,
        sp.family ?? base.family,
        sp.size ?? base.size,
        sp.weight ?? base.weight,
        sp.style ?? base.style,
        sp.color ?? base.color ?? null,
        sp.variations ?? base.variations ?? null,
        (sp.font ?? base.font)?.key ?? null,
        sp.features ?? base.features ?? null,
        sp.letterSpacing ?? base.letterSpacing ?? 0,
      ]),
      options.direction,
    ]);
    const signature =
      shape +
      JSON.stringify([
        options.maxWidth,
        options.align,
        options.lineHeight,
        options.maxLines,
        options.overflow,
        options.overflowWrap === 'normal',
        justifyBits(options.justify),
      ]);
    const hit = this._layouts.get(signature);
    if (hit) {
      // refresh LRU position
      this._layouts.delete(signature);
      this._layouts.set(signature, hit);
      return hit._forSources(spans.filter((span) => String(span.text ?? '')));
    }
    const {
      maxWidth,
      align,
      lineHeight,
      maxLines,
      overflow,
      direction,
      overflowWrap,
    } = options;
    // CoreText shapes nothing this long by the fonts' rules (longtext.js)
    const long = this._longLayout(spans, base, options);
    if (long) return this._keepLayout(signature, long);
    const nativeSpans = [];
    // the caller's spans with text, which the runs hang off (`_hangRuns`)
    const sources = [];
    let text = '';
    let contextInk = false;
    for (const span of spans) {
      const t = String(span.text ?? '');
      if (!t) continue;
      text += t;
      sources.push(span);
      const size = span.size ?? base.size ?? 14;
      const variations = span.variations ?? base.variations;
      // A span may carry the face itself — an ntk Font from openFont(),
      // which is how the fonts app renders exactly the file it opened.
      const face = span.font ?? base.font;
      let handle =
        face instanceof CocoaFace
          ? this._withVariations(face._handle(size), variations)
          : face && (face.postscriptName || face.path || face.fk)
            ? this._faceFont(face, size, variations)
            : null;
      handle ??= this._withVariations(
        this._font(
          span.family ?? base.family,
          numericWeight(span.weight ?? base.weight),
          isItalic(span.style ?? base.style),
          size,
        ),
        variations,
      );
      // Letter spacing is the typesetter's kerning attribute, and it turns
      // the optional ligatures off the way ntk does, so the two engines
      // agree on what a spaced word is made of (#588).
      let spacing = span.letterSpacing ?? base.letterSpacing ?? 0;
      if (spacing && !this._textAdjustments()) spacing = 0;
      handle = this._withFeatures(
        handle,
        spacedFeatures(span.features ?? base.features, spacing),
      );
      const color = span.color ?? base.color;
      if (color == null) contextInk = true;
      const attrs = {
        ...(color == null ? {} : { color: parseColor(color) }),
        ...(spacing ? { letterSpacing: spacing } : {}),
      };
      // The characters the matched face lacks are set in the next family
      // of the list the app loaded that has them, at the face of that
      // family nearest the weight asked for: CoreText's own substitution
      // knows none of the app's faces, and a page that splits a font's
      // glyphs across two families ('Gotham SSm A, Gotham SSm B') set half
      // its letters in the system font. A span with a face of its own is
      // set in that face.
      const pieces =
        face == null
          ? this._borrowedPieces(
              t,
              span.family ?? base.family,
              numericWeight(span.weight ?? base.weight),
              isItalic(span.style ?? base.style),
              size,
            )
          : null;
      if (!pieces) {
        nativeSpans.push({ text: t, font: handle, ...attrs });
        continue;
      }
      for (const piece of pieces) {
        nativeSpans.push({
          text: piece.text,
          font:
            piece.cg === null
              ? handle
              : this._withFeatures(
                  this._withVariations(
                    this._registeredHandle(piece.cg, size),
                    variations,
                  ),
                  spacedFeatures(span.features ?? base.features, spacing),
                ),
          ...attrs,
        });
      }
    }
    // A width offer of zero is a question, not a degenerate layout: yoga
    // asks it to find the node's min-content floor (`minWidth: 'auto'`,
    // nodes/window/floors.js). It used to fall into the `undefined` below and answer
    // max-content — the whole paragraph on one line — so a `<text>` in a
    // flex item held its container open at its longest line and two equal
    // columns came out 823px and 34px wide. `brokenAtEveryOpportunity` is
    // the answer instead.
    const minContent = Number.isFinite(maxWidth) && maxWidth <= 0;
    // Whether this paragraph is one that ends in a `…`. Both halves: ntk
    // elides off the line *count*, so an ellipsis with nothing to cap can
    // never fire (nodes/text.js `_maxLines`), and neither can this.
    const elides = overflow === 'ellipsis' && Number.isFinite(maxLines);
    // An eliding paragraph's floor is the mark, not its longest word, and
    // it is cut here because the native cannot cut without a width to cut
    // to — see `cappedToEllipsis`. The cap and the ellipsis are in the text
    // that comes back, so the request carries neither.
    const probe = minContent && elides && nativeSpans.length > 0;
    const laid = probe
      ? cappedToEllipsis(brokenAtEveryOpportunity(nativeSpans), maxLines)
      : minContent
        ? brokenAtEveryOpportunity(nativeSpans)
        : nativeSpans;
    // The paragraph's kept typesetter, where it has one. A min-content
    // measurement lays out other text — the paragraph broken at every
    // opportunity, and capped for an eliding one — and keeps its own.
    const shapeKey = probe
      ? `${shape}|${maxLines}`
      : minContent
        ? `${shape}|min`
        : shape;
    const typesetter = this._keeps ? this._keptTypesetter(shapeKey) : null;
    const raw = this._native.createLayout({
      ...(typesetter ? { typesetter } : { spans: laid }),
      maxWidth:
        Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : undefined,
      align: flushFor(align, direction),
      lineHeight: typeof lineHeight === 'number' ? lineHeight : undefined,
      maxLines: probe || !Number.isFinite(maxLines) ? undefined : maxLines,
      ellipsis: !probe && overflow === 'ellipsis',
      rtl: direction === 'rtl',
      // lines set to fill the width at their spaces, once they are broken
      ...(minContent ? null : { justify: justifyBits(options.justify) }),
      // ntk's option: 'normal' cuts no word wider than the line, which runs
      // on past its end whole, as CSS's `overflow-wrap: normal`; anything
      // else is ntk's default, 'break-word', a cut between two clusters.
      // CoreText cut every such word, so "target1" in a narrow box broke
      // after "targ" on macOS and overflowed whole on X11 (appkit#153).
      // A bridge before 0.37 ignores the key, and cuts.
      ...(overflowWrap === 'normal' ? { overflowWrap } : null),
      // the geometry as two arrays rather than an object a line and a run:
      // a tenth of the calls across the bridge (`unpackLines`)
      ...(this._keeps ? { keep: typesetter === null, packed: true } : null),
    });
    if (raw.typesetter) {
      let units = 0;
      for (const span of laid) units += span.text.length;
      this._keepTypesetter(shapeKey, raw.typesetter, units);
    }
    // the text the native actually laid out: a min-content measurement's
    // line and run ranges are indices into the broken text, and the two have
    // to agree for `indexAt`/`caretPosition` to mean anything at all
    const layout = new CocoaTextLayout(
      this._native,
      raw,
      minContent ? laid.map((span) => span.text).join('') : text,
    );
    layout._contextInk = contextInk;
    if (!text) {
      const first = spans[0] ?? {};
      const size = first.size ?? base.size ?? 14;
      const face = first.font ?? base.font;
      const metrics = (
        typeof face?.metrics === 'function'
          ? face
          : this.match(first.family ?? base.family, {
              weight: first.weight ?? base.weight,
              style: first.style ?? base.style,
            })
      ).metrics(size);
      const container =
        Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : 0;
      layout._setBlank(
        blankLine(metrics, lineHeight, flushFor(align, direction) * container),
      );
    }
    if (!minContent) {
      const runs = new Map();
      layout._hangRuns(sources, (i, rtl) => {
        const key = `${i}|${rtl ? 1 : 0}`;
        let run = runs.get(key);
        if (!run) {
          const span = sources[i];
          const given = span.font ?? base.font;
          run = {
            font:
              typeof given?.metrics === 'function'
                ? given
                : this.match(span.family ?? base.family, {
                    weight: span.weight ?? base.weight,
                    style: span.style ?? base.style,
                  }),
            size: span.size ?? base.size ?? 14,
            direction: rtl ? 'rtl' : 'ltr',
          };
          runs.set(key, run);
        }
        return run;
      });
      // ntk's `truncated`: whether a line cap dropped anything. An eliding
      // layout does not say — its last line is cut to the mark, and where
      // the cut fell is the native's — so a caller asks the line ends.
      if (!elides) {
        const last = layout.lines[layout.lines.length - 1];
        layout.truncated =
          Number.isFinite(maxLines) &&
          !!last &&
          /\S/.test(text.slice(last.end));
      }
    }
    return this._keepLayout(signature, layout);
  }
}
