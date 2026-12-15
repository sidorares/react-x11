// The window `react-x11 dev` shows an error in: what was thrown, the source
// around where, and the frames of the stack, each of which opens its line in
// the editor (src/editor.js, the one click-to-component uses).
//
// Two kinds of error reach it. A **render** error takes the app's tree down —
// React unmounts a root whose render threw and nothing caught — so this
// window stands in for the app until the next save mounts it again. A
// **compile** error is a save that did not compile: the app keeps running the
// module's last version, and this window opens beside it until a save
// compiles.
//
// Everything the window says comes out of `describeError`, which is pure, so
// the tests can read it without rendering anything.
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import React from 'react';
import {
  editorName,
  functionLocation,
  openInEditor,
  stackFrames,
} from '../editor.js';
import { highlightLines } from './highlight.js';
import { componentReturns } from './returns.js';

const RENDERED_BY = Symbol.for('react-x11.renderedBy');

const h = React.createElement;

/** Lines of source shown above and below the one that threw. */
const CONTEXT_ABOVE = 3;
const CONTEXT_BELOW = 2;

function firstLine(text) {
  const at = text.indexOf('\n');
  return at === -1 ? text : text.slice(0, at);
}

/**
 * The source lines around `line` (1-based) of `file`, `above` of them before
 * it and `below` after: `{ number, text, spans, at }` each, `at` marking
 * `line` itself and `spans` the line's syntax colouring
 * (src/cli/highlight.js). Null when the file cannot be read.
 */
