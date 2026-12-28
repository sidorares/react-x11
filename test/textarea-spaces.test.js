// The spaces a `<textarea>` keeps, its justified lines, and what it scrolls
// across: CSS's `white-space: break-spaces` and `pre`, `text-align: justify`,
// a bar along the bottom and `onScroll`.
//
// Against node-x11's in-process server with a real face, since the mock
// connection lays no text out.
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import React from 'react';

import { act, cleanup, renderX11 } from '../src/testing/index.js';

const h = React.createElement;
const require = createRequire(import.meta.url);
const FONTS = {
  // a monospaced face: every line is a count of characters
  Mono: join(
    dirname(require.resolve('katex/package.json')),
    'dist/fonts/KaTeX_Typewriter-Regular.ttf',
  ),
};

afterEach(cleanup);

/** A text area `chars` characters wide, holding `text`. */
async function area(text, chars, style, props) {
  const ref = React.createRef();
  const scene = (width) =>
    h(
      'window',
      {
        width: 400,
        height: 200,
        theme: { fontFamily: 'Mono', fontSize: 20 },
      },
      h('textarea', {
        ref,
        defaultValue: text,
        ...props,
        style: { width, height: 100, ...style },
      }),
    );
  const options = { fonts: FONTS, wrap: false, width: 400, height: 200 };
  const result = await renderX11(scene(300), options);
  const ch = result.app.fonts.layout('x', {
    ...ref.current.resolvedTextStyle(),
  }).width;
  await result.rerender(scene(Math.ceil(ch * chars) + 1));
  await act();
  return { node: ref.current, ch };
}

const linesOf = (node) =>
  node._valueLayout().lines.map((l) => node.value.slice(l.start, l.end));

const near = (a, b, message) =>
  assert.ok(Math.abs(a - b) < 0.6, `${message}: ${a} against ${b}`);

const press = (node, x, y) =>
  node.defaultMouseDown({ x, y, detail: 1, capturePointer() {} });

describe('whiteSpaceCollapse: break-spaces', () => {
  const style = { whiteSpaceCollapse: 'break-spaces' };

  test('a space takes room, and a line breaks after it', async () => {
    const { node } = await area(' xx  xx', 4, style);
    assert.deepEqual(linesOf(node), [' xx ', ' xx']);
    cleanup();
    const { node: plain } = await area(' xx  xx', 4);
    assert.deepEqual(
      linesOf(plain).map((l) => l.trim()),
      ['xx', 'xx'],
    );
    assert.ok(linesOf(plain)[1].startsWith('x'), 'the spaces hang');
  });

  test('and between two of them', async () => {
    const { node } = await area('xx     x', 4, style);
    assert.deepEqual(linesOf(node), ['xx  ', '   x']);
  });

  test('its carets, hit tests and selection count the value', async () => {
    const { node, ch } = await area('a  😀 b c', 20, style);
    const layout = node._valueLayout();
    const n = Array.from(node.value).length;
    for (let i = 0; i <= n; i++) {
      const { x, y, height } = layout.caretPosition(i);
      assert.equal(layout.indexAt(x + 0.1, y + height / 2), i, `index ${i}`);
    }
    near(layout.caretPosition(3).x, ch * 3, 'after two spaces');
    const [band] = node.textRangeRects(1, 3);
    near(band.width, ch * 2, 'two spaces selected');
  });

  test('typing past a full line goes to the next', async () => {
    const { node } = await area('xxx xx', 4, style);
    const at = node._valueLayout().caretPosition(4);
    assert.deepEqual([at.line, Math.round(at.x)], [1, 0]);
  });
});

describe('overflowWrap: normal', () => {
  test('keeps a long word whole, and scrolls across to it', async () => {
    const { node, ch } = await area('xx xxxxxxxx x', 4, {
      overflowWrap: 'normal',
    });
    assert.deepEqual(
      linesOf(node).map((l) => l.trim()),
      ['xx', 'xxxxxxxx', 'x'],
    );
    assert.ok(node._scrollbar('x'), 'a bar to it');
    await act(() => node.scrollBy({ x: 1000, y: 0 }));
    const box = node.contentBox();
    const [word] = node.textRangeRects(3, 11);
    near(word.width, ch * 8, 'whole');
    assert.ok(word.x + word.width <= box.x + box.width + 0.6, 'its end');
    cleanup();
    const { node: cut } = await area('xx xxxxxxxx x', 4);
    assert.equal(linesOf(cut).length, 4);
    assert.ok(!cut.canScroll(1, 0));
  });

  test('a space that break-spaces keeps ends the line it is past', async () => {
    const style = { whiteSpaceCollapse: 'break-spaces' };
    const { node } = await area('xx xx', 2, {
      ...style,
      overflowWrap: 'normal',
    });
    assert.deepEqual(linesOf(node), ['xx ', 'xx']);
  });

  test('and lines that fit scroll nowhere', async () => {
    const { node } = await area('xx xx', 5, { overflowWrap: 'normal' });
    assert.ok(!node.canScroll(1, 0) && !node._scrollbar('x'));
  });
});

