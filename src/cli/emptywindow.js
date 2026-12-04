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
import { Excerpt, excerptOf, mono, SourceLink } from './errorwindow.js';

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
 * the developer wrote; a class says nothing.
 */
function bodyWithoutReturn(source) {
  if (/^class\b/.test(source)) return false;
  const arrow = source.match(/^(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>\s*/);
  if (arrow && source[arrow[0].length] !== '{') return false;
  return !/\breturn\b/.test(source);
}

/**
 * What the window says about `App`, the component that rendered nothing:
 * `{ name, missingReturn, hasJsx, location, excerpt }`. `location` is where
 * it is declared (`{ file, line, column, where }`) and `excerpt` its source
 * from there to its closing brace, both null when they cannot be found.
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
  const missingReturn = source !== '' && bodyWithoutReturn(source);
  // compiled JSX: the classic runtime's createElement, or the automatic one's
  const hasJsx = /\b(?:createElement|jsxs?|jsxDEV|_jsxs?)\(/.test(source);

  const at = functionLocation(fn);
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
    // the declaration is not an error, so no line is marked as one
    excerpt = excerpt.map((line) => ({ ...line, at: false }));
  }
  return {
    name,
    missingReturn,
    hasJsx,
    location: at && {
      ...at,
      where: `${relative(cwd, at.file) || at.file}:${at.line}:${at.column}`,
    },
    excerpt,
  };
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
  return (
    `${info.name} returned \`null\` or \`undefined\`, so there is no ` +
    '<window> and nothing to put in one. A component shows what it returns.'
  );
}

/** A sentence with `code` in backticks, as nested text: the backticked
 * parts in the code face, the rest as it is. The terminal gets the
 * backticks; a window can say it in type. */
function codeSpans(sentence) {
  return sentence
    .split('`')
    .map((part, i) =>
      i % 2 === 1
        ? h('text', { key: i, style: { ...mono, fontSize: 13 } }, part)
        : part,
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
      h(
        'box',
        {
          style: {
            backgroundColor: '$surfaceHover',
            borderRadius: '$radius',
            padding: 12,
          },
        },
        h('text', { style: { ...mono, color: '$text' } }, EXAMPLE),
      ),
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
