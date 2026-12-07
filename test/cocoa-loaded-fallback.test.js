// A character the matched face lacks is set in the next family of the list
// the app loaded that has it, at that family's face nearest the weight.
//
// A web font service splits a font's glyphs across two families, one file a
// weight each ('Gotham SSm A, Gotham SSm B': A has G, T, L, S, B has E, H,
// N), and gives every file the one PostScript name "Font". CoreText's own
// substitution knows none of the app's faces, so a page set in such a pair
// had half its letters in the system font, at its regular weight, beside
// the other half in bold. `fallbackFor` answered the first face a family
// loaded whatever the weight, and folded a face whose PostScript name was
// the base's into the base.
//
// Two layers, as in cocoa-text-features.test.js: a fake bridge, everywhere,
// for what reaches `createLayout`; the real one, where it loads, for the
// faces it answers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { CocoaFontManager } from '../src/cocoa/fonts.js';
import { loadNative } from '../src/cocoa/native.js';

/** Loaded faces by the bytes handed over, each covering the characters of
 *  its file and every one calling itself "Font". */
const FILES = {
  A400: { chars: 'GTLS ', weight: 400 },
  A800: { chars: 'GTLS ', weight: 800 },
  B400: { chars: 'EHN ', weight: 400 },
  B800: { chars: 'EHN ', weight: 800 },
};

function fakeNative() {
  const layouts = [];
  const handles = new Map();
  const handle = (key, props) => {
    let made = handles.get(key);
    if (!made) handles.set(key, (made = { key, ...props }));
    return made;
  };
  return {
    layouts,
    matchFont: ({ families, size, weight }) =>
      handle(`sys:${families[0]}@${size}/${weight}`, {
        chars: null,
        ps: 'Helvetica',
      }),
    fontApplyVariations: (h) => h,
    fontApplyFeatures: (h) => h,
    fontFromData: (bytes) => {
      const name = Buffer.from(bytes).toString();
      return {
        cg: { name, ...FILES[name] },
        familyName: 'Copyright (C) H&Co | typography.com',
        postScriptName: 'Font',
        weight: FILES[name].weight,
        italic: false,
      };
    },
    cgFontWithSize: (cg, size) =>
      handle(`${cg.name}@${size}`, {
        chars: cg.chars,
        ps: 'Font',
        file: cg.name,
      }),
    fontGlyphForCodepoint: (h, cp) =>
      h.chars === null || h.chars.includes(String.fromCodePoint(cp))
        ? cp
        : null,
    fontMetrics: (h) => ({
      ascent: 11,
      descent: 3,
      leading: 0,
      familyName: '',
      postScriptName: h.ps,
    }),
    fontFallbackFor: (h) =>
      handle('Helvetica@14', { chars: null, ps: 'Helvetica' }),
    createLayout(options) {
      layouts.push(options);
      return { handle: layouts.length, width: 0, height: 0, lines: [] };
    },
  };
}

function loaded(native) {
  const fonts = new CocoaFontManager(native);
  for (const name of Object.keys(FILES)) {
    fonts.load(Buffer.from(name), {
      family: `Gotham SSm ${name[0]}`,
      weight: FILES[name].weight,
      style: 'normal',
    });
  }
  return fonts;
}

const LIST = 'Gotham SSm A, Gotham SSm B, serif';

describe('what reaches the bridge', () => {
  test("the next loaded family sets the characters the first lacks, at the weight's face", () => {
    for (const weight of [400, 800]) {
      const native = fakeNative();
      const fonts = loaded(native);
      fonts.layout([{ text: 'GET THE' }], { family: LIST, size: 14, weight });
      const pieces = native.layouts
        .at(-1)
        .spans.map((span) => [span.text, span.font.file]);
      assert.deepEqual(pieces, [
        ['G', `A${weight}`],
        ['E', `B${weight}`],
        ['T T', `A${weight}`],
        ['HE', `B${weight}`],
      ]);
    }
  });

  test('a list whose first family has every character is one span, as before', () => {
    const native = fakeNative();
    const fonts = loaded(native);
    fonts.layout([{ text: 'GTLS' }], { family: LIST, size: 14, weight: 800 });
    assert.equal(native.layouts.at(-1).spans.length, 1);
  });

  test('a family the list does not name lends nothing', () => {
    const native = fakeNative();
    const fonts = loaded(native);
    fonts.layout([{ text: 'GET' }], {
      family: 'Gotham SSm A, serif',
      size: 14,
      weight: 800,
    });
    assert.equal(native.layouts.at(-1).spans.length, 1);
  });

  test('fallbackFor answers the lending face at the weight, whatever its PostScript name', () => {
    const native = fakeNative();
    const fonts = loaded(native);
    const at = (weight) =>
      fonts.fallbackFor(0x45, LIST, { weight }).glyphIdFor(0x45);
    assert.equal(at(400), 0x45);
    const regular = fonts.fallbackFor(0x45, LIST, { weight: 400 });
    const bold = fonts.fallbackFor(0x45, LIST, { weight: 800 });
    assert.notEqual(regular, bold);
    assert.notEqual(regular.key, bold.key);
    assert.equal(bold._handle(14).file, 'B800');
    assert.equal(regular._handle(14).file, 'B400');
    // and a character the base has is the base's
    const base = fonts.match(LIST, { weight: 800 });
    assert.equal(fonts.fallbackFor(0x47, LIST, { weight: 800 }), base);
  });
});

describe('the real bridge', () => {
  let native = null;
  try {
    native = loadNative();
  } catch {
    native = null;
  }
  const GEORGIA = '/System/Library/Fonts/Supplemental/Georgia.ttf';
  const THAI = '/System/Library/Fonts/Supplemental/Ayuthaya.ttf';
  let files = null;
  try {
    files = [readFileSync(GEORGIA), readFileSync(THAI)];
  } catch {
    files = null;
  }
  test(
    'Thai the first loaded family lacks is set in the second, not the system cascade',
    { skip: !native || !files ? 'needs CoreText and its fonts' : false },
    () => {
      const fonts = new CocoaFontManager(native);
      fonts.load(files[0], { family: 'first' });
      fonts.load(files[1], { family: 'second' });
      const width = (family) =>
        fonts.layout([{ text: 'กขคง' }], { family, size: 40 }).width;
      assert.equal(width('first, second'), width('second'));
    },
  );
});
