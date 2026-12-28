// The spaces a <textarea> keeps as CSS's `white-space` does, where the text
// engines would hang them: a space at the end of a line takes no room in
// either's, which is `pre-wrap`'s rule and no other's.

const SPACE = ' ';
/** A no-break space, as wide as a space, which no engine hangs. */
const KEPT = '\u00a0';
/** U+200B, which has no width and which a line may break after (UAX #14,
 * LB8), whatever is before it. */
const BREAK = '\u200b';

const AT_LINE_ENDS = / +(?=[\n\r\u2028\u2029]|$)/g;

/** `text` with the spaces its lines end on kept, as `white-space: pre` keeps
 * them. A character for a character, so every index holds. */
export function keptAtLineEnds(text) {
  return text.replace(AT_LINE_ENDS, (run) => KEPT.repeat(run.length));
}

/**
 * The layout of `text` under CSS's `white-space: break-spaces`: each space
 * takes room wherever it is, and a line may break after it, between two of
 * them included, and nowhere before the first.
 *
 * The engine finds those lines itself: it is handed each space as a no-break
 * space with a zero-width one after it, and what comes back answers in
 * `text`'s own indices, so the caret, a hit test and a selection know
 * nothing of the characters put in. An index after a space is past the
 * break, at the start of the next line where the line ends there.
 */
export function brokenAfterSpaces(text, layOut) {
  if (!text.includes(SPACE)) return layOut(text);
  const layout = layOut(text.replaceAll(SPACE, KEPT + BREAK));
  // where each index of `text` is in what was laid out, and back, in code
  // units, which lines and runs count, and in code points, which carets do
  const units = shifts(text);
  const points = shifts(Array.from(text));
  const lines = layout.lines.map((line) =>
    Object.create(line, {
      start: { value: units.back(line.start) },
      end: { value: units.back(line.end) },
      runs: {
        value: line.runs.map((run) =>
          Object.create(run, {
            start: { value: units.back(run.start) },
            end: { value: units.back(run.end) },
          }),
        ),
      },
    }),
  );
  return Object.create(layout, {
    lines: { value: lines },
    caretPosition: { value: (i) => layout.caretPosition(points.to(i)) },
    indexAt: { value: (x, y) => points.back(layout.indexAt(x, y)) },
    draw: { value: (ctx, x, y) => layout.draw(ctx, x, y) },
    coverage: { value: (options) => layout.coverage?.(options) ?? null },
  });
}

/** Indices of `chars`, a string or its characters, to and from the same
 * with a character put in after each space. */
function shifts(chars) {
  const to = new Uint32Array(chars.length + 1);
  const back = [0];
  let at = 0;
  for (let i = 0; i < chars.length; i++) {
    at += chars[i] === SPACE ? 2 : 1;
    // between a space and its break is still before the space's end
    if (chars[i] === SPACE) back.push(i + 1);
    to[i + 1] = at;
    back.push(i + 1);
  }
  const last = chars.length;
  return {
    to: (i) => to[Math.max(0, Math.min(i, last))],
    back: (i) => back[Math.max(0, Math.min(i, back.length - 1))],
  };
}
