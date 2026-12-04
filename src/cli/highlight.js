// Syntax colouring for the error window's excerpt: a line lexer for
// JavaScript, TypeScript and JSX that tells keywords, strings, numbers,
// comments, types, calls and JSX tags apart, and nothing more. It is not a
// parser and does not have to be one: six lines of somebody's source, read
// so the eye finds the shape of them, where a token it gets wrong costs a
// colour. A full grammar would be a dependency, and `dev` already asks
// before it installs the ones it cannot do without.
//
// Pure: lines in, spans out. A block comment or a template literal carries
// into the next line through `state`, which is why the excerpt is lexed from
// the top of the file rather than from the first line it shows.

const KEYWORDS = new Set(
  (
    'as async await break case catch class const continue debugger default ' +
    'delete do else enum export extends finally for from function get if ' +
    'implements import in instanceof interface let new of private protected ' +
    'public readonly return satisfies set static super switch throw try type ' +
    'typeof var void while with yield declare abstract keyof namespace'
  ).split(' '),
);

const CONSTANTS = new Set([
  'true',
  'false',
  'null',
  'undefined',
  'this',
  'NaN',
]);

/**
 * The span kinds, each a palette colour in the window: `keyword`, `string`,
 * `number` (and the literal constants), `comment`, `type` (a capitalized
 * name: a component, a class, a type), `call` (a name followed by `(`),
 * `tag` (a JSX element's name) and `plain`.
 */
const TOKEN =
  /\/\/.*|\/\*|['"`]|0[xXbBoO][\da-fA-F_]+n?|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?n?|\.\d+|[A-Za-z_$][\w$]*|<\/?|\s+|./y;

/**
 * Lexes `lines` (an array of strings), returning an array of span lists:
 * `[{ text, kind }]` per line, one a token, whose texts join back into the
 * line.
 */
export function highlightLines(lines) {
  const state = { in: null };
  return lines.map((line) => highlightLine(line, state));
}

function highlightLine(line, state) {
  // One span a token, never two tokens of a kind run together: a click on a
  // span opens the editor at its start, so `setN` in `[n, setN]` has to be
  // a span of its own, not the tail of one starting at `[`.
  const spans = [];
  const push = (text, kind) => {
    if (text) spans.push({ text, kind });
  };
  let i = 0;
  // the closing half of something an earlier line opened
  if (state.in) {
    const { end, done } = closeOf(line, 0, state.in);
    push(line.slice(0, end), state.in === '/*' ? 'comment' : 'string');
    i = end;
    if (!done) return spans;
    state.in = null;
  }
  let afterAngle = false;
  while (i < line.length) {
    TOKEN.lastIndex = i;
    const [text] = TOKEN.exec(line);
    const start = i;
    i += text.length;
    if (text.startsWith('//')) {
      push(text, 'comment');
    } else if (text === '/*' || text === '`' || text === "'" || text === '"') {
      const { end, done } = closeOf(line, i, text);
      push(line.slice(start, end), text === '/*' ? 'comment' : 'string');
      // a quote that does not close on its line is a mistake the compiler
      // reports; a comment or a template that does not is carried over
      if (!done && (text === '/*' || text === '`')) {
        state.in = text;
      }
      i = end;
    } else if (/^[\d.]/.test(text) && text !== '.') {
      push(text, 'number');
    } else if (/^[A-Za-z_$]/.test(text)) {
      if (afterAngle) push(text, 'tag');
      else if (KEYWORDS.has(text)) push(text, 'keyword');
      else if (CONSTANTS.has(text)) push(text, 'number');
      else if (/^\s*\(/.test(line.slice(i))) push(text, 'call');
      else if (/^[A-Z]/.test(text)) push(text, 'type');
      else push(text, 'plain');
    } else {
      push(text, 'plain');
    }
    // `<` then a name is a JSX tag; `a < b` has a space, which is all the
    // difference a line lexer can see
    if (!/^\s+$/.test(text)) afterAngle = text === '<' || text === '</';
  }
  return spans;
}

// Where what `open` opened ends on `line`, searching from `from`: `end` is
// just past the closing delimiter, or the end of the line when `done` is
// false and it carries on.
function closeOf(line, from, open) {
  if (open === '/*') {
    const at = line.indexOf('*/', from);
    return at === -1
      ? { end: line.length, done: false }
      : { end: at + 2, done: true };
  }
  for (let i = from; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === open) return { end: i + 1, done: true };
  }
  return { end: line.length, done: false };
}
