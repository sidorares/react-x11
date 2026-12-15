// `highlights` on <textinput> and <textarea>: ranges of the value drawn with
// a background and a text colour of their own, under the selection
// (src/nodes/fieldhighlights.js).
//
// Against node-x11's in-process server with a real face, because a
// highlight is something drawn: the mock connection has no fonts, every
// layout is null, and a field that drew nothing would pass there.
import { test, afterEach } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import React from 'react';

import { act, cleanup, renderX11, userEvent } from '../src/testing/index.js';
import { inkRegions } from '../src/nodes/fieldhighlights.js';

const h = React.createElement;
const require = createRequire(import.meta.url);
const katex = join(
  dirname(require.resolve('katex/package.json')),
  'dist',
  'fonts',
);
const FONTS = { 'Test Main': join(katex, 'KaTeX_Main-Regular.ttf') };

const W = 360;
const H = 240;
const RED = '#ff0000';
const BLUE = '#0000ff';

afterEach(cleanup);

const scene = (...children) =>
  h(
    'window',
    {
      title: 'highlighted field',
      width: W,
      height: H,
      theme: { fontFamily: 'Test Main', fontSize: 16, text: '#000000' },
      style: { backgroundColor: '#ffffff', padding: 40, gap: 10 },
    },
    ...children,
  );

const FIELD = {
  backgroundColor: '#ffffff',
  borderWidth: 0,
  color: '#000000',
};

const mount = (element, options) =>
  renderX11(element, {
    fonts: FONTS,
    wrap: false,
    width: W,
    height: H,
    ...options,
  });

/** The window's RGBA bytes, `{ data, width }`. */
function windowPixels(ctx, width = W, height = H) {
  return new Promise((resolve, reject) =>
    ctx.getImageData(0, 0, width, height, (err, image) =>
      err ? reject(err) : resolve({ data: Buffer.from(image.data), width }),
    ),
  );
}

/** How many pixels inside `rect` pass `test(r, g, b)`. */
function count({ data, width }, rect, test) {
  let n = 0;
  const x0 = Math.max(0, Math.round(rect.x));
  const y0 = Math.max(0, Math.round(rect.y));
  const x1 = Math.min(width, Math.round(rect.x + rect.width));
  const y1 = Math.round(rect.y + rect.height);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4;
      if (test(data[i], data[i + 1], data[i + 2])) n++;
    }
  }
  return n;
}

const isRed = (r, g, b) => r > 200 && g < 60 && b < 60;
// ink drawn in blue, at any coverage over white or over red
const isBlueInk = (r, g, b) => b > 150 && b > r + 60 && b > g + 60;
// the field's own black ink, at any coverage over white or over red: it
// darkens what is under it and adds no blue, where blue ink always does
const isGreyInk = (r, g, b) => r < 200 && b <= g + 20;

/** A rect shrunk by `d` on its left and right, away from antialiased
 * band edges. */
const inset = (rect, d) => ({
  ...rect,
  x: rect.x + d,
  width: rect.width - 2 * d,
});

/** The columns of `node`'s content box outside `[band.x, band.x+width)`. */
function outside(node, band) {
  const box = node.contentBox();
  return [
    { x: box.x, y: box.y, width: band.x - box.x - 1, height: box.height },
    {
      x: band.x + band.width + 1,
      y: box.y,
      width: box.x + box.width - band.x - band.width - 1,
      height: box.height,
    },
  ];
}

