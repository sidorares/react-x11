// The window `react-x11 dev` shows when the app renders nothing: its default
// export returned `null` or `undefined`, so there is no `<window>` and
// nothing to put in one, and nothing throws — React is content to render
// nothing. Without this the app starts, the terminal says it is running, and
// the screen shows nothing at all, which to someone new to React reads as
// react-x11 being broken rather than as their component returning nothing.
//
// It says which component, where it is declared (clickable, like the error
// window's lines), the likeliest reason — a function body with JSX in it and
// no `return` — and what a component that shows something looks like. An app
// that has no window on purpose (a tray icon, a background task) closes it,
// and it stays closed until the app has rendered something.
//
// `describeEmpty` is pure apart from reading the source file, so the tests
// can read what the window says without rendering it.
import { relative } from 'node:path';
import React from 'react';
import { functionLocation, openInEditor, openUrl } from '../editor.js';
import {
  CodeBlock,
  codeSpans,
  Excerpt,
  excerptOf,
  mono,
  SourceLink,
} from './errorwindow.js';
import { componentReturns, DRAWS_NOTHING } from './returns.js';

const h = React.createElement;

/** The page the window links to: what a first component returns. */
export const GETTING_STARTED =
  'https://sidorares.github.io/react-x11/docs/getting-started';

/** Lines of the component shown at most, from its declaration down. */
const MAX_LINES = 12;

/** The function a component type renders with: a memo's or a forwardRef's
 * inner one, or the type itself. */
function renderFunction(type, depth = 0) {
  if (typeof type === 'function') return type;
  if (type == null || typeof type !== 'object' || depth > 4) return null;
  return renderFunction(type.render ?? type.type, depth + 1);
}

/**
 * Whether `fn`'s source is a function body with no `return` in it — a
 * block, where an arrow function with an expression body returns what the
 * expression is. Read off the compiled source, which keeps the statements
 * the developer wrote; a class says nothing. The fallback for when babel
 * cannot read the returns (src/cli/returns.js): a `return` in a callback
 * counts here, where it does not there.
 */
