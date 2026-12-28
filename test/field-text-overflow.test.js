// `textOverflow` on `<textinput>` and `<textarea>`: a line wider than the box
// cut to end in a mark while the field is not being edited — CSS's
// `text-overflow` on a field — and a `<textarea>` that does not wrap.
//
// Against node-x11's in-process server with a real face, since what is under
// test is what is drawn: on the mock connection every layout is null.
import { test, afterEach } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import React from 'react';

import { act, cleanup, renderX11 } from '../src/testing/index.js';
import { overflowMark } from '../src/nodes/fieldoverflow.js';

const h = React.createElement;
const require = createRequire(import.meta.url);
const katex = join(
  dirname(require.resolve('katex/package.json')),
  'dist',
  'fonts',
);
const FONTS = { 'Test Main': join(katex, 'KaTeX_Main-Regular.ttf') };

const W = 320;
const H = 260;
const LONG = 'abcdefghijklmnopqrstuvwxyz'.repeat(3);

afterEach(cleanup);

const scene = (...children) =>
  h(
    'window',
    {
      title: 'text-overflow',
      width: W,
      height: H,
      theme: { fontFamily: 'Test Main', fontSize: 16, text: '#000000' },
      style: { backgroundColor: '#ffffff', padding: 10, gap: 10 },
    },
    ...children,
  );

const mount = (element) =>
  renderX11(element, { fonts: FONTS, wrap: false, width: W, height: H });

/** The RGBA bytes inside a node's box. */
function pixelsOf(ctx, node) {
  const { x, y, width, height } = node.abs;
  return new Promise((resolve, reject) =>
    ctx.getImageData(
      Math.round(x),
      Math.round(y),
      Math.round(width),
      Math.round(height),
      (err, image) => (err ? reject(err) : resolve(Buffer.from(image.data))),
    ),
  );
}

/** What a line cut to `room` beside `mark` comes to, found the slow way: a
 * letter more at a time, while the letters and the mark still fit. */
function cutSlowly(fonts, node, line, mark, room) {
  const style = node.resolvedTextStyle();
  const width = (text) => fonts.layout(text, style).width;
  if (width(line) <= room) return line;
  let kept = 0;
  while (kept < line.length && width(line.slice(0, kept + 1) + mark) <= room) {
    kept++;
  }
  return line.slice(0, kept) + mark;
}

test('the marks a textOverflow names', () => {
  assert.equal(overflowMark('ellipsis'), '…');
  assert.equal(overflowMark('"[...]"'), '[...]');
  assert.equal(overflowMark("'>'"), '>');
  assert.equal(overflowMark('"a\\"b"'), 'a"b');
  assert.equal(overflowMark('clip'), null);
  assert.equal(overflowMark(undefined), null);
  assert.equal(overflowMark('"'), null);
});

for (const [name, textOverflow, mark] of [
  ['an ellipsis', 'ellipsis', '…'],
  ['a string', '"[...]"', '[...]'],
]) {
  test(`an unfocused <textinput> ends in ${name} where it does not fit`, async () => {
    const cut = React.createRef();
    const ruler = React.createRef();
    const result = await mount(
      scene(
        h('textinput', {
          ref: cut,
          defaultValue: LONG,
          style: { width: 200, textOverflow },
        }),
        h('textinput', { ref: ruler, style: { width: 200 } }),
      ),
    );
    const node = cut.current;
    const expected = cutSlowly(
      result.app.fonts,
      node,
      LONG,
      mark,
      node.contentBox().width,
    );
    assert.ok(expected.endsWith(mark) && expected.length < LONG.length);
    ruler.current.value = expected;
    await act();
    assert.equal(node.value, LONG, 'the value is whole');
    assert.deepEqual(
      await pixelsOf(result.ctx, node),
      await pixelsOf(result.ctx, ruler.current),
    );
  });
}