test('a single-line field fills a highlight’s band and recolours its glyphs', async () => {
  const input = React.createRef();
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: input,
        defaultValue: 'aaaa bbbb cccc',
        highlights: [
          { start: 5, end: 9, backgroundColor: '#ffd0d0' },
          { start: 5, end: 9, color: BLUE },
        ],
        style: { width: 260, ...FIELD },
      }),
    ),
  );
  const node = input.current;
  const [band] = node.textRangeRects(5, 9);
  assert.ok(band.width > 20, `the band is ${band.width} wide`);
  const px = await windowPixels(ctx);
  const field = node.contentBox();
  const strip = inset({ ...band, y: field.y, height: field.height }, 1);
  assert.ok(
    count(
      px,
      strip,
      (r, g, b) => r > 240 && g > 190 && g < 220 && b > 190 && b < 220,
    ) > 0,
    'the background fills the band',
  );
  assert.ok(count(px, strip, isBlueInk) > 20, 'the glyphs in it are blue');
  assert.equal(
    count(px, strip, isGreyInk),
    0,
    'no glyph of the field’s own ink shows inside the range, not even a fringe',
  );
  for (const rect of outside(node, band)) {
    assert.equal(count(px, rect, isBlueInk), 0, 'nothing blue outside it');
    assert.equal(
      count(px, rect, (r, g, b) => r > 240 && g > 190 && g < 220),
      0,
      'nothing pink outside it',
    );
  }
  assert.ok(
    count(px, outside(node, band)[0], isGreyInk) > 20,
    'the text before it keeps its own colour',
  );
});

test('a recoloured glyph keeps no fringe of the field’s ink', async () => {
  const input = React.createRef();
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: input,
        defaultValue: 'aaaa bbbb cccc',
        highlights: [{ start: 5, end: 9, color: BLUE }],
        style: { width: 260, ...FIELD },
      }),
    ),
  );
  const node = input.current;
  const [band] = node.textRangeRects(5, 9);
  const px = await windowPixels(ctx);
  const field = node.contentBox();
  const strip = inset({ ...band, y: field.y, height: field.height }, 1);
  assert.ok(count(px, strip, isBlueInk) > 20, 'the glyphs are blue');
  // blue over white at any coverage keeps its blue channel full; the black
  // glyph under a blue one drawn over it would darken the edges
  assert.equal(
    count(px, strip, (r, g, b) => r < 250 && b < 250),
    0,
    'every inked pixel in the range is blue over white alone',
  );
});

test('the selection is drawn over a highlight', async () => {
  const input = React.createRef();
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: input,
        defaultValue: 'aaaa bbbb cccc',
        highlights: [{ start: 0, end: 14, backgroundColor: RED }],
        selectionColor: '#0000ff',
        style: { width: 260, ...FIELD },
      }),
    ),
  );
  const node = input.current;
  await userEvent.click(node);
  node.setSelectionRange(5, 9);
  await act();
  const [band] = node.textRangeRects(5, 9);
  const px = await windowPixels(ctx);
  const strip = inset(
    { ...band, y: node.contentBox().y, height: node.contentBox().height / 2 },
    2,
  );
  assert.equal(count(px, strip, isRed), 0, 'the selection hides the highlight');
});

test('an empty or reversed range draws nothing', async () => {
  const input = React.createRef();
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: input,
        defaultValue: 'aaaa bbbb cccc',
        highlights: [
          { start: 4, end: 4, backgroundColor: RED },
          { start: 9, end: 5, backgroundColor: RED },
          { start: 20, end: 30, backgroundColor: RED },
        ],
        style: { width: 260, ...FIELD },
      }),
    ),
  );
  assert.deepEqual(input.current._highlightRanges(), []);
  const px = await windowPixels(ctx);
  assert.equal(count(px, { x: 0, y: 0, width: W, height: H }, isRed), 0);
});