function bodyWithoutReturn(source) {
  if (/^class\b/.test(source)) return false;
  const arrow = source.match(/^(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>\s*/);
  if (arrow && source[arrow[0].length] !== '{') return false;
  return !/\breturn\b/.test(source);
}

/**
 * What the window says about `App`, the component that rendered nothing:
 * `{ name, missingReturn, hasJsx, returns, location, excerpt }`. `returns`
 * is what its `return`s hand back (src/cli/returns.js), null when they
 * cannot be read; `location` is where it is declared (`{ file, line, column,
 * where }`) and `excerpt` its source from there to its closing brace, the
 * returns that draw nothing marked, both null when they cannot be found.
 */
export function describeEmpty(App, cwd = process.cwd()) {
  const fn = renderFunction(App);
  const name =
    App?.displayName || fn?.displayName || fn?.name || 'The default export';
  let source = '';
  try {
    source = fn ? Function.prototype.toString.call(fn) : '';
  } catch {
    // a proxy or a native function: no source to read
  }
  const read = componentReturns(fn);
  const returns = read?.returns ?? null;
  const missingReturn = read
    ? read.block && read.returns.length === 0
    : source !== '' && bodyWithoutReturn(source);
  // compiled JSX: the classic runtime's createElement, or the automatic one's
  const hasJsx = /\b(?:createElement|jsxs?|jsxDEV|_jsxs?)\(/.test(source);

  const at = functionLocation(fn);
  const marked = new Set(
    (returns ?? [])
      .filter((ret) => DRAWS_NOTHING.has(ret.kind))
      .map((ret) => ret.line),
  );
  let excerpt = at ? excerptOf(at.file, at.line, 0, MAX_LINES - 1) : null;
  if (excerpt) {
    // down to the brace that closes the declaration: the first line after
    // it that starts with one, at its indentation or less
    const indent = excerpt[0].text.match(/^\s*/)[0].length;
    const end = excerpt.findIndex(
      (line, i) =>
        i > 0 &&
        /^\s*\}/.test(line.text) &&
        line.text.match(/^\s*/)[0].length <= indent,
    );
    if (end !== -1) excerpt = excerpt.slice(0, end + 1);
    // a return that draws nothing below what fits: the lines around it
    const last = excerpt[excerpt.length - 1].number;
    const below = [...marked].find((line) => line > last);
    if (below !== undefined) excerpt = excerptOf(at.file, below);
    // the returns that draw nothing are marked; the declaration is not an
    // error
    excerpt = excerpt.map((line) => ({ ...line, at: marked.has(line.number) }));
  }
  return {
    name,
    missingReturn,
    hasJsx,
    returns,
    location: at && {
      ...at,
      where: `${relative(cwd, at.file) || at.file}:${at.line}:${at.column}`,
    },
    excerpt,
  };
}

/** Why a return of `kind` draws nothing, in a sentence about `name`. */
function whyNothing(name, ret) {
  const on = ` (line ${ret.line})`;
  const text = ret.text ?? 'undefined';
  switch (ret.kind) {
    case 'null':
      return (
        `${name} returns \`null\`${on}, which is how a component says it ` +
        'has nothing to draw. Return what it should show.'
      );
    case 'undefined':
      return (
        `${name} returns \`${ret.text ?? 'undefined'}\`${on}, so it ` +
        'returns `undefined`. A component shows what it returns.'
      );
    case 'boolean':
      return (
        `${name} returns \`${text}\`${on}. React draws nothing for \`true\` ` +
        'and `false` — that is what lets `{ready && <text>…</text>}` stand ' +
        'for nothing. Return an element.'
      );
    case 'empty-array':
      return (
        `${name} returns \`[]\`${on}, an empty list: React draws each ` +
        'element in a list, and there are none. Return the element itself, ' +
        'or a list with elements in it.'
      );
    case 'empty-string':
      return (
        `${name} returns an empty string${on}, which React draws as nothing. ` +
        'Text goes in a `<text>`, inside a `<window>`.'
      );
    case 'function':
      return (
        `${name} returns a function${on}, \`${text}\`, where React wants an ` +
        'element: it draws elements, never functions. Return the JSX ' +
        'itself, not a function that makes it.'
      );
    case 'component':
      return (
        `${name} returns \`${text}\`${on}, the component itself rather than ` +
        `an element of it: write \`<${text} />\`.`
      );
    case 'symbol':
      return `${name} returns a Symbol${on}, which React does not draw.`;
    default:
      return null;
  }
}

/** What the window tells the developer is the likely reason, in a sentence. */
export function reasonOf(info) {
  if (info.missingReturn && info.hasJsx) {
    return (
      `${info.name} has JSX in it but no \`return\`, so it returns ` +
      '`undefined`. A function body in `{ … }` returns only what a ' +
      '`return` hands back: put `return` in front of the JSX.'
    );
  }
  if (info.missingReturn) {
    return (
      `${info.name} has no \`return\`, so it returns \`undefined\`. A ` +
      'component shows what it returns.'
    );
  }
  const returns = info.returns ?? [];
  const nothing = returns.filter((ret) => DRAWS_NOTHING.has(ret.kind));
  // every return draws nothing, or only one does: that is the one
  if (
    nothing.length === 1 ||
    (nothing.length > 0 && nothing.length === returns.length)
  ) {
    return whyNothing(info.name, nothing[0]);
  }
  if (nothing.length > 1) {
    const lines = nothing.map((ret) => ret.line).join(', ');
    return (
      `${info.name}'s returns on lines ${lines} draw nothing; this render ` +
      `took one of them. ${whyNothing(info.name, nothing[0])}`
    );
  }
  const what =
    '`null`, `undefined`, `true`, `false`, an empty string or an empty list';
  const and = returns.filter((ret) => ret.kind === 'and');
  if (and.length === 1 && returns.length === 1) {
    return (
      `${info.name} returns \`${and[0].text}\` (line ${and[0].line}). An ` +
      '`a && b` is `a` itself when `a` is not true, and React draws `false`, ' +
      '`null` and `undefined` as nothing. Here that is everything ' +
      `${info.name} draws: return the window either way, and put the ` +
      'condition inside it.'
    );
  }
  const listed = returns
    .filter((ret) => ret.text)
    .map((ret) => `\`${ret.text}\` (line ${ret.line})`);
  if (listed.length === 1) {
    return (
      `${info.name} returned something React draws as nothing: ${what}. It ` +
      `returns ${listed[0]}, which came to such a value on this render.`
    );
  }
  if (listed.length > 1) {
    return (
      `${info.name} returned something React draws as nothing: ${what}. It ` +
      `returns ${listed.join(', ')}, and one of them came to such a value ` +
      'on this render.'
    );
  }
  return (
    `${info.name} returned ${what}, which React draws as nothing, so there ` +
    'is no <window> and nothing to put in one. A component shows what it ' +
    'returns.'
  );
}

const EXAMPLE = [
  'export default function App() {',
  '  return <text>Hello</text>;',
  '}',
].join('\n');

/**
 * The window. `onCloseRequest` dismisses it: the app keeps running, since an
 * app with no window may be one on purpose. `devtools` says React DevTools
 * was asked for, where the tree can be seen for what it is. `openSource`
 * opens `{ file, line, column }` and `openLink` a URL — the editor and the
 * browser by default, anything else for a test.
 */
export function EmptyWindow({
  App,
  title,
  devtools = false,
  onCloseRequest,
  openSource = openInEditor,
  openLink = openUrl,
}) {
  const info = describeEmpty(App);
  const muted = { color: '$textMuted', fontSize: 12 };
  const body = { color: '$text', fontSize: 13 };
  const children = [
    h(
      'text',
      { key: 'kind', style: { ...muted, fontWeight: 600 } },
      'The app is running, and it rendered nothing to show.',
    ),
    h(
      'text',
      {
        key: 'heading',
        style: { color: '$text', fontSize: 16, fontWeight: 600 },
      },
      `${info.name} rendered nothing`,
    ),
    h('text', { key: 'reason', style: body }, codeSpans(reasonOf(info))),
  ];
  if (info.location) {
    children.push(
      h(
        'box',
        { key: 'source', style: { gap: 6 } },
        h(
          SourceLink,
          { target: info.location, openSource },
          h(
            'text',
            { style: { ...mono, color: '$link' } },
            info.location.where,
          ),
        ),
        info.excerpt
          ? h(Excerpt, {
              file: info.location.file,
              excerpt: info.excerpt,
              column: 0,
              openSource,
            })
          : null,
      ),
    );
  }
  children.push(
    h(
      'box',
      { key: 'example', style: { gap: 6 } },
      h(
        'text',
        { style: { ...muted, fontWeight: 600 } },
        'A component that shows something returns it — react-x11 dev puts it in a window:',
      ),
      h(CodeBlock, { source: EXAMPLE }),
    ),
  );
  if (devtools) {
    children.push(
      h(
        'text',
        { key: 'devtools', style: body },
        `In React DevTools, ${info.name} is in the tree with nothing under it: ` +
          'that is what a component that rendered nothing looks like there.',
      ),
    );
  }
  children.push(
    h(
      'box',
      {
        key: 'docs',
        focusable: true,
        role: 'link',
        onClick: () => openLink(GETTING_STARTED),
        onKeyDown: (ev) => {
          if (ev.key === 'Enter') openLink(GETTING_STARTED);
        },
        style: {
          alignSelf: 'flex-start',
          paddingTop: 3,
          paddingBottom: 3,
          paddingStart: 6,
          paddingEnd: 6,
          marginStart: -6,
          borderRadius: '$radiusSmall',
          cursor: 'pointer',
          ':hover': { backgroundColor: '$surfaceHover' },
          ':active': { backgroundColor: '$surfaceActive' },
        },
      },
      h(
        'text',
        { style: { color: '$link', fontSize: 13 } },
        'Getting started with react-x11 →',
      ),
    ),
    h(
      'text',
      { key: 'footer', style: { ...muted, marginTop: 4 } },
      `Save the file: this window goes as soon as ${info.name} renders ` +
        'something. If the app has no window on purpose — a tray icon, a ' +
        'background task — close this one; the app keeps running.',
    ),
  );

  return h(
    'window',
    { title, width: 640, minHeight: 200, onCloseRequest },
    h(
      'box',
      {
        selectable: true,
        style: { flexGrow: 1, padding: 20, gap: 14, overflow: 'scroll' },
      },
      children,
    ),
  );
}