export function excerptOf(
  file,
  line,
  above = CONTEXT_ABOVE,
  below = CONTEXT_BELOW,
) {
  let source;
  try {
    source = readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  const lines = source.split('\n').map((text) => text.replace(/\r$/, ''));
  if (line < 1 || line > lines.length) return null;
  const from = Math.max(1, line - above);
  const to = Math.min(lines.length, line + below);
  // from the top: a comment opened above the excerpt colours what is in it
  const spans = highlightLines(lines.slice(0, to));
  const excerpt = [];
  for (let number = from; number <= to; number++) {
    excerpt.push({
      number,
      text: lines[number - 1],
      spans: placeSpans(spans[number - 1]),
      at: number === line,
    });
  }
  return excerpt;
}

const TAB = '  ';

/**
 * The spans of one line as the window shows them, each knowing where it
 * starts in the source and where it sits in the shown line: `{ text, kind,
 * column, from, to }`, `column` the 1-based UTF-16 column of its first
 * character (what an editor counts) and `[from, to)` its code points in the
 * shown text (what `textIndexAt` counts). A tab is shown as two spaces — a
 * tab is as wide as its font says, and two spaces is what an editor with a
 * two-space indent shows — so the two counts part at the first tab.
 */
export function placeSpans(spans) {
  let column = 1;
  let shown = 0;
  return spans.map(({ text, kind }) => {
    const shownText = text.replace(/\t/g, TAB);
    const span = { text: shownText, kind, column, from: shown };
    column += text.length;
    shown += [...shownText].length;
    span.to = shown;
    return span;
  });
}

/**
 * The column a click on code point `index` of the shown line opens: the
 * start of the span holding it, so a click anywhere on `default` lands on
 * its `d` — a pointer is wider than the gap between two letters, and the
 * token is what was meant. Past the last span is the end of the line.
 */
export function columnOfSpanAt(spans, index, lineLength) {
  for (const span of spans) {
    if (index >= span.from && index < span.to) return span.column;
  }
  return lineLength + 1;
}

/**
 * Everything the window says about one failure, as data.
 *
 * `failure` is `{ kind, error, filename?, componentStack? }`: `kind` is
 * `'render'` or `'compile'`, `filename` the module that did not compile, and
 * `componentStack` what React handed `onUncaughtError`.
 */
export function describeError(failure, cwd = process.cwd()) {
  const { kind, error, filename = null, componentStack = '' } = failure;
  const rel = (file) => relative(cwd, file) || file;
  // A message can be dressed for the terminal: babel colours its code
  // frame when stdout takes colour, and the same string reaches this window,
  // which would draw every escape sequence as text.
  const message = stripVTControlCharacters(String(error?.message ?? error));
  const name = error?.name && error.name !== 'Error' ? error.name : 'Error';

  let heading;
  let compileHint = null;
  let detail = '';
  let location = null;
  if (kind === 'compile') {
    // babel says `<file>: <what> (<line>:<column>)` and then draws a frame;
    // the window draws its own from `loc`, when there is one
    let what = firstLine(message);
    if (filename && what.startsWith(`${filename}: `)) {
      what = what.slice(filename.length + 2);
    }
    what = what.replace(/ \(\d+:\d+\)$/, '');
    // react-x11's own compile errors say what is wrong in their first
    // sentence and what to do in the rest: the rest is the hint, where its
    // `code` is set as code, rather than a paragraph of heading
    if (what.startsWith('react-x11/')) {
      const end = what.search(/\.\s+(?=[A-Z])/);
      if (end !== -1) {
        compileHint = what.slice(end + 1).trim();
        what = what.slice(0, end + 1);
      }
    }
    heading = `${name}: ${what}`;
    if (filename && error?.loc?.line) {
      location = {
        file: filename,
        line: error.loc.line,
        column: (error.loc.column ?? 0) + 1,
      };
    } else {
      detail = message.slice(firstLine(message).length).replace(/^\n+/, '');
    }
  } else {
    heading = `${name}: ${firstLine(message)}`;
    detail = message.slice(firstLine(message).length).replace(/^\n+/, '');
  }

  // React's component stack, innermost first: `at Broken (…)`. Host
  // elements are in it too; the breadcrumb is the components.
  const components = [];
  for (const text of String(componentStack).split('\n')) {
    const match = text.match(/^\s*at ([A-Z][\w$.]*)/);
    if (match) components.push(match[1]);
  }

  // A compile error's stack is the compiler's: where in babel the parse
  // gave up, which says nothing about the app.
  const all = kind === 'compile' ? [] : stackFrames(error?.stack);
  const shown = all.filter((frame) => !frame.internal);
  // The app's frames above React's work loop are where it went wrong.
  // Below it is whoever called into React — the app's `render()` at
  // startup, a test's driver — which is no answer to "where", only the last
  // place the app's code was before React took over.
  const loop = all.findIndex((frame) => frame.reconciler);
  const culprit = all.find(
    (frame, i) =>
      !frame.internal && !frame.installed && (loop === -1 || i < loop),
  );
  if (!location && culprit) {
    location = {
      file: culprit.file,
      line: culprit.line,
      column: culprit.column,
    };
  }
  // No frame of the app's above React's — React or the renderer threw about
  // what a component returned: a bare string, `{}`, a Promise, an element
  // whose type is undefined. The component is the renderer's tag on its own
  // throws (src/Reconciler.js, `renderedBy`) — or the host's on React's,
  // naming the component React's component stack names innermost (dev.js).
  // Its return is the line to open when it has just the one, else its
  // declaration. It goes before a frame of another package's.
  const component = kind === 'compile' ? null : error?.[RENDERED_BY];
  if (!location && component) {
    const read = componentReturns(component);
    const ret = read?.returns.length === 1 ? read.returns[0] : null;
    location = ret
      ? { file: read.location.file, line: ret.line, column: ret.column }
      : functionLocation(component);
  }
  if (!location && shown[0]) {
    const [first] = shown;
    location = { file: first.file, line: first.line, column: first.column };
  }

  return {
    kind,
    heading,
    hint:
      kind === 'compile'
        ? compileHint
        : hintFor(message, components[0] ?? null),
    detail,
    location: location && {
      ...location,
      where: `${rel(location.file)}:${location.line}:${location.column}`,
    },
    excerpt: location ? excerptOf(location.file, location.line) : null,
    frames: shown.map((frame) => ({
      label: frame.functionName ?? '(anonymous)',
      where: `${rel(frame.file)}:${frame.line}:${frame.column}`,
      file: frame.file,
      line: frame.line,
      column: frame.column,
      own: !frame.installed,
    })),
    hidden: all.length - shown.length,
    components: [...components].reverse(),
  };
}

/**
 * What to do about one of React's own errors, said about the component it
 * names: React's message says what is wrong with the value, in React's
 * terms, and none of them says which component returned it or what a fix
 * looks like. Null for any other error.
 */
export function hintFor(message, component) {
  const who = component ?? 'A component';
  const objects = message.match(
    /^Objects are not valid as a React child \(found: (.*?)\)\./,
  );
  if (objects) {
    const found = objects[1].startsWith('[object ')
      ? `a ${objects[1].slice(8, -1)}`
      : `an ${objects[1]}`;
    return (
      `${who} rendered ${found} where React wants something to draw: an ` +
      'element, text inside a `<text>`, or a list of those. To show a ' +
      'value, make it a string inside a `<text>`: ' +
      '`<text>{JSON.stringify(value)}</text>`. Note that `{{ … }}` in JSX ' +
      'is an object, not a block.'
    );
  }
  if (
    /is an async Client Component|async\/await is not yet supported/.test(
      message,
    )
  ) {
    return (
      `${who} returned a Promise: it is an async function, or returns a ` +
      '`.then()` chain. A component returns what to draw right away: load ' +
      'the data in a `useEffect`, keep it in `useState`, and draw from that.'
    );
  }
  if (/^Element type is invalid/.test(message)) {
    return (
      `${who} renders an element whose type is not a component: check the ` +
      `import of each capitalised tag in ${who}, and that the module ` +
      'exports it under that name.'
    );
  }
  if (/^Functions are not valid as a React child/.test(message)) {
    return (
      `${who} rendered a function where React wants an element: return the ` +
      'JSX itself, or write the function as a component, `<Name />`.'
    );
  }
  return null;
}

export const mono = { fontFamily: '$monoFamily', fontSize: 12 };

/** A sentence with `code` in backticks, as nested text: the backticked
 * parts in the code face, the rest as it is. The terminal gets the
 * backticks; a window can say it in type. */
export function codeSpans(sentence) {
  return sentence
    .split('`')
    .map((part, i) =>
      i % 2 === 1
        ? h('text', { key: i, style: { ...mono, fontSize: 13 } }, part)
        : part,
    );
}

/**
 * A row that opens a source line: drawn pressed on the press and hovered
 * under the pointer, because a click that opens another application takes a
 * moment to show anything of its own.
 */
export function SourceLink({ target, openSource, children }) {
  const open = () => openSource(target);
  return h(
    'box',
    {
      focusable: true,
      role: 'link',
      onClick: open,
      onKeyDown: (ev) => {
        if (ev.key === 'Enter') open();
      },
      style: {
        flexDirection: 'row',
        gap: 10,
        paddingTop: 3,
        paddingBottom: 3,
        paddingStart: 6,
        paddingEnd: 6,
        borderRadius: '$radiusSmall',
        cursor: 'pointer',
        ':hover': { backgroundColor: '$surfaceHover' },
        ':active': { backgroundColor: '$surfaceActive' },
      },
    },
    children,
  );
}

/** The palette colour of each kind of span highlight.js tells apart. */
const SYNTAX = {
  keyword: '$accent',
  string: '$success',
  number: '$warning',
  comment: '$textMuted',
  type: '$info',
  call: '$link',
  tag: '$info',
  plain: '$text',
};

/**
 * The code point of `node`'s text under a pointer event: the character the
 * pointer is on, not the boundary nearest it, which is the next one over on
 * a character's right half. In the **device** pixels `textIndexAt` speaks —
 * `nativeEvent`'s, since `ev.x` is divided by the display scale, and read as
 * device pixels it put a click on a 2x display half way back along the line.
 */
function charAt(node, ev) {
  const x = ev.nativeEvent?.x;
  const y = ev.nativeEvent?.y;
  if (node?.textIndexAt == null || x == null || y == null) return 0;
  const index = node.textIndexAt(x, y);
  const caret = index > 0 ? node.textCaretRect?.(index) : null;
  return caret && caret.x > x ? index - 1 : index;
}

/**
 * One line of the excerpt, every token of which opens the editor on itself:
 * the press is read off the shaped line (`textIndexAt`), so a click anywhere
 * on `default` puts the editor's cursor on its `d`. A press that dragged is
 * a selection being made — the window is selectable — and opens nothing.
 */
function ExcerptLine({ file, line, width, openSource }) {
  const code = React.useRef(null);
  const pressedAt = React.useRef(null);
  const { number, text, spans, at } = line;
  const open = (ev) => {
    const from = pressedAt.current;
    pressedAt.current = null;
    if (from && Math.hypot(ev.x - from.x, ev.y - from.y) > 3) return;
    openSource({
      file,
      line: number,
      column: columnOfSpanAt(spans, charAt(code.current, ev), text.length),
    });
  };
  return h(
    'box',
    {
      role: 'link',
      onMouseDown: (ev) => {
        pressedAt.current = { x: ev.x, y: ev.y };
      },
      onClick: open,
      style: {
        flexDirection: 'row',
        borderRadius: '$radiusSmall',
        cursor: 'pointer',
        ':hover': { backgroundColor: '$surfaceActive' },
        ':active': { backgroundColor: '$border' },
      },
    },
    h(
      'text',
      {
        style: {
          ...mono,
          color: at ? '$danger' : '$textMuted',
          textWrap: 'nowrap',
        },
      },
      `${at ? '>' : ' '} ${String(number).padStart(width)} │ `,
    ),
    h(
      'text',
      {
        ref: code,
        style: { ...mono, color: '$text', textWrap: 'nowrap', flexShrink: 1 },
      },
      spans.length === 0
        ? ' '
        : spans.map((span, i) =>
            h(
              'text',
              { key: i, style: { color: SYNTAX[span.kind] } },
              span.text,
            ),
          ),
    ),
  );
}

export function Excerpt({ file, excerpt, column, openSource }) {
  const width = String(excerpt[excerpt.length - 1].number).length;
  const rows = [];
  for (const line of excerpt) {
    rows.push(
      h(ExcerptLine, { key: line.number, file, line, width, openSource }),
    );
    if (line.at && column > 0) {
      // Under the column, as a row of the same two texts as the line above
      // — a gutter, then the code — so the two are laid out alike: a single
      // string of spaces counted the gutter's trailing space, which its own
      // text does not take room for, and stood a character to the right.
      // The column is the source's; the line shows a tab as two spaces.
      const before = [...line.text.slice(0, column - 1).replace(/\t/g, TAB)]
        .length;
      rows.push(
        h(
          'box',
          { key: 'caret', style: { flexDirection: 'row' } },
          h(
            'text',
            { style: { ...mono, color: '$textMuted', textWrap: 'nowrap' } },
            `  ${' '.repeat(width)} │ `,
          ),
          h(
            'text',
            { style: { ...mono, color: '$danger', textWrap: 'nowrap' } },
            `${' '.repeat(before)}^`,
          ),
        ),
      );
    }
  }
  return h(
    'box',
    {
      style: {
        backgroundColor: '$surfaceHover',
        borderRadius: '$radius',
        paddingTop: 10,
        paddingBottom: 10,
        paddingStart: 12,
        paddingEnd: 12,
        overflow: 'hidden',
      },
    },
    rows,
  );
}

/**
 * A few lines of code to read rather than open, coloured the way an excerpt
 * is: an example of what to write.
 */
export function CodeBlock({ source }) {
  const lines = source.split('\n');
  const spans = highlightLines(lines);
  return h(
    'box',
    {
      style: {
        backgroundColor: '$surfaceHover',
        borderRadius: '$radius',
        padding: 12,
      },
    },
    lines.map((line, i) =>
      h(
        'text',
        { key: i, style: { ...mono, color: '$text', textWrap: 'nowrap' } },
        spans[i].length === 0
          ? ' '
          : placeSpans(spans[i]).map((span, j) =>
              h(
                'text',
                { key: j, style: { color: SYNTAX[span.kind] } },
                span.text,
              ),
            ),
      ),
    ),
  );
}

/**
 * What makes a window of dev's belong to the app's `owner` window rather than
 * stand beside it, and appear without taking the keyboard from the editor the
 * developer just saved in. Nothing, with no owner.
 *
 *  - **`transientFor`**: the window manager keeps it above its owner, places
 *    it over it rather than wherever a new window goes, and minimizes it
 *    with it.
 *  - **`windowType: 'dialog'`**, not `'utility'`: a transient dialog is what
 *    window managers centre over its owner (mutter's placement does so only
 *    for dialogs), and the error is a message about the app, which is what a
 *    dialog is; a utility window is a palette that lives beside a window.
 *  - **`skip_taskbar` and `skip_pager`**: no dock or taskbar entry and no
 *    Alt+Tab stop of its own, since it is part of the app's window.
 *  - **`_NET_WM_USER_TIME` 0**, which EWMH defines as "do not focus this
 *    window when it is mapped". It has to be on the window before the map —
 *    the window manager decides on the map — and the write waits on its atom,
 *    so the window is created hidden and shown once the write is out. Not the
 *    WM_HINTS input model, which would refuse the keyboard for good: a click
 *    still focuses the window, and a click on a line still opens it. On a
 *    backend with no window properties the window shows at once.
 *
 * Not focused also means not raised above the focused window, so a window
 * manager may slide it under the editor where the two overlap: the owner, not
 * the editor, is what it stays above.
 */
function useOwnedWindow(owner) {
  const [shown, setShown] = React.useState(owner == null);
  const held = React.useCallback(
    (wnd) => {
      if (!wnd || shown) return;
      const show = () => setShown(true);
      if (typeof wnd.setProperty !== 'function') {
        show();
        return;
      }
      wnd
        .setProperty('_NET_WM_USER_TIME', [0], { type: 'CARDINAL', format: 32 })
        .then(show, show);
    },
    [shown],
  );
  if (owner == null) return null;
  return {
    transientFor: owner,
    windowType: 'dialog',
    states: ['skip_taskbar', 'skip_pager'],
    hidden: !shown,
    ref: held,
  };
}

/**
 * The window itself. `onCloseRequest` is the host's to give: without one,
 * closing the only window there is ends the app, as closing an app's primary
 * window does. `openSource` opens `{ file, line, column }`: the editor by
 * default (src/editor.js), anything else for a host or a test.
 *
 * `owner` is the app's window, when it has one to belong to — a save that did
 * not compile, beside an app still running — and null when this window stands
 * alone (a render error took the app's windows down). With an owner it is
 * that window's dialog (`ownedWindowProps`).
 */
export function ErrorWindow({
  failure,
  title,
  onCloseRequest,
  owner = null,
  openSource = openInEditor,
}) {
  const owned = useOwnedWindow(owner);
  const info = describeError(failure);
  const muted = { color: '$textMuted', fontSize: 12 };
  const editor = editorName();
  const children = [
    h(
      'text',
      { key: 'kind', style: { ...muted, fontWeight: 600 } },
      info.kind === 'compile'
        ? 'This save did not compile. The app keeps running the last version that did.'
        : 'The app threw while rendering, and React took its tree down.',
    ),
    h(
      'text',
      {
        key: 'heading',
        style: { color: '$danger', fontSize: 16, fontWeight: 600 },
      },
      info.heading,
    ),
  ];
  if (info.hint) {
    children.push(
      h(
        'text',
        { key: 'hint', style: { color: '$text', fontSize: 13 } },
        codeSpans(info.hint),
      ),
    );
  }
  if (info.components.length > 0) {
    children.push(
      h(
        'text',
        { key: 'components', style: muted },
        info.components.join(' › '),
      ),
    );
  }
  if (info.detail) {
    children.push(
      h(
        'text',
        { key: 'detail', style: { ...mono, color: '$text' } },
        info.detail,
      ),
    );
  }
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
              column: info.location.column,
              openSource,
            })
          : null,
      ),
    );
  }
  if (info.frames.length > 0) {
    children.push(
      h(
        'box',
        { key: 'frames', style: { gap: 1 } },
        h(
          'text',
          { style: { ...muted, fontWeight: 600, marginBottom: 4 } },
          'Stack',
        ),
        info.frames.map((frame, i) =>
          h(
            SourceLink,
            { key: i, target: frame, openSource },
            h(
              'text',
              {
                style: {
                  ...mono,
                  color: frame.own ? '$text' : '$textMuted',
                  fontWeight: frame.own ? 600 : 400,
                },
              },
              frame.label,
            ),
            h(
              'text',
              { style: { ...mono, color: '$textMuted', flexShrink: 1 } },
              frame.where,
            ),
          ),
        ),
        info.hidden > 0
          ? h(
              'text',
              { style: { ...muted, marginTop: 4, marginLeft: 6 } },
              `${info.hidden} more ${info.hidden === 1 ? 'frame' : 'frames'} in React, Node and react-x11, not shown.`,
            )
          : null,
      ),
    );
  }
  children.push(
    h(
      'text',
      { key: 'footer', style: { ...muted, marginTop: 4 } },
      (info.kind === 'compile'
        ? 'Fix it and save: this window goes once the file compiles. '
        : 'Fix it and save: the app is mounted again on the next reload. ') +
        (!editor
          ? 'No editor was found to open a line in; set REACT_X11_EDITOR to yours.'
          : `Click a line to open it in ${editor}` +
            (process.env.REACT_X11_EDITOR
              ? '.'
              : '; REACT_X11_EDITOR names another editor.')),
    ),
  );

  return h(
    'window',
    { title, width: 760, minHeight: 240, onCloseRequest, ...owned },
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