test('a scrolled single-line field moves its highlights and draws none outside its box', async () => {
  const input = React.createRef();
  const value = 'start '.repeat(4) + 'the end';
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: input,
        defaultValue: value,
        highlights: [
          { start: 0, end: 12, backgroundColor: RED },
          {
            start: value.length - 3,
            end: value.length,
            backgroundColor: RED,
            color: BLUE,
          },
        ],
        style: { width: 120, ...FIELD },
      }),
    ),
  );
  const node = input.current;
  await userEvent.click(node);
  node.setSelectionRange(value.length, value.length);
  await act();
  assert.ok(node._scrollX > 0, 'the field scrolled to the caret');
  const px = await windowPixels(ctx);
  const box = node.abs;
  // the first range is scrolled off the field's start: none of it is drawn
  // in the window's padding to the left of the field
  assert.equal(
    count(px, { x: 0, y: 0, width: Math.floor(box.x), height: H }, isRed),
    0,
    'nothing drawn left of the field',
  );
  assert.equal(
    count(
      px,
      { x: Math.ceil(box.x + box.width), y: 0, width: W, height: H },
      isRed,
    ),
    0,
    'nothing drawn right of the field',
  );
  // the last one is where the scroll put its characters
  const chars = Array.from(value).length;
  const [band] = node.textRangeRects(chars - 3, chars);
  assert.ok(band.x >= box.x && band.x + band.width <= box.x + box.width);
  const strip = inset(
    { ...band, y: node.contentBox().y, height: node.contentBox().height },
    1,
  );
  assert.ok(count(px, strip, isRed) > 0, 'the visible range is filled');
  assert.ok(count(px, strip, isBlueInk) > 0, 'and its glyphs are blue');
});

test('a wrapped textarea highlights every line a range crosses', async () => {
  const area = React.createRef();
  const value = 'alpha beta gamma delta epsilon zeta eta theta iota kappa';
  const start = value.indexOf('gamma');
  const end = value.indexOf('iota');
  const { ctx } = await mount(
    scene(
      h('textarea', {
        ref: area,
        defaultValue: value,
        highlights: [{ start, end, backgroundColor: RED, color: BLUE }],
        style: { width: 160, height: 120, ...FIELD },
      }),
    ),
  );
  const node = area.current;
  const rects = node.textRangeRects(start, end);
  const lines = new Set(rects.map((r) => r.y));
  assert.ok(lines.size >= 2, `the range crosses ${lines.size} lines`);
  const px = await windowPixels(ctx);
  for (const rect of rects) {
    const inner = inset({ ...rect, y: rect.y + 1, height: rect.height - 2 }, 1);
    assert.ok(count(px, inner, isRed) > 0, `the band at y=${rect.y} is filled`);
    assert.ok(count(px, inner, isBlueInk) > 0, `its glyphs are blue`);
    assert.equal(count(px, inner, isGreyInk), 0, 'none keep the field’s ink');
  }
  // the first line's text before the range keeps its own colour
  const first = rects[0];
  const before = {
    x: node.contentBox().x,
    y: first.y,
    width: first.x - node.contentBox().x - 1,
    height: first.height,
  };
  assert.ok(count(px, before, isGreyInk) > 0);
  assert.equal(count(px, before, isBlueInk), 0);
  assert.equal(count(px, before, isRed), 0);
});

test('offsets are UTF-16 code units, and a surrogate half goes to its character', async () => {
  const input = React.createRef();
  // 'x' 1 unit, the emoji 2, then 'y' at unit 3 and code point 2
  const value = 'x\u{1F600}yzw';
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: input,
        defaultValue: value,
        highlights: [
          { start: 3, end: 4, backgroundColor: RED },
          // starts between the emoji's halves: the emoji's start
          { start: 2, end: 3, color: BLUE },
        ],
        style: { width: 260, ...FIELD },
      }),
    ),
  );
  const node = input.current;
  assert.deepEqual(
    node._highlightRanges().map(({ from, to }) => [from, to]),
    [
      [2, 3],
      [1, 2],
    ],
  );
  const [band] = node.textRangeRects(2, 3);
  const px = await windowPixels(ctx);
  const strip = inset(
    { ...band, y: node.contentBox().y, height: node.contentBox().height },
    1,
  );
  assert.ok(count(px, strip, isRed) > 0, '“y” is filled');
  for (const rect of outside(node, band)) {
    assert.equal(count(px, rect, isRed), 0, 'and nothing else is');
  }
});