test('a <textinput> that fits is drawn as it is', async () => {
  const cut = React.createRef();
  const plain = React.createRef();
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: cut,
        defaultValue: 'short',
        style: { width: 200, textOverflow: 'ellipsis' },
      }),
      h('textinput', {
        ref: plain,
        defaultValue: 'short',
        style: { width: 200 },
      }),
    ),
  );
  assert.deepEqual(
    await pixelsOf(ctx, cut.current),
    await pixelsOf(ctx, plain.current),
  );
});

test('a focused <textinput> draws its whole value, as a clipped one does', async () => {
  const shot = async (style) => {
    const input = React.createRef();
    const { ctx } = await mount(
      scene(
        h('textinput', {
          ref: input,
          defaultValue: LONG,
          caretColor: '#ffffff',
          style: { width: 200, ...style },
        }),
      ),
    );
    input.current.focus();
    await act();
    const pixels = await pixelsOf(ctx, input.current);
    cleanup();
    return pixels;
  };
  const marked = await shot({ textOverflow: 'ellipsis' });
  const clipped = await shot({});
  assert.deepEqual(marked, clipped);
});

const LINES = ['short', LONG, 'x' + LONG].join('\n');

test('a <textarea> with textWrap nowrap cuts each line of its own', async () => {
  const cut = React.createRef();
  const ruler = React.createRef();
  const style = { width: 200, textWrap: 'nowrap' };
  const result = await mount(
    scene(
      h('textarea', {
        ref: cut,
        defaultValue: LINES,
        rows: 3,
        // its lines reach past the box, which the ruler's do not
        scrollbar: false,
        style: { ...style, textOverflow: '"[...]"' },
      }),
      h('textarea', { ref: ruler, rows: 3, style }),
    ),
  );
  const node = cut.current;
  const room = node.contentBox().width;
  const expected = LINES.split('\n')
    .map((line) => cutSlowly(result.app.fonts, node, line, '[...]', room))
    .join('\n');
  assert.equal(expected.split('[...]').length, 3, 'two lines are cut');
  ruler.current.value = expected;
  await act();
  assert.deepEqual(
    await pixelsOf(result.ctx, node),
    await pixelsOf(result.ctx, ruler.current),
  );
});

test('a <textarea> that does not wrap lays out a line to each break', async () => {
  const area = React.createRef();
  await mount(
    scene(
      h('textarea', {
        ref: area,
        defaultValue: LINES,
        rows: 3,
        style: { width: 200, textWrap: 'nowrap' },
      }),
    ),
  );
  const layout = area.current._valueLayout();
  assert.equal(layout.lines.length, 3);
  assert.ok(layout.width > area.current.contentBox().width);
  assert.ok(area.current.canScroll(1, 0), 'it scrolls across');
});

test('a <textarea> scrolled to the end of its lines cuts nothing', async () => {
  const shot = async (style) => {
    const area = React.createRef();
    const { ctx } = await mount(
      scene(
        h('textarea', {
          ref: area,
          defaultValue: LONG,
          rows: 2,
          style: { width: 200, textWrap: 'nowrap', ...style },
        }),
      ),
    );
    area.current.scrollBy({ x: 10000, y: 0 });
    await act();
    assert.ok(area.current._scrollX > 0, 'it scrolled across');
    const pixels = await pixelsOf(ctx, area.current);
    cleanup();
    return pixels;
  };
  const marked = await shot({ textOverflow: 'ellipsis' });
  const clipped = await shot({});
  assert.deepEqual(marked, clipped);
});

test('a <textarea> that wraps has nothing to cut', async () => {
  const cut = React.createRef();
  const plain = React.createRef();
  const { ctx } = await mount(
    scene(
      h('textarea', {
        ref: cut,
        defaultValue: LONG,
        rows: 3,
        style: { width: 200, textOverflow: 'ellipsis' },
      }),
      h('textarea', {
        ref: plain,
        defaultValue: LONG,
        rows: 3,
        style: { width: 200 },
      }),
    ),
  );
  assert.deepEqual(
    await pixelsOf(ctx, cut.current),
    await pixelsOf(ctx, plain.current),
  );
});
