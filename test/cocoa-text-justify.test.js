// The lines `justify` fills and the spaces `whiteSpaceCollapse:
// 'break-spaces'` keeps, on the Cocoa text engine: what the bridge is asked
// for, and, where the real bridge loads, where CoreText puts it.
import assert from 'node:assert';
import { describe, test } from 'node:test';

import { CocoaFontManager } from '../src/cocoa/fonts.js';
import { loadNative } from '../src/cocoa/native.js';
import { brokenAfterSpaces } from '../src/nodes/fieldspaces.js';

test('justify reaches the bridge as the lines it fills', () => {
  const asked = [];
  const native = {
    matchFont: ({ families, size }) => ({ family: families[0], size }),
    fontApplyVariations: (handle) => handle,
    createLayout(options) {
      asked.push(options.justify);
      return { handle: asked.length, width: 0, height: 0, lines: [] };
    },
  };
  const fonts = new CocoaFontManager(native);
  const base = { family: 'Menlo', size: 12 };
  for (const justify of [undefined, true, 'last', 'all']) {
    fonts.layout('a b c', base, { maxWidth: 40, justify });
  }
  assert.deepStrictEqual(asked, [0, 1, 2, 3], 'each a layout of its own');
});

let native = null;
try {
  native = process.platform === 'darwin' ? await loadNative() : null;
} catch {
  // no bridge on this machine
}

describe('on CoreText', { skip: !native && 'no native bridge' }, () => {
  const base = { family: 'Menlo', size: 20 };
  const fonts = native && new CocoaFontManager(native);
  const ch = native && fonts.layout('x', base).width;
  const linesOf = (text, layout) =>
    layout.lines.map((l) => text.slice(l.start, l.end));

  test('a justified line ends at the width, the last does not', () => {
    const maxWidth = Math.ceil(ch * 6);
    const layout = fonts.layout('x x x xx x', base, {
      maxWidth,
      align: 'start',
      justify: true,
    });
    assert.equal(layout.lines.length, 2);
    assert.ok(Math.abs(layout.caretPosition(5).x - maxWidth) < 1);
    assert.ok(Math.abs(layout.lines[1].width - ch * 4) < 1);
  });

  test('break-spaces breaks after each space, which takes room', () => {
    const maxWidth = Math.ceil(ch * 4);
    for (const [text, lines] of [
      [' xx  xx', [' xx ', ' xx']],
      ['xx     x', ['xx  ', '   x']],
    ]) {
      const layout = brokenAfterSpaces(text, (laid) =>
        fonts.layout(laid, base, { maxWidth }),
      );
      assert.deepEqual(linesOf(text, layout), lines);
      const last = layout.caretPosition(text.length);
      assert.ok(Math.abs(last.x - lines[1].length * ch) < 1, 'its caret');
    }
  });
});