test('a line that does not wrap is as wide as the spaces it ends on', async () => {
  const { node, ch } = await area('xxx \nx', 3, { textWrap: 'nowrap' });
  near(node._valueLayout().width, ch * 4, 'the space counted');
  assert.ok(node.canScroll(1, 0));
  cleanup();
  // from the right, the space is past the box's left side
  const { node: rtl } = await area('xxx ', 3, {
    textWrap: 'nowrap',
    direction: 'rtl',
  });
  const box = rtl.contentBox();
  const [text] = rtl.textRangeRects(0, 3);
  near(text.x + text.width, box.x + box.width, 'flush right');
});

test('textAlign justify fills each line but the last', async () => {
  const style = { textAlign: 'justify' };
  const { node } = await area('x x x xx x', 6, style);
  const layout = node._valueLayout();
  const { width } = node.contentBox();
  assert.equal(layout.lines.length, 2);
  // the last letter of the first line ends at the box's side
  const [first] = node.textRangeRects(4, 5);
  near(first.x + first.width - node.contentBox().x, width, 'filled');
  near(layout.lines[1].x, 0, 'the last at the start');
  assert.ok(layout.lines[1].width < width - 5, 'and as wide as it is');
});

describe('a text area that does not wrap', () => {
  const style = { textWrap: 'nowrap' };
  const LONG = 'x'.repeat(30);

  test('has a bar along it, which a press and a drag scroll', async () => {
    const { node } = await area(LONG, 10, style);
    const bar = node._scrollbar('x');
    assert.ok(bar && !node._scrollbar('y'));
    const y = bar.crossStart + 2;
    press(node, bar.thumbStart + 5, y);
    node.defaultMouseDrag({ x: bar.thumbStart + 25, y });
    node.defaultMouseUp({});
    near(node._scrollX, (20 / bar.travel) * bar.range, 'dragged');
    const before = node._scrollX;
    const end = bar.trackStart + bar.trackLength - 2;
    press(node, end, y);
    assert.ok(node._scrollX > before, 'paged on');
  });

  test('from the right, the bar starts there', async () => {
    const { node } = await area(LONG, 10, { ...style, direction: 'rtl' });
    const bar = node._scrollbar('x');
    near(
      bar.thumbStart + bar.thumbLength,
      bar.trackStart + bar.trackLength,
      'at the start',
    );
    const y = bar.crossStart + 2;
    press(node, bar.trackStart + 2, y);
    assert.ok(node._scrollX > 0, 'paged to the left');
  });

  test('scrollbar names the one bar to draw', async () => {
    const text = Array.from({ length: 20 }, () => LONG).join('\n');
    const { node } = await area(text, 10, style);
    const axes = () => node._scrollbars().map((bar) => bar.axis);
    assert.deepEqual(axes(), ['y', 'x']);
    const both = node._scrollbar('x').trackLength;
    cleanup();
    const { node: one } = await area(text, 10, style, { scrollbar: 'x' });
    assert.deepEqual(
      one._scrollbars().map((bar) => bar.axis),
      ['x'],
    );
    assert.ok(one._scrollbar('x').trackLength > both, 'to the corner');
  });

  test('one that wraps, or with its bars hidden, has none', async () => {
    const { node } = await area(LONG, 10);
    assert.equal(node._scrollbar('x'), null);
    cleanup();
    const { node: hidden } = await area(LONG, 10, style, { scrollbar: false });
    assert.deepEqual(hidden._scrollbars(), []);
  });
});

test('onScroll tells each scroll once, a caret followed among them', async () => {
  const told = [];
  const text = Array.from({ length: 20 }, () => 'x'.repeat(30)).join('\n');
  const { node } = await area(
    text,
    10,
    { textWrap: 'nowrap' },
    { onScroll: (ev) => told.push(ev) },
  );
  assert.deepEqual(told, [], 'nothing at rest');
  await act(() => node.scrollBy({ x: 12, y: 30 }));
  assert.equal(told.length, 1);
  assert.deepEqual([told[0].scrollX, told[0].scrollY], [12, 30]);
  assert.equal(told[0].viewportHeight, node.contentBox().height);
  assert.ok(told[0].contentHeight > told[0].viewportHeight);
  assert.ok(told[0].contentWidth > told[0].viewportWidth);
  await act(() => node.scrollBy({ x: 0, y: 0 }));
  assert.equal(told.length, 1, 'no move, no event');
  await act(() => node.focus());
  await act(() => node.setSelectionRange(text.length, text.length));
  await act();
  const last = told.at(-1);
  assert.ok(last.scrollY > 100 && last.scrollX > 12, 'to the caret');
});
