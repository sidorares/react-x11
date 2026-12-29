// A caret on macOS is as tall as the text it stands in, on its baseline, as
// ntk's is: CoreText answers the whole line box, which a `lineHeight` or a
// font's own line gap makes taller than the text (shellvetica's gap is twice
// its size, so its caret was three lines of text).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { CocoaFontManager } from '../src/cocoa/fonts.js';
import { loadNative } from '../src/cocoa/native.js';

let bridge;
try {
  bridge = loadNative();
} catch {
  bridge = null;
}

describe(
  'a caret over the real bridge',
  { skip: bridge ? false : 'no @windowkit/appkit here' },
  () => {
    test('is as tall on a loose line as on a tight one, on its baseline', () => {
      const manager = new CocoaFontManager(bridge);
      const style = { family: 'sans-serif', size: 20 };
      const tight = manager.layout('ab\ncd', style);
      const loose = manager.layout('ab\ncd', style, { lineHeight: 3 });
      for (const at of [1, 4]) {
        const caret = loose.caretPosition(at);
        const line = loose.lines[caret.line];
        assert.equal(caret.height, tight.caretPosition(at).height);
        assert.ok(caret.height < line.height / 2, `${caret.height} tall`);
        assert.equal(caret.y, line.baseline - line.ascent);
      }
      assert.equal(loose.caretPosition(4).line, 1);
    });
  },
);
