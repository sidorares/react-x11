// <textarea>: the multi-line <textinput>, scrolling vertically with a bar of
// its own.

import {
  XK_RETURN,
  XK_KP_ENTER,
  XK_HOME,
  XK_UP,
  XK_DOWN,
  XK_PAGE_UP,
  XK_PAGE_DOWN,
  XK_END,
  primaryModifier,
  primaryModifierHeld,
} from '../keysyms.js';
import {
  SCROLLBAR_WIDTH,
  scrollbarGeometry,
  scrollbarHit,
  paintScrollbarThumb,
  along,
} from './scrollbars.js';
import { callHandler } from '../errors.js';
import { alignmentOf, lineHeightOf } from '../styles.js';
import { installMethods } from './install.js';
import { cutLine, overflowMark } from './fieldoverflow.js';
import { brokenAfterSpaces, keptAtLineEnds } from './fieldspaces.js';
import { rangeBands } from './text.js';
import { CARET_WIDTH, CARET_RESERVE, TextInputNode } from './textinput.js';
import { TextAreaKeys } from './textkeys.js';

/** A hard line break at the end of the value — the breaks ntk's TextLayout
 * and CoreText both end a line at. */
const FINAL_BREAK = /[\n\r\u2028\u2029]$/;

/**
 * The layout of a value that ends in a line break, with the empty line the
 * break opens: the line Return at the end of a textarea puts the caret on.
 *
 * Neither engine sets it. ntk's TextLayout and CoreText both end a paragraph
 * at its last break, which is right for a `<text>` — CSS draws no line after
 * a final newline either — and wrong for an editor, where that line is
 * where the next letter goes. Without it the caret after Return was drawn at
 * the end of the line above, Up from there skipped a line, Down never
 * reached it, and the scroll that follows the caret stopped a line short.
 *
 * The line is the one the engine sets for an empty paragraph with a break
 * after it — `lineBreak()`, a lone `\n` laid out in the value's style and
 * options — moved down under the last line, so its height, baseline and
 * place across the box (`textAlign`, the base direction), and the caret
 * drawn on it, are that engine's: typing the next letter moves the caret
 * along the line and nothing else. A lone break rather than no text, because
 * ntk resolves an empty string's direction from paragraphs it does not have,
 * and puts an RTL one against the left edge. An engine that already sets the
 * line — its last line starts where the text ends — is left alone.
 */
export function withFinalLine(layout, text, lineBreak) {
  const lines = layout.lines;
  const last = lines?.[lines.length - 1];
  if (!FINAL_BREAK.test(text) || !last || last.start >= text.length) {
    return layout;
  }
  const lone = lineBreak();
  const model = lone.lines?.[0];
  if (!model) return layout;
  const dy = last.y + last.height - model.y;
  const line = {
    x: model.x,
    y: model.y + dy,
    width: 0,
    height: model.height,
    baseline: model.baseline + dy,
    ascent: model.ascent,
    descent: model.descent,
    start: text.length,
    end: text.length,
    runs: [],
  };
  const index = lines.length;
  const end = Array.from(text).length;
  const caret = lone.caretPosition(0);
  return Object.create(layout, {
    lines: { value: [...lines, line] },
    height: { value: Math.max(layout.height, line.y + line.height) },
    caretPosition: {
      value: (cp) =>
        cp >= end
          ? { x: caret.x, y: caret.y + dy, height: caret.height, line: index }
          : layout.caretPosition(cp),
    },
    indexAt: {
      value: (x, y) => (y >= line.y ? end : layout.indexAt(x, y)),
    },
    // the engine draws, and measures the coverage of, the text it laid out
    draw: { value: (ctx, x, y) => layout.draw(ctx, x, y) },
    coverage: { value: (options) => layout.coverage?.(options) ?? null },
  });
}

/**
 * <textarea>: multi-line editable text on the same editing core as
 * <textinput>. Word-wraps at the content width (ntk TextLayout), Enter
 * inserts a newline (Ctrl+Enter fires onSubmit), Up/Down move the caret
 * between visual lines keeping a goal column, Home/End are wrap-aware,
 * selection spans lines, and the view scrolls vertically to follow the
 * caret (wheel scrolls too). `rows` (default 3) sets the preferred height.
 * Where the app's shortcuts are ⌘, the keys are the Mac's (textkeys.js):
 * ⌘↑/⌘↓ for the ends of the value, ⌥↑/⌥↓ for a paragraph's.
 */
