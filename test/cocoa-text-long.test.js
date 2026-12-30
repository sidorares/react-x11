// A paragraph longer than CoreText shapes (src/cocoa/longtext.js).
//
// CoreText applies no font's rules to text of more than 10,240 UTF-16 units,
// counted over the whole attributed string: no ligature, no kerning, no
// joining, and nothing fails. Such a paragraph, set in a face the app loaded,
// is laid out by ntk from the same bytes and drawn glyph by glyph.
//
// Two layers, as in cocoa-text-features.test.js: a fake bridge, everywhere,
// for which engine lays a paragraph out and what it answers; the real one,
// where it loads, for the thing the fallback is for.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

import { CocoaFontManager } from '../src/cocoa/fonts.js';
import { loadNative } from '../src/cocoa/native.js';
import { ligatureFont } from './helpers/ligature-font.js';

const require = createRequire(import.meta.url);

/** The natives `layout()` reaches: a loaded face's CGFont is its bytes, and
 *  `createLayout` records that CoreText was asked. */
function fakeNative() {
  const layouts = [];
  return {
    layouts,
    matchFont: ({ families, size }) => ({ family: families[0], size }),
    fontApplyVariations: (handle, axes) => ({ ...handle, axes }),
    fontApplyFeatures: (handle) => handle,
    fontFromData: (bytes) => ({
      cg: { bytes },
      familyName: 'Ligature',
      postScriptName: 'Ligature',
      weight: 400,
      italic: false,
    }),
    cgFontWithSize: (cg, size) => ({ cg, size }),
    // a system face of any name, so a list may name one first
    fontMetrics: (handle) => ({
      familyName: handle.family ?? '',
      postScriptName: 'Ligature',
      ascent: 8,
      descent: 2,
      leading: 0,
    }),
    fontGlyphForCodepoint: () => 1,
    createLayout(options) {
      layouts.push(options);
      return { handle: layouts.length, width: 0, height: 0, lines: [] };
    },
  };
}

function engine(data = ligatureFont()) {
  const native = fakeNative();
  const fonts = new CocoaFontManager(native);
  fonts.load(data, { family: 'Ligature' });
  return { native, fonts };
}

const base = { family: 'Ligature', size: 10 };
/** 'ab' 6000 times: 12,000 units, and 6,000 ligatures where rules run. */
const LONG = 'ab'.repeat(6000);
const glyphsOf = (layout) =>
  layout.lines.flatMap((line) => line.runs.flatMap((r) => r.run.glyphs));

describe('which engine lays a paragraph out', () => {
  test('a long one in a loaded face is shaped by its rules', () => {
    const { native, fonts } = engine();
    const layout = fonts.layout([{ text: LONG }], base);
    assert.equal(native.layouts.length, 0, 'CoreText is not asked');
    assert.equal(glyphsOf(layout).length, 6000);
    assert.equal(layout.width, 6000 * 6);
    assert.equal(layout.lines.length, 1);
    assert.equal(layout.caretPosition(2).x, 6);
    assert.equal(layout.caretPosition(LONG.length).x, layout.width);
    assert.equal(layout.indexAt(12.1, 5), 4);
  });

  test('it counts the whole paragraph, not a run or a line of it', () => {
    const { native, fonts } = engine();
    const spans = Array.from({ length: 12 }, () => ({
      text: `${'ab'.repeat(500)}\n`,
    }));
    const layout = fonts.layout(spans, base);
    assert.equal(native.layouts.length, 0);
    assert.equal(glyphsOf(layout).filter((g) => g.id === 4).length, 6000);
  });

  test('what CoreText can set stays with CoreText', () => {
    for (const [why, text, over, data] of [
      ['a short paragraph', 'ab'.repeat(5120)],
      ['a system face first', LONG, { family: 'Menlo, Ligature' }],
      ['a character the face lacks', `${LONG}z`],
      ['a face with no rules', LONG, {}, ligatureFont({ rules: false })],
    ]) {
      const { native, fonts } = engine(data);
      fonts.layout([{ text }], { ...base, ...over });
      assert.equal(native.layouts.length, 1, why);
    }
  });
});