test('at a display scale of 2 the bands and the ink are on the device grid', async () => {
  const input = React.createRef();
  const { ctx } = await mount(
    scene(
      h('textinput', {
        ref: input,
        defaultValue: 'aaaa bbbb cccc',
        highlights: [{ start: 5, end: 9, backgroundColor: RED, color: BLUE }],
        style: { width: 260, ...FIELD },
      }),
    ),
    { scale: 2 },
  );
  const node = input.current;
  const [band] = node.textRangeRects(5, 9);
  assert.ok(band.width > 40, `“bbbb” is ${band.width} device pixels wide`);
  const px = await windowPixels(ctx, W * 2, H * 2);
  const strip = inset(
    { ...band, y: node.contentBox().y, height: node.contentBox().height },
    2,
  );
  assert.ok(count(px, strip, isRed) > 0, 'the band is filled');
  assert.ok(count(px, strip, isBlueInk) > 0, 'its glyphs are blue');
  for (const rect of outside(node, band)) {
    assert.equal(count(px, rect, isRed), 0, 'nothing filled outside it');
    assert.equal(count(px, rect, isBlueInk), 0, 'nothing blue outside it');
  }
});

test('a change of highlights claims the field’s rect alone, and an equal list nothing', async () => {
  const input = React.createRef();
  const view = (highlights) =>
    scene(
      h('box', { style: { height: 30, backgroundColor: '#e0e0e0' } }),
      h('textinput', {
        ref: input,
        defaultValue: 'aaaa bbbb cccc',
        highlights,
        style: { width: 260, ...FIELD },
      }),
    );
  const { rerender, windowNode } = await mount(
    view([{ start: 0, end: 4, backgroundColor: RED }]),
  );
  const node = input.current;
  const claims = [];
  const invalidate = windowNode.invalidate;
  windowNode.invalidate = function (layoutChanged, source, ...rest) {
    claims.push({ layoutChanged, source });
    return invalidate.call(this, layoutChanged, source, ...rest);
  };
  try {
    await rerender(view([{ start: 0, end: 4, backgroundColor: RED }]));
    assert.deepEqual(
      claims.filter((c) => c.source === node),
      [],
      'a new array with the same ranges claims nothing',
    );
    claims.length = 0;
    await rerender(view([{ start: 5, end: 9, backgroundColor: RED }]));
  } finally {
    windowNode.invalidate = invalidate;
  }
  assert.ok(
    claims.some((c) => c.source === node && !c.layoutChanged),
    'the field claims itself',
  );
  assert.ok(
    claims.every((c) => !c.layoutChanged),
    'and nothing asks for a layout',
  );
  const damage = windowNode._lastDamage;
  assert.ok(damage, 'the frame was bounded');
  const box = node.abs;
  assert.ok(
    damage.x >= box.x - 2 &&
      damage.y >= box.y - 2 &&
      damage.x + damage.width <= box.x + box.width + 2 &&
      damage.y + damage.height <= box.y + box.height + 2,
    `the frame painted ${JSON.stringify(damage)}, the field is ${JSON.stringify(box)}`,
  );
});

test('inkRegions partitions the box, later ranges over earlier ones', () => {
  const clip = { x: 0, y: 0, width: 100, height: 40 };
  const regions = inkRegions(
    [{ y: 0 }, { y: 20 }],
    [
      { line: 0, x0: 10, x1: 50, color: 'a' },
      { line: 0, x0: 30, x1: 60, color: 'b' },
    ],
    clip,
  );
  assert.deepEqual(regions, [
    { x: 0, y: 0, width: 10, height: 20, color: null },
    { x: 10, y: 0, width: 20, height: 20, color: 'a' },
    { x: 30, y: 0, width: 30, height: 20, color: 'b' },
    { x: 60, y: 0, width: 40, height: 20, color: null },
    { x: 0, y: 20, width: 100, height: 20, color: null },
  ]);
  const area = regions.reduce((sum, r) => sum + r.width * r.height, 0);
  assert.equal(area, 100 * 40, 'every pixel belongs to exactly one region');
});