export class TextAreaNode extends TextInputNode {
  /** A mask is a one-line field's: in place of a line break it would set
   * the text out as one line. */
  _maskChar() {
    return null;
  }

  /**
   * A bar takes the press before the caret does — otherwise grabbing the
   * thumb would drop the caret into whatever text sits behind it and start
   * a selection drag.
   */
  defaultMouseDown(ev) {
    // device coordinates against device bar geometry, as in Scrollable
    const nx = ev.nativeEvent?.x ?? ev.x * this.scale;
    const ny = ev.nativeEvent?.y ?? ev.y * this.scale;
    for (const bar of this._scrollbars()) {
      const hit = scrollbarHit(bar, nx, ny);
      if (!hit) continue;
      const at = along(bar, nx, ny);
      if (hit === 'thumb') {
        this._barGrab = { axis: bar.axis, by: at - bar.thumbStart };
        this._leaveCaret();
        ev.capturePointer();
        return;
      }
      const box = this.contentBox();
      const page = bar.axis === 'x' ? box.width : box.height;
      // towards the track's start, which a bar that runs from the right
      // counts up to
      const back = at < bar.thumbStart !== bar.reversed;
      const from = bar.axis === 'x' ? this._scrollX : this._scrollY;
      this._scrollTo(from + (back ? -page : page), bar);
      return;
    }
    super.defaultMouseDown(ev);
  }

  defaultMouseDrag(ev) {
    const grab = this._barGrab;
    if (grab == null) return super.defaultMouseDrag(ev);
    const bar = this._scrollbar(grab.axis);
    if (!bar || bar.travel <= 0) return;
    const nx = ev.nativeEvent?.x ?? ev.x * this.scale;
    const ny = ev.nativeEvent?.y ?? ev.y * this.scale;
    const moved = along(bar, nx, ny) - grab.by - bar.trackStart;
    const by = bar.reversed ? bar.travel - moved : moved;
    this._scrollTo((by / bar.travel) * bar.range, bar);
  }

  defaultMouseUp(ev) {
    if (this._barGrab != null) {
      this._barGrab = null;
      return;
    }
    super.defaultMouseUp(ev);
  }

  _scrollTo(to, bar) {
    this._leaveCaret();
    const next = Math.min(Math.max(0, to), bar.range);
    if (next === (bar.axis === 'x' ? this._scrollX : this._scrollY)) return;
    if (bar.axis === 'x') this._scrollX = next;
    else this._scrollY = next;
    // an inner scroll moves pixels only inside the field's own clip
    this.root?.invalidate(false, this, 'scroll');
    this._reportScroll();
  }

  /**
   * `onScroll`, a scrolling box's, for the offsets in force, where they are
   * not the ones it last heard: as a wheel, a bar or a call moves them, and
   * once the paint is over for those a paint moved, following the caret or
   * keeping to a text that shrank.
   */
  _reportScroll() {
    const x = this._scrollX;
    const y = this._scrollY;
    const [wasX, wasY] = this._reportedScroll;
    if (x === wasX && y === wasY) return;
    this._reportedScroll = [x, y];
    const notify = this.props.onScroll;
    if (this.destroyed || !notify) return;
    const s = this.scale;
    const { width, height } = this.contentBox();
    const layout = this._valueLayout();
    callHandler(this, 'onScroll', notify, {
      scrollX: x / s,
      scrollY: y / s,
      contentWidth: Math.max(width, this._extentX(layout)) / s,
      contentHeight: Math.max(height, layout?.height ?? 0) / s,
      viewportWidth: width / s,
      viewportHeight: height / s,
    });
  }

  constructor(props, app) {
    super(props, app, 'textarea');
    this._scrollY = 0;
    // the offsets `onScroll` was last told
    this._reportedScroll = [0, 0];
    this._goalX = null;
    // where the caret was when the view last went to it (`_followCaret`)
    this._followed = null;
  }

  /** One line of the value: the font's natural line box, times the
   * `lineHeight` the style gives, as a `<text>` spaces its lines. A field's
   * lines are a page's line boxes wherever a page lays one over text of its
   * own — a code editor's `<textarea>` over the `<pre>` it highlights, whose
   * caret otherwise drifted a fraction of a line further down at each line
   * of a `line-height: 1.4375rem` page. */
  _lineHeight() {
    const fonts = this.app?.fonts;
    const lineHeight = lineHeightOf(this.style.lineHeight);
    if (fonts) {
      return fonts.layout('Mg', this.resolvedTextStyle(), { lineHeight })
        .height;
    }
    return this.resolvedTextStyle().size * 1.4 * (lineHeight ?? 1);
  }