describe('a long paragraph in a variable face', () => {
  const variable = () => engine(ligatureFont({ variable: true }));
  const drawnWith = (fonts, layout) => {
    const [{ run }] = layout.lines[0].runs;
    return fonts._runHandle(run.font, 10);
  };

  test('is shaped by its rules, and drawn at the axis values it asks', () => {
    const { native, fonts } = variable();
    const layout = fonts.layout([{ text: LONG }], {
      ...base,
      variations: { wght: 700 },
    });
    assert.equal(native.layouts.length, 0, 'CoreText is not asked');
    assert.equal(glyphsOf(layout).length, 6000);
    const handle = drawnWith(fonts, layout);
    assert.deepEqual(handle.axes, { wght: 700 });
    assert.equal(handle.cg, fonts._registered.get('ligature')[0].cg);
  });

  test('has each span at its own values', () => {
    const { fonts } = variable();
    const layout = fonts.layout(
      [
        { text: LONG, variations: { wght: 200 } },
        { text: 'c', variations: { wght: 800 } },
      ],
      base,
    );
    assert.deepEqual(
      layout.lines[0].runs.map((r) => fonts._runHandle(r.run.font, 10).axes),
      [{ wght: 200 }, { wght: 800 }],
    );
  });

  test('sets no axis its spans do not name, as CoreText sets none', () => {
    const { fonts } = variable();
    const layout = fonts.layout([{ text: LONG }], { ...base, weight: 600 });
    assert.equal(drawnWith(fonts, layout).axes, undefined);
  });

  test('at the default instance is the loaded face as it is', () => {
    const { fonts } = variable();
    const layout = fonts.layout([{ text: LONG }], {
      ...base,
      variations: { wght: 400 },
    });
    assert.equal(drawnWith(fonts, layout).axes, undefined);
  });
});

describe('a paragraph ntk laid out', () => {
  test('draws its glyphs in each span’s colour, with the loaded face', () => {
    const { fonts } = engine();
    const spans = [{ text: LONG, color: '#f00' }, { text: 'c' }];
    const layout = fonts.layout(spans, base);
    const drawn = [];
    layout.draw({ drawGlyphs: (op, ink, batch) => drawn.push({ ink, batch }) });
    assert.deepEqual(
      drawn.map((d) => d.ink),
      ['#f00', undefined],
    );
    const [first] = drawn[0].batch;
    assert.equal(first.run.glyphs.length, 6000);
    // by the CGFont it was loaded as, never by a name another face may have
    assert.equal(
      fonts._runHandle(first.run.font, 10).cg,
      fonts._registered.get('ligature')[0].cg,
    );
  });

  test('hangs its runs off the caller’s spans, the second time too', () => {
    const { fonts } = engine();
    const first = [{ text: LONG }, { text: 'c' }];
    const a = fonts.layout(first, base);
    assert.equal(a.lines[0].runs[0].span, first[0]);
    assert.equal(a.lines[0].runs.at(-1).span, first[1]);
    assert.equal(fonts.layout(first, base), a);

    const again = [{ text: LONG, href: '#' }, { text: 'c' }];
    const b = fonts.layout(again, base);
    assert.equal(b.lines[0].runs[0].span, again[0]);
    assert.equal(b.width, a.width);
    assert.equal(typeof b.draw, 'function');
  });
});

let native = null;
try {
  native = process.platform === 'darwin' ? loadNative() : null;
} catch {
  native = null;
}
const GEORGIA = '/System/Library/Fonts/Supplemental/Georgia.ttf';

describe('the real bridge', { skip: !native || !existsSync(GEORGIA) }, () => {
  test('a long paragraph is kerned as a short one is', () => {
    const fonts = new CocoaFontManager(native);
    fonts.load(readFileSync(GEORGIA), { family: 'Kerned' });
    const style = { family: 'Kerned', size: 40 };
    const word = 'AVATAR To. ';
    const short = fonts.layout([{ text: word.repeat(10) }], style);
    const long = fonts.layout([{ text: word.repeat(1000) }], style);
    assert.ok(short._handle !== undefined, 'CoreText sets the short one');
    assert.equal(long._handle, undefined, 'and ntk the long one');
    // the last word's trailing space hangs in both
    const each = (long.width - short.width) / 990;
    assert.ok(
      Math.abs(each - short.width / 10) < 1,
      `${each} a word, against ${short.width / 10}`,
    );
  });

  test('its glyphs reach the pixels', () => {
    const fonts = new CocoaFontManager(native);
    fonts.load(readFileSync(GEORGIA), { family: 'Kerned' });
    const layout = fonts.layout([{ text: 'W'.repeat(11000) }], {
      family: 'Kerned',
      size: 40,
    });
    const { BackendContext2D } = require('../src/backend/context2d.js');
    const surface = native.createSurface(100, 60);
    const ctx = new BackendContext2D(
      native,
      () => surface,
      () => 0,
    );
    ctx._fonts = fonts;
    ctx.fillStyle = '#000';
    layout.draw(ctx, 0, 0);
    const pixels = native.ctxGetImageData(surface, 0, 0, 100, 60);
    const data = pixels.data ?? pixels;
    let inked = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) inked += 1;
    assert.ok(inked > 200, `${inked} pixels drawn`);
  });
});
