// The error window's syntax colouring (src/cli/highlight.js), and where each
// span sits (`placeSpans`) and the column a click on it opens
// (`columnOfSpanAt`).
import { test } from 'node:test';
import assert from 'node:assert';
import { highlightLines } from '../src/cli/highlight.js';
import { columnOfSpanAt, placeSpans } from '../src/cli/errorwindow.js';

const kinds = (spans) =>
  spans.filter((s) => s.kind !== 'plain').map((s) => [s.kind, s.text]);

test('keywords, names, calls, strings, numbers and JSX tags', () => {
  const [a, b, c] = highlightLines([
    'export default function App() {',
    "  const [n, setN] = React.useState(0) // 'not a string'",
    '  return <text style={{ color: "red" }}>{n}</text>',
  ]);
  assert.deepStrictEqual(kinds(a), [
    ['keyword', 'export'],
    ['keyword', 'default'],
    ['keyword', 'function'],
    ['call', 'App'],
  ]);
  assert.deepStrictEqual(kinds(b), [
    ['keyword', 'const'],
    ['type', 'React'],
    ['call', 'useState'],
    ['number', '0'],
    ['comment', "// 'not a string'"],
  ]);
  assert.deepStrictEqual(kinds(c), [
    ['keyword', 'return'],
    ['tag', 'text'],
    ['string', '"red"'],
    ['tag', 'text'],
  ]);
});

test('every line joins back into itself', () => {
  const lines = [
    'const s = `a ${b}',
    'still the template` + 1.5e3',
    '/* opens',
    '   and closes */ let x = "esc\\"aped"',
    "it's an unclosed quote",
    '',
  ];
  const spans = highlightLines(lines);
  spans.forEach((line, i) =>
    assert.strictEqual(line.map((s) => s.text).join(''), lines[i]),
  );
  // a template and a block comment carry into the next line
  assert.strictEqual(spans[1][0].kind, 'string');
  assert.strictEqual(spans[1][0].text, 'still the template`');
  assert.strictEqual(spans[3][0].kind, 'comment');
  assert.deepStrictEqual(kinds(spans[3]).slice(1), [
    ['keyword', 'let'],
    ['string', '"esc\\"aped"'],
  ]);
});

test('one span a token, so a name inside punctuation is a span of its own', () => {
  const [line] = highlightLines(['[n, setN] = x']);
  assert.deepStrictEqual(
    line.map((s) => s.text),
    ['[', 'n', ',', ' ', 'setN', ']', ' ', '=', ' ', 'x'],
  );
});

test('a click opens the start of the span it lands in, in source columns', () => {
  const at = (line, index) => {
    const [spans] = highlightLines([line]);
    return columnOfSpanAt(placeSpans(spans), index, line.length);
  };
  // anywhere on `default` is its `d`
  for (let i = 7; i < 14; i++) assert.strictEqual(at('export default x', i), 8);
  assert.strictEqual(at('export default x', 0), 1);
  // a tab is two shown characters and one source column
  assert.strictEqual(at('\treturn x', 0), 1);
  assert.strictEqual(at('\treturn x', 1), 1);
  assert.strictEqual(at('\treturn x', 4), 2);
  assert.strictEqual(at('\t\tx', 4), 3);
  // past the end is the end of the line
  assert.strictEqual(at('ab', 10), 3);
  // columns are UTF-16 units, as editors count them; the shown text is code
  // points, as textIndexAt counts them
  assert.strictEqual(at("'😀' + y", 6), 8);
  assert.strictEqual(at("'😀' + y", 1), 1);
});