  /** Wider than a single-line field, and `rows` lines tall — a height that
   * comes from a prop rather than from the style, which is what makes
   * `invalidateMeasure` necessary below. */
  measureContent({ width }) {
    const rows = Math.max(1, this.props.rows ?? 3);
    return {
      width: Math.min(220, width),
      height: Math.ceil(this._lineHeight() * rows),
    };
  }

  /** Multi-line: preserve newlines (normalize CRLF). */
  _normalizeInsert(text) {
    return String(text).replace(/\r\n?/g, '\n');
  }

  /** Undo moves the caret, so the Up/Down goal column no longer applies. */
  _applyHistory(value, caret, anchor) {
    this._goalX = null;
    super._applyHistory(value, caret, anchor);
  }

  /** Nor does it once the caret is put somewhere from outside. */
  setSelectionRange(start, end, direction) {
    this._goalX = null;
    super.setSelectionRange(start, end, direction);
  }

  /** Wrapped, styled layout of the value, cached per (text, style, width).
   * Used for all caret geometry — click-to-caret, the keys, the accessors —
   * so caret math always agrees with what is on screen. An empty field's is
   * the layout of the empty string, never the placeholder's: the hint is
   * chrome, and a click on it has to put the caret where typing will put
   * the first character, not at the hint's n-th one (`_shownLayout`). */
  _valueLayout() {
    const text = this._displayValue();
    const layout = this._wrappedLayout(text, this.resolvedTextStyle().color);
    if (!layout || text.length === 0) return layout;
    const fonts = this.app.fonts;
    const s = this.resolvedTextStyle();
    // the wrapped layout is cached by key, so its identity is the key
    if (this._valueLayoutBase !== layout) {
      this._valueLayoutBase = layout;
      this._valueLayoutCache = withFinalLine(layout, text, () =>
        fonts.layout([{ text: '\n', ...s }], s, this._wrappedOptions()),
      );
    }
    return this._valueLayoutCache;
  }

  /** What the field draws: the value, or the placeholder when it is empty. */
  _shownLayout() {
    if (this._displayValue().length > 0) return this._valueLayout();
    return this._wrappedLayout(
      this.props.placeholder ?? '',
      this.props.placeholderColor ?? this.theme.textMuted,
    );
  }

  /** The layout options every text of the field is wrapped with. */
  _wrappedOptions() {
    const direction = this.direction;
    const { align, justify } = alignmentOf(this.style.textAlign);
    // A wrapped field *has* a container, so — unlike `<textinput>` — the
    // alignment is ntk's to apply: every line is placed inside the box it
    // wrapped to, and `start` is resolved against the base direction, which
    // puts an RTL value against the right-hand edge.
    //
    // The container is the content box less the caret's own width, because
    // in RTL every line *starts* flush against that right edge — line 0,
    // column 0 of an empty field included — and a caret is drawn rightwards
    // from the boundary it marks, so with no reserve it lands entirely
    // outside the clip and an RTL textarea shows no caret at all. In LTR the
    // flush edge is the left one, where the caret has the whole box in front
    // of it, and only a line that fills its width exactly could reach the
    // other end — so nothing is taken off a direction that does not need it.
    //
    // A field that does not wrap (`textWrap: 'nowrap'`, CSS's `white-space:
    // nowrap`) has no container to wrap to: a line to each line break, as
    // wide as it is, and the box is placed against the field by `_blockX`.
    const width = this._nowrap()
      ? undefined
      : this.contentBox().width || undefined;
    const maxWidth =
      width === undefined || direction !== 'rtl'
        ? width
        : Math.max(0, width - CARET_RESERVE * this.scale);
    // its lines spaced as a `<text>`'s are (`_lineHeight`)
    const lineHeight = lineHeightOf(this.style.lineHeight);
    return {
      maxWidth,
      align,
      direction,
      lineHeight,
      ...(justify && maxWidth !== undefined ? { justify } : null),
      ...(this.style.overflowWrap === 'normal'
        ? { overflowWrap: 'normal' }
        : null),
    };
  }

