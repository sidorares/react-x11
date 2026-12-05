// What a component returns, read off its source: every `return` in its own
// body — not in a callback inside it — with the line it is on, the text
// written there and what kind of value that is. `react-x11 dev` uses it twice.
// The window for an app that rendered nothing says which return drew nothing
// and why (`[]`, `false`, a function: React draws none of them, and says
// nothing about it). The error window points at the return when React
// threw about the value a component returned, where the stack holds none of
// the app's frames.
//
// Parsed with babel, which the dev loop's toolchain carries already
// (src/refresh/loader.js); without it there are no returns to read, and the
// callers say less. The function's source is what V8 hands back — the
// compiled module, which the loader compiles with `retainLines`, so its
// lines are the file's. The text shown is the file's own line, not the
// compiled one: `<text>` and not `React.createElement("text")`.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { functionLocation } from '../editor.js';

let babel;

/** @babel/core, or null where it is not installed. */
function loadBabel() {
  if (babel === undefined) {
    try {
      babel = createRequire(import.meta.url)('@babel/core');
    } catch {
      babel = null;
    }
  }
  return babel;
}

/** The kinds of returned value React draws as nothing. */
export const DRAWS_NOTHING = new Set([
  'null',
  'undefined',
  'boolean',
  'empty-array',
  'empty-string',
  'function',
  'component',
  'symbol',
]);

// A function inside the component is another function's body: its returns
// are a callback's, an effect's cleanup's, a handler's.
const NESTED = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ObjectMethod',
  'ClassMethod',
  'ClassPrivateMethod',
  'ClassDeclaration',
  'ClassExpression',
]);

/** What a returned expression is, as far as its syntax says. */
export function kindOf(node) {
  if (node == null) return 'undefined';
  switch (node.type) {
    case 'NullLiteral':
      return 'null';
    case 'Identifier':
      if (node.name === 'undefined') return 'undefined';
      return /^[A-Z]/.test(node.name) ? 'component' : 'expression';
    case 'UnaryExpression':
      return node.operator === 'void' ? 'undefined' : 'expression';
    case 'BooleanLiteral':
      return 'boolean';
    case 'ArrayExpression':
      return node.elements.length === 0 ? 'empty-array' : 'expression';
    case 'StringLiteral':
      return node.value === '' ? 'empty-string' : 'string';
    case 'NumericLiteral':
      return 'number';
    case 'TemplateLiteral':
      return node.expressions.length === 0 &&
        node.quasis[0]?.value.cooked === ''
        ? 'empty-string'
        : 'expression';
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
      return 'function';
    case 'CallExpression':
      return node.callee.type === 'Identifier' && node.callee.name === 'Symbol'
        ? 'symbol'
        : 'expression';
    case 'ObjectExpression':
      return 'object';
    case 'NewExpression':
      return 'object';
    case 'AwaitExpression':
      return 'promise';
    case 'LogicalExpression':
      return node.operator === '&&' ? 'and' : 'expression';
    case 'ParenthesizedExpression':
      return kindOf(node.expression);
    default:
      return 'expression';
  }
}

function collectReturns(node, out, root = true) {
  if (node == null || typeof node.type !== 'string') return;
  if (!root && NESTED.has(node.type)) return;
  if (node.type === 'ReturnStatement') out.push(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) collectReturns(child, out, false);
    } else if (value && typeof value.type === 'string') {
      collectReturns(value, out, false);
    }
  }
}

/** The file's own text of a return on `lineText`: what follows `return` —
 * or an arrow's `=>` — to the end of the statement or the line, cut short
 * when it is long. */
function returnedText(lineText, kind, keyword) {
  const match = lineText?.match(keyword);
  if (!match) return null;
  let text = lineText
    .slice(match.index + match[0].length)
    .replace(/\/\/.*$/, '')
    .trim()
    .replace(/;\s*$/, '');
  if (text === '' && kind === 'undefined') return null;
  if (text.length > 48) text = `${text.slice(0, 47)}…`;
  return text;
}

/**
 * The returns of component `fn` (a function, not a class): `{ block,
 * returns, location }`, `block` true for a body in braces — an arrow with
 * an expression body returns that expression, and is one return — and each
 * return `{ line, column, kind, text }` in the file, `text` the file's own
 * text after `return` (null for a bare `return;`). Null when the source
 * cannot be read or parsed, or babel is not installed.
 */
export function componentReturns(fn) {
  if (typeof fn !== 'function') return null;
  const parser = loadBabel();
  if (!parser) return null;
  let source;
  try {
    source = Function.prototype.toString.call(fn);
  } catch {
    return null;
  }
  if (/^class\b/.test(source)) return null;
  let ast;
  try {
    ast = parser.parseSync(`(${source});`, {
      configFile: false,
      babelrc: false,
      sourceType: 'module',
      parserOpts: { plugins: ['jsx'], errorRecovery: false },
    });
  } catch {
    // a method's shorthand (`render() {}`) is not an expression, and a
    // native function has no source
    return null;
  }
  const node = ast?.program?.body?.[0]?.expression;
  if (
    node?.type !== 'FunctionExpression' &&
    node?.type !== 'ArrowFunctionExpression'
  ) {
    return null;
  }
  const location = functionLocation(fn);
  let lines = null;
  if (location) {
    try {
      lines = readFileSync(location.file, 'utf8').split('\n');
    } catch {
      // the source map's file is gone: lines without their text
    }
  }
  const fileLine = (sourceLine) =>
    location ? location.line + sourceLine - 1 : sourceLine;

  const block = node.body.type === 'BlockStatement';
  const found = [];
  if (block) {
    collectReturns(node.body, found);
  }
  const returns = (
    block
      ? found.map((ret) => ({ node: ret.argument, line: ret.loc.start.line }))
      : [{ node: node.body, line: node.body.loc.start.line }]
  ).map(({ node: value, line: sourceLine }) => {
    const kind = kindOf(value);
    const line = fileLine(sourceLine);
    const lineText = lines?.[line - 1];
    const keyword = block ? /\breturn\b/ : /=>/;
    const at = lineText?.search(keyword) ?? -1;
    return {
      line,
      column: at === -1 ? 1 : at + 1,
      kind,
      text: returnedText(lineText, kind, keyword),
    };
  });
  return { block, returns, location };
}
