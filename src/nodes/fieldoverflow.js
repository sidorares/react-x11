// CSS's `text-overflow` on the editable fields: the end of a line that does
// not fit drawn as a mark — `…`, or a string the style names — while the
// field is not being edited.
//
// The cut is made here, by the node, rather than handed to the text engine
// as `<text>`'s ellipsis is. Neither engine takes a string for the mark, and
// CoreText has no line that does not wrap to cut, so a field laid out each
// way would draw two different things for one style. Measured here, the cut
// is the same on every backend: the longest run of whole graphemes that
// fits beside the mark, measured with the mark, so a kern between the two
// is counted.

/**
 * What a `textOverflow` draws at the cut, or null for one that clips:
 * `'ellipsis'` is `…`, and a string in quotes, `'"[...]"'`, is the string —
 * CSS's own spelling, so the style compares by value and a mark that reads
 * `ellipsis` is still a mark.
 */
export function overflowMark(textOverflow) {
  if (textOverflow === 'ellipsis') return '…';
  if (typeof textOverflow !== 'string' || textOverflow.length < 2) return null;
  const quote = textOverflow[0];
  if ((quote !== '"' && quote !== "'") || textOverflow.at(-1) !== quote) {
    return null;
  }
  return textOverflow.slice(1, -1).replace(/\\(.)/g, '$1');
}

const graphemes =
  typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/** The text's grapheme boundaries, in UTF-16 offsets, 0 first. */
function boundaries(text) {
  const out = [0];
  if (graphemes) {
    for (const { index, segment } of graphemes.segment(text)) {
      out.push(index + segment.length);
    }
  } else {
    for (let i = 0; i < text.length;) {
      i += text.codePointAt(i) > 0xffff ? 2 : 1;
      out.push(i);
    }
  }
  return out;
}

/**
 * `line` cut to end in `mark` within `room`, or `line` itself where it fits.
 * `width(text)` measures a run of the field's text. A mark wider than the
 * room is kept whole and left for the clip to cut, as CSS keeps it.
 */
export function cutLine(line, mark, room, width) {
  if (width(line) <= room) return line;
  const ends = boundaries(line);
  // the largest number of graphemes that fit beside the mark
  let lo = 0;
  let hi = ends.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (width(line.slice(0, ends[mid]) + mark) <= room) lo = mid;
    else hi = mid - 1;
  }
  return line.slice(0, ends[lo]) + mark;
}
