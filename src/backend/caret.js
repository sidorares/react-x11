// The box a native engine's caret spans, made ntk's: its line's glyphs, from
// the baseline less the ascent to the baseline plus the descent, which is
// also what a browser draws. CoreText and DirectWrite answer the line box,
// which a `lineHeight` or a font's own line gap makes taller than the text: a
// web font with a gap twice its size had a caret three times too tall.

/**
 * `caret` is the native's `{ x, y, height, line? }` and `lines` the layout's,
 * whose `baseline` is from the top of the layout. A bridge that names no line
 * (@windowkit/win32) has it found by where the caret is.
 */
export function caretOnLine(caret, lines) {
  let index = caret.line;
  if (index === undefined) {
    const middle = caret.y + caret.height / 2;
    index = lines.findIndex((line) => middle < line.y + line.height);
    if (index < 0) index = lines.length - 1;
  }
  const line = lines[index];
  if (!line || !Number.isFinite(line.ascent) || !Number.isFinite(caret.y)) {
    return caret;
  }
  return {
    x: caret.x,
    y: line.baseline - line.ascent,
    height: line.ascent + line.descent,
    line: index,
  };
}