  /**
   * One layout of `text` in `color` as the field sets it, its spaces the
   * ones CSS keeps (`fieldspaces.js`): in a field that does not wrap
   * (`white-space: pre`) a line's last spaces take room, which the engines
   * leave out of a line's width, and under `whiteSpaceCollapse:
   * 'break-spaces'` every space does, with a place to break after each.
   */
  _layOutText(text, color) {
    const fonts = this.app.fonts;
    const s = this.resolvedTextStyle();
    const options = this._wrappedOptions();
    const set = (laid) =>
      fonts.layout([{ text: laid, ...s, color }], s, options);
    if (this._nowrap()) return set(keptAtLineEnds(text));
    if (this.style.whiteSpaceCollapse === 'break-spaces') {
      return brokenAfterSpaces(text, set);
    }
    return set(text);
  }

  /** What a layout of the field's text is found by, but for the text. */
  _layoutKey() {
    const s = this.resolvedTextStyle();
    const o = this._wrappedOptions();
    return `${o.maxWidth}|${this._nowrap()}|${this.style.whiteSpaceCollapse}|${o.justify}|${o.overflowWrap}|${s.family}|${s.size}|${s.weight}|${s.style}|${o.direction}|${o.align}|${o.lineHeight}|${s.letterSpacing}|${JSON.stringify(s.features ?? null)}`;
  }

  /** One wrapped layout of `text` in `color`, cached per (text, style,
   * width) — two entries, since a field asks for its value's and, while
   * empty, the placeholder's in the same frame. */
  _wrappedLayout(text, color) {
    const fonts = this.app?.fonts;
    if (!fonts) return null;
    const key = `${color}|${text}|${this._layoutKey()}`;
    const cache = (this._wrappedCache ??= new Map());
    let layout = cache.get(key);
    if (!layout) {
      layout = this._layOutText(text, color);
      // the newest two: the value's and the placeholder's
      if (cache.size >= 2) cache.delete(cache.keys().next().value);
      cache.set(key, layout);
    }
    return layout;
  }

  applyProps(newProps, oldProps) {
    const before = oldProps ?? this.props;
    super.applyProps(newProps, oldProps);
    if (newProps.rows !== before.rows) this.invalidateMeasure('props');
  }

  /** `textWrap: 'nowrap'`: a line to each line break, scrolled across where
   * one is wider than the box, as CSS's `white-space: nowrap` lays out a
   * `<textarea>`. */
  _nowrap() {
    return this.style.textWrap === 'nowrap';
  }

  /** Whether its text may reach past the box and be scrolled across: one
   * that does not wrap, or that keeps a word too long for a line whole. */
  _reachesAcross() {
    return this._nowrap() || this.style.overflowWrap === 'normal';
  }

  /**
   * Where the laid-out text starts across the content box, scrolled. A
   * wrapping field's lines were placed by the engine in the box they wrapped
   * to. A field that does not wrap was laid out at its own width, so its
   * block is placed here: by `textAlign` where it fits, against its start
   * edge where it does not, which is the edge the scroll counts from.
   */
  _blockX(layout, content, overflowing = layout.width > content.width) {
    if (!this._nowrap()) {
      return this._reachesAcross()
        ? content.x + this._scrollShift()
        : content.x;
    }
    const rtl = this.direction === 'rtl';
    const free = content.width - layout.width;
    let offset;
    if (overflowing) offset = rtl ? free : 0;
    else {
      let { align } = alignmentOf(this.style.textAlign);
      if (align === 'start') align = rtl ? 'right' : 'left';
      else if (align === 'end') align = rtl ? 'left' : 'right';
      offset = align === 'right' ? free : align === 'center' ? free / 2 : 0;
    }
    return content.x + offset + this._scrollShift();
  }

  /** How far a field that does not wrap scrolls across: its widest line
   * past the box, less the caret's reserve, as `<textinput>`'s. */
  _maxScrollXArea(layout = this._valueLayout()) {
    if (!layout || !this._reachesAcross()) return 0;
    // lines that wrapped fill the box, and fit in it
    const { width } = this.contentBox();
    if (!this._nowrap() && layout.width <= width) return 0;
    return Math.max(0, layout.width - (width - CARET_RESERVE * this.scale));
  }

