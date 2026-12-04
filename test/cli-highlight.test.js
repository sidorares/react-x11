// The error window's syntax colouring (src/cli/highlight.js) and the column
// a click on a shown character opens (`columnAt`).
import { test } from 'node:test';
import assert from 'node:assert';
import { highlightLines } from '../src/cli/highlight.js';
import { columnAt } from '../src/cli/errorwindow.js';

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

test('a shown index maps back to the source column, tabs two wide', () => {
  assert.strictEqual(columnAt('export default', 7), 8);
  assert.strictEqual(columnAt('\treturn', 0), 1);
  assert.strictEqual(columnAt('\treturn', 1), 1);
  assert.strictEqual(columnAt('\treturn', 2), 2);
  // past the end is the end
  assert.strictEqual(columnAt('ab', 10), 3);
  // the column is in UTF-16 units, as editors count them
  assert.strictEqual(columnAt('😀x', 1), 3);
});
