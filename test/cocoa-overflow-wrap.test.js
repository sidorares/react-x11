// `overflowWrap` on the Cocoa text engine (windowkit/appkit#153).
//
// ntk's layout takes `overflowWrap: 'normal'` for CSS's `overflow-wrap:
// normal`: a word wider than the line is not cut, and runs on past its end
// whole. Anything else is ntk's default, 'break-word', which cuts such a word
// between two clusters. CoreText cut every such word, so "target1" in a
// narrow box broke after "targ" on macOS and overflowed whole on X11 (WPT's
// css-anchor-position/position-anchor-001). @windowkit/appkit 0.37 takes the
// option on `createLayout`; this engine hands it over, and keys its layout
// cache on it.
//
// Two layers, as in cocoa-text-features.test.js: a fake bridge, everywhere,
// for what reaches `createLayout`; the real one, where it loads, for lines.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { CocoaFontManager } from '../src/cocoa/fonts.js';
import { loadNative } from '../src/cocoa/native.js';

/** The natives `layout()` reaches, recording what `createLayout` was handed. */
function fakeNative() {
  const layouts = [];
  return {
    layouts,
    matchFont: ({ families, size }) => ({ family: families[0], size }),
    fontApplyVariations: (handle) => handle,
    createLayout(options) {
      layouts.push(options);
      return { handle: layouts.length, width: 0, height: 0, lines: [] };
    },
  };
}

const base = { family: 'sans-serif', size: 14 };

describe('what reaches the bridge', () => {
  test("'normal' is handed to createLayout", () => {
    const native = fakeNative();
    const fonts = new CocoaFontManager(native);
    fonts.layout([{ text: 'target1' }], base, {
      maxWidth: 30,
      overflowWrap: 'normal',
    });
    assert.equal(native.layouts.at(-1).overflowWrap, 'normal');
  });

  test("'break-word', and no option, hand nothing over", () => {
    for (const options of [
      { maxWidth: 30 },
      { maxWidth: 30, overflowWrap: 'break-word' },
    ]) {
      const native = fakeNative();
      new CocoaFontManager(native).layout([{ text: 'target1' }], base, options);
      assert.equal('overflowWrap' in native.layouts.at(-1), false);
    }
  });

  test('a paragraph wrapped otherwise is a different layout', () => {
    const native = fakeNative();
    const fonts = new CocoaFontManager(native);
    const options = { maxWidth: 30 };
    fonts.layout([{ text: 'target1' }], base, options);
    fonts.layout([{ text: 'target1' }], base, {
      ...options,
      overflowWrap: 'normal',
    });
    assert.equal(native.layouts.length, 2, 'the cut layout was handed back');
    fonts.layout([{ text: 'target1' }], base, {
      ...options,
      overflowWrap: 'normal',
    });
    assert.equal(native.layouts.length, 2, 'the same one is laid out again');
  });
});

// --- over the real bridge -----------------------------------------------------

let bridge = null;
let version = null;
try {
  bridge = loadNative();
  version = bridge.version ?? null;
} catch {
  bridge = null;
}

// The option arrived in @windowkit/appkit 0.37.0; a bridge before it cuts.
let takesOption = false;
if (bridge) {
  try {
    const font = bridge.matchFont({ families: ['Helvetica'], size: 16 });
    const lines = bridge.createLayout({
      spans: [{ text: 'target1', font }],
      maxWidth: 30,
      overflowWrap: 'normal',
    }).lines;
    takesOption = lines.length === 1;
  } catch {
    takesOption = false;
  }
}

describe(
  'over the real bridge',
  {
    skip: !bridge
      ? 'the @windowkit/appkit bridge is not loadable here'
      : !takesOption
        ? `the bridge here (${version ?? 'before 0.37'}) takes no overflowWrap`
        : false,
  },
  () => {
    const face = { family: 'Helvetica', size: 16 };
    const linesOf = (fonts, text, options) => {
      const layout = fonts.layout([{ text }], face, options);
      return layout.lines.map((line) => text.slice(line.start, line.end));
    };

    test("'normal' keeps a word wider than the line whole", () => {
      const fonts = new CocoaFontManager(bridge);
      assert.deepEqual(
        linesOf(fonts, 'target1', { maxWidth: 30, overflowWrap: 'normal' }),
        ['target1'],
      );
      assert.deepEqual(
        linesOf(fonts, 'ab target1 cd', {
          maxWidth: 30,
          overflowWrap: 'normal',
        }),
        ['ab ', 'target1 ', 'cd'],
      );
    });

    test("'break-word' still cuts it, as ntk's default does", () => {
      const fonts = new CocoaFontManager(bridge);
      assert.ok(linesOf(fonts, 'target1', { maxWidth: 30 }).length > 1);
    });
  },
);