  /** How far across the field's text reaches, the caret's reserve with it
   * where it is wider than the box: what the bar along it runs over. */
  _extentX(layout = this._valueLayout()) {
    if (!layout) return 0;
    const { width } = this.contentBox();
    return layout.width > width
      ? width + this._maxScrollXArea(layout)
      : layout.width;
  }

  /**
   * The text a field that does not wrap draws while nobody is editing it:
   * each line wider than what shows of it cut to end in `textOverflow`'s
   * mark, a line at a time, as CSS cuts each line box (`fieldoverflow.js`).
   * What shows of a line runs from its start edge to the far edge of the
   * box, scroll and all, so a field scrolled to the end of its lines cuts
   * nothing. Null where nothing is cut.
   */
  _cutText(shown, layout, content) {
    const mark = overflowMark(this.style.textOverflow);
    if (mark === null || this._focused || !this._nowrap()) return null;
    if (layout.width <= content.width) return null;
    const [a, b] = this._selection();
    // a selection drawn is drawn over the value's own lines
    if (this._showsSelection() && a !== b) return null;
    const fonts = this.app.fonts;
    const s = this.resolvedTextStyle();
    const room = content.width + this._scrollX;
    const { direction, lineHeight } = this._wrappedOptions();
    const key = `${shown}|${mark}|${room}|${direction}|${s.family}|${s.size}|${s.weight}|${s.style}|${s.letterSpacing}|${JSON.stringify(s.features ?? null)}`;
    if (this._cutKey !== key) {
      this._cutKey = key;
      const width = (text) =>
        fonts.layout([{ text, ...s }], s, { direction, lineHeight }).width;
      const lines = shown.split('\n');
      const cut = lines.map((line) => cutLine(line, mark, room, width));
      this._cutTextCache = cut.some((line, i) => line !== lines[i])
        ? cut.join('\n')
        : null;
    }
    return this._cutTextCache;
  }

  /** The wrapped value flows from the top of the content box, scrolled —
   * there is no single line to centre, so none of `_lineMetrics` applies.
   * Everything written against this (`textIndexAt`, `textCaretRect`,
   * `textRangeRects`, click-to-caret) needs no override. */
  _placedValue() {
    const layout = this._valueLayout();
    if (!layout) return null;
    const content = this.contentBox();
    return {
      layout,
      x: this._blockX(layout, content),
      y: content.y - this._scrollY,
    };
  }

  /** How far the wrapped text reaches past the viewport. The measurement a
   * `Scrollable` takes off its children, taken off the layout that is
   * actually painted — which is what makes a self-painting element a member
   * of the scroll protocol rather than a special case in it. */
  _maxScrollY() {
    const layout = this._valueLayout();
    if (!layout) return 0;
    return Math.max(0, layout.height - this.contentBox().height);
  }

  /**
   * The chain protocol's first half (issue #253). Vertical only — the text
   * wraps, so there is never anything to the right — and false when the
   * value fits, which is what lets the wheel chain outward to the pane or
   * the window behind a short field instead of dying on it.
   */
  canScroll(dx, dy) {
    return (
      (Boolean(dy) && this._maxScrollY() > 0) ||
      (Boolean(dx) && this._maxScrollXArea() > 0)
    );
  }

  /** Room to move in the direction of this delta, from where it is now. */
  scrollRoom(dx, dy) {
    if (dy) {
      return dy > 0 ? this._scrollY < this._maxScrollY() : this._scrollY > 0;
    }
    if (!dx || !this._reachesAcross()) return false;
    const forward = this.direction === 'rtl' ? dx < 0 : dx > 0;
    return forward ? this._scrollX < this._maxScrollXArea() : this._scrollX > 0;
  }

  /** `scrollBy(dy)`, or `scrollBy({x, y})` — the shape `Scrollable` takes,
   * so the wheel's default action calls every scroller the same way. `x`
   * scrolls only a field that does not wrap: wrapped text has no horizontal
   * extent. */
  scrollBy(by) {
    // logical, like Scrollable's — the public unit
    const dx = typeof by === 'number' ? 0 : (by?.x ?? 0);
    const dy = typeof by === 'number' ? by : (by?.y ?? 0);
    this._scrollByDevice(dx * this.scale, dy * this.scale);
  }

  /** Device-pixel core, the wheel's entry (see Scrollable). `dx` counts
   * across from the start edge, as `_scrollX` does, so it is turned round
   * for a field that reads right to left. */
  _scrollByDevice(dx, dy) {
    // a caret moved in the same turn is shown first and scrolled from, or
    // the paint would show it over this scroll
    this._followCaret();
    let moved = false;
    if (dy) {
      const next = Math.min(
        Math.max(0, this._scrollY + dy),
        this._maxScrollY(),
      );
      if (next !== this._scrollY) {
        this._scrollY = next;
        moved = true;
      }
    }
    if (dx && this._reachesAcross()) {
      const by = this.direction === 'rtl' ? -dx : dx;
      const next = Math.min(
        Math.max(0, this._scrollX + by),
        this._maxScrollXArea(),
      );
      if (next !== this._scrollX) {
        this._scrollX = next;
        moved = true;
      }
    }
    // an inner scroll moves pixels only inside the field's own clip
    if (moved) this.root?.invalidate(false, this, 'scroll');
    this._reportScroll();
  }

  /** Where the caret stands, by everything that can move it: its index, the
   * text, its place in the layout and the box it is shown in. Null before
   * there is a box. */
  _caretPlace() {
    const layout = this._valueLayout();
    const { width, height } = this.contentBox();
    if (!layout || width <= 0 || height <= 0) return null;
    const pos = layout.caretPosition(this._displayIndex(this._caret));
    const text = this._displayValue();
    // The view follows the caret's line, which may be taller than the caret:
    // a caret is as tall as its glyphs, and a `lineHeight` or a font's line
    // gap is part of the line too.
    const line = layout.lines?.[pos.line] ?? pos;
    return [this._caret, text, pos.x, line.y, line.height, width, height];
  }

  /**
   * Bring the caret into view, where it has moved since the view last went
   * to it, and only while focused — the caret starts at the end of the
   * value, so chasing it unconditionally opened a textarea already scrolled
   * past its first lines. Not at every paint: a scroll is a paint, so a
   * wheel or a `scrollBy` over a focused field was undone by its own frame.
   * Unlike `<textinput>` this does not reset the offset when focus leaves: a
   * textarea scrolls on the wheel and has a scrollbar, so where it is
   * scrolled to is the reader's business until the caret next moves.
   */
  _followCaret() {
    if (!this._focused) return;
    const place = this._caretPlace();
    if (!place || this._followed?.every((v, i) => v === place[i])) return;
    this._followed = place;
    const layout = this._valueLayout();
    const content = this.contentBox();
    const [, , x, y, lineHeight] = place;
    if (y + lineHeight - this._scrollY > content.height) {
      this._scrollY = y + lineHeight - content.height;
    }
    if (y - this._scrollY < 0) this._scrollY = y;
    // Across, where the text may reach past the box, as `<textinput>` does
    if (this._maxScrollXArea(layout) > 0) {
      const at = this._blockX(layout, content) - content.x + x;
      const limit = content.width - CARET_RESERVE * this.scale;
      let shift = this._scrollShift();
      if (at > limit) shift -= at - limit;
      if (at < 0) shift -= at;
      this._scrollX = this.direction === 'rtl' ? shift : -shift;
    }
  }

  /** Leave the view where it is, for a press on the bar: the press is also
   * what focuses the field, and must not send it to the caret. */
  _leaveCaret() {
    this._followed = this._caretPlace();
  }

  /** A key that asks for the caret shows it, moved or not: Up on the first
   * line of a field scrolled away from it. */
  _moveCaret(index, extend) {
    this._followed = null;
    super._moveCaret(index, extend);
  }

  /** The next focus shows the caret again, wherever the view was left. */
  defaultBlur() {
    this._followed = null;
    super.defaultBlur();
  }

  /** Visual lines that fit in the viewport — one Page keypress worth. */
  _pageLines() {
    const height = this.contentBox().height;
    const line = this._lineHeight() || 1;
    return Math.max(1, Math.floor(height / line));
  }

  /** Caret index on an adjacent visual line, keeping the goal column. */
  _verticalMove(layout, delta) {
    const pos = layout.caretPosition(this._caret);
    const li = pos.line + delta;
    if (li < 0) {
      this._goalX = null;
      return 0;
    }
    if (li >= layout.lines.length) {
      this._goalX = null;
      return this._chars().length;
    }
    const x = this._goalX ?? pos.x;
    this._goalX = x;
    const line = layout.lines[li];
    return layout.indexAt(x, line.y + (line.ascent + line.descent) / 2);
  }

  _editKeyDown(ev) {
    const k = ev.keysym;
    const layout = this._valueLayout();

    if (k === XK_RETURN || k === XK_KP_ENTER) {
      // Ctrl+Enter, ⌘↩ on the Cocoa backend — the field's submit when it has
      // an `onSubmit`, and with none a chord it has no answer for, which goes
      // on to a shortcut the way it does from a <textinput> (#935)
      if (primaryModifierHeld(ev, this.app)) {
        if (!this.props.onSubmit) return false;
        this._fireValueEvent('onSubmit', this.value, ev.nativeEvent);
        return true;
      }
      // Alt+Return and Super+Return are chords too, and a field types
      // nothing for a chord — except on the Mac, where ⌃↩ and ⌥↩ are
      // AppKit's own newline bindings and its shortcuts are ⌘ chords anyway
      const mac = primaryModifier(this.app) === 'Super';
      if (!mac && (ev.altKey || ev.metaKey)) return false;
      this._goalX = null;
      this._insert('\n');
      return true;
    }
    if ((k === XK_UP || k === XK_DOWN) && layout && this.value.length > 0) {
      const i = this._verticalMove(layout, k === XK_UP ? -1 : 1);
      this._moveCaret(i, ev.shiftKey);
      if (ev.shiftKey) this._copySelection('PRIMARY');
      return true;
    }
    if (
      (k === XK_PAGE_UP || k === XK_PAGE_DOWN) &&
      layout &&
      this.value.length > 0
    ) {
      const i = this._verticalMove(
        layout,
        this._pageLines() * (k === XK_PAGE_UP ? -1 : 1),
      );
      this._moveCaret(i, ev.shiftKey);
      if (ev.shiftKey) this._copySelection('PRIMARY');
      return true;
    }
    if ((k === XK_HOME || k === XK_END) && layout && this.value.length > 0) {
      this._goalX = null;
      this._moveCaret(
        this._lineEdge(this._caret, k === XK_HOME ? -1 : 1),
        ev.shiftKey,
      );
      return true;
    }
    this._goalX = null;
    return super._editKeyDown(ev);
  }

  /** The bar for what overflows on an axis, the same look as a scroll
   * box's: down the side, or along the bottom of a field that does not
   * wrap. Null where nothing overflows, or `scrollbar` leaves it out. */
  _scrollbar(axis = 'y', layout = this._valueLayout()) {
    const shown = this.props.scrollbar ?? true;
    if (!layout || (shown !== true && shown !== axis)) return null;
    const box = this.contentBox();
    const x = this._reachesAcross() ? this._extentX(layout) : 0;
    const both = shown === true && layout.height > box.height && x > box.width;
    const horizontal = axis === 'x';
    return scrollbarGeometry({
      axis,
      start: horizontal ? box.x : box.y,
      viewport: horizontal ? box.width : box.height,
      content: horizontal ? x : layout.height,
      across: horizontal ? box.y : box.x,
      crossSize: horizontal ? box.height : box.width,
      scroll: horizontal ? this._scrollX : this._scrollY,
      // out of each other's corner
      shorten: both ? (SCROLLBAR_WIDTH + 2) * this.scale : 0,
      direction: horizontal ? this.direction : 'ltr',
      scale: this.scale,
    });
  }

  _scrollbars(layout) {
    return [this._scrollbar('y', layout), this._scrollbar('x', layout)].filter(
      Boolean,
    );
  }

  paintContent(ctx) {
    const layout = this._valueLayout();
    if (!layout) return;
    // the ink: the placeholder while the field is empty, which the marks
    // over the value — caret, selection, scrollbar — never read
    const shown = this._shownLayout();
    const content = this.contentBox();
    if (content.width <= 0 || content.height <= 0) return;
    const isEmpty = this._displayValue().length === 0;

    const pos = layout.caretPosition(this._displayIndex(this._caret));
    this._followCaret();
    // what is left holds wherever the scroll came from: no further than the
    // text reaches, and across only in a field that does not wrap
    this._scrollY = Math.max(
      0,
      Math.min(this._scrollY, layout.height - content.height),
    );
    this._scrollX = this._reachesAcross()
      ? Math.min(Math.max(0, this._scrollX), this._maxScrollXArea(layout))
      : 0;
    const [toldX, toldY] = this._reportedScroll;
    if (this._scrollX !== toldX || this._scrollY !== toldY) {
      // no application code inside a paint
      queueMicrotask(() => this._reportScroll());
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(content.x, content.y, content.width, content.height);
    ctx.clip();
    const originX = this._blockX(layout, content);
    const originY = content.y - this._scrollY;

    // The highlights first, so the selection band — translucent, and the
    // user's — is drawn over them (fieldhighlights.js). Culled to the lines
    // on screen and sent as one request each, as the selection is below.
    const highlighted = isEmpty ? [] : this._highlightBands(layout);
    for (const { range, bands } of highlighted) {
      if (!range.backgroundColor) continue;
      const bottom = this._scrollY + content.height;
      const rects = [];
      for (const band of bands) {
        if (band.y > bottom) break;
        if (band.y + band.height < this._scrollY) continue;
        rects.push(originX + band.x, originY + band.y, band.width, band.height);
      }
      if (!rects.length) continue;
      ctx.fillStyle = range.backgroundColor;
      ctx.fillRects(rects);
    }

    const [a, b] = this._selection();
    if (this._showsSelection() && a !== b && !isEmpty) {
      // A **translucent** accent rather than an opaque light blue. The ink
      // on top is `style.color`, which this fill does not control, so an
      // opaque highlight has to be picked to contrast with it — and no one
      // colour does that on both a light and a dark palette. `#b3d4fc`
      // under the dark palette's near-white ink is 1.3:1, which is nothing.
      // Tinting the surface instead leaves the ink's own contrast intact.
      ctx.fillStyle = this.props.selectionColor ?? this.theme.selection;
      // The bands `textRangeRects` reports — one per line and one per
      // direction run inside a line, which is what a selection crossing into
      // an Arabic word actually covers. Two caret positions and a rectangle
      // between them, which is what this was, paints over text nobody
      // selected on a line that has runs going both ways.
      //
      // Only the lines on screen are *sent*, and all of them in one request.
      // Ctrl+A in a 5000-line value selects 5000 lines and shows twenty: the
      // clip throws the rest away *after* they have been sent, which is the
      // one cost a clip cannot save.
      const bottom = this._scrollY + content.height;
      const rects = [];
      for (const band of rangeBands(
        layout,
        this._displayValue(),
        this._displayIndex(a),
        this._displayIndex(b),
      )) {
        if (band.y > bottom) break;
        if (band.y + band.height < this._scrollY) continue;
        rects.push(originX + band.x, originY + band.y, band.width, band.height);
      }
      // one `Render.FillRectangles` for the whole highlight, where a fill per
      // line is a full-surface-masked composite per line (ntk >= 7.6)
      if (rects.length) ctx.fillRects(rects);
    }

    const cut = this._cutText(
      isEmpty ? (this.props.placeholder ?? '') : this._displayValue(),
      shown,
      content,
    );
    // the ink, its text, and where it goes
    let ink = shown;
    let inkText = this._displayValue();
    let inkX = isEmpty ? this._blockX(shown, content) : originX;
    if (cut !== null) {
      ink = this._wrappedLayout(
        cut,
        isEmpty
          ? (this.props.placeholderColor ?? this.theme.textMuted)
          : this.resolvedTextStyle().color,
      );
      inkText = cut;
      // placed against the start edge the lines it was cut from were
      inkX = this._blockX(ink, content, true);
    }
    if (highlighted.length === 0) ink.draw(ctx, inkX, originY);
    else {
      const key = `${inkText}|${this._layoutKey()}`;
      this._drawHighlightedInk(ctx, ink, inkX, originY, {
        highlighted,
        geometry: layout,
        gx: originX,
        gy: originY,
        clip: content,
        inkIn: (color) =>
          this._recoloredInk(`${color}|${key}`, () =>
            this._layOutText(inkText, color),
          ),
      });
    }
    this._paintPreedit(ctx, originX, originY, this.resolvedTextStyle());

    if (this._focused && this._caretOn && a === b) {
      ctx.fillStyle = this.props.caretColor ?? this.resolvedTextStyle().color;
      ctx.fillRect(
        originX + pos.x,
        originY + pos.y,
        CARET_WIDTH * this.scale,
        pos.height,
      );
    }
    // inside the clip, so the thumb is bounded by the content box
    for (const bar of this._scrollbars(layout)) {
      paintScrollbarThumb(ctx, bar, this.props.scrollbarColor);
    }
    ctx.restore();
  }
}

installMethods(TextAreaNode, TextAreaKeys);
