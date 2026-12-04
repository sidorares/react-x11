// What `react-x11 dev`'s error window says, read through `describeError`
// (src/cli/errorwindow.js) without rendering it: the sessions in
// test/cli-dev.test.js see the window open and close, and this is what is in
// it — the heading, where it points, the source around there, and which
// frames are shown.
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import React from 'react';
import { describeError, ErrorWindow } from '../src/cli/errorwindow.js';
import { createRoot } from '../src/index.js';
import { createMockApp } from '../src/testing/mock-app.js';
import { cleanup, renderX11, userEvent } from '../src/testing/index.js';

const h = React.createElement;

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

const SOURCE = [
  "import React from 'react';",
  '',
  'function Broken() {',
  "  throw new Error('boom');",
  '}',
  '',
  'export default function App() {',
  '  return <Broken />;',
  '}',
].join('\n');

function withApp(run) {
  const dir = mkdtempSync(join(tmpdir(), 'react-x11-errwin-'));
  const file = join(dir, 'app.jsx');
  writeFileSync(file, SOURCE);
  try {
    run(dir, file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a render error: the app frame it was thrown in, the source around it, and what was hidden', () => {
  withApp((dir, file) => {
    const error = new Error('boom');
    error.stack = [
      'Error: boom',
      `    at Broken (${file}:4:9)`,
      `    at renderWithHooks (${dir}/node_modules/react-reconciler/cjs/react-reconciler.development.js:4206:24)`,
      `    at Chart (${dir}/node_modules/chart-lib/index.js:10:3)`,
      `    at Node.appendChild (${SRC}nodes/node.js:300:5)`,
      '    at process.processImmediate (node:internal/timers:483:21)',
      `    at App (${file}:8:10)`,
    ].join('\n');
    const info = describeError(
      {
        kind: 'render',
        error,
        componentStack:
          '\n    at Broken (<anonymous>)\n    at box\n    at App (<anonymous>)',
      },
      dir,
    );

    assert.strictEqual(info.heading, 'Error: boom');
    assert.strictEqual(info.detail, '');
    assert.deepStrictEqual(
      info.components,
      ['App', 'Broken'],
      'outermost first, components only',
    );
    assert.deepStrictEqual(
      {
        file: info.location.file,
        line: info.location.line,
        column: info.location.column,
      },
      { file, line: 4, column: 9 },
    );
    assert.strictEqual(
      info.location.where,
      'app.jsx:4:9',
      'relative to where dev runs',
    );

    assert.deepStrictEqual(
      info.excerpt.map(({ number, at }) => [number, at]),
      [
        [1, false],
        [2, false],
        [3, false],
        [4, true],
        [5, false],
        [6, false],
      ],
    );
    assert.strictEqual(info.excerpt[3].text, "  throw new Error('boom');");

    // React's, Node's and react-x11's own frames are counted, not shown; an
    // installed package's frame is shown, as not the app's own
    assert.deepStrictEqual(
      info.frames.map(({ label, own }) => [label, own]),
      [
        ['Broken', true],
        ['Chart', false],
        ['App', true],
      ],
    );
    assert.strictEqual(info.hidden, 3);
  });
});

test('the heading names a TypeError, and a message of several lines keeps the rest as detail', () => {
  const error = new TypeError(
    'cannot read x\nof undefined, at the second line',
  );
  error.stack = 'TypeError: cannot read x';
  const info = describeError({ kind: 'render', error });
  assert.strictEqual(info.heading, 'TypeError: cannot read x');
  assert.strictEqual(info.detail, 'of undefined, at the second line');
  assert.strictEqual(info.location, null, 'no frame of anyone’s');
  assert.strictEqual(info.excerpt, null);
});

test('a compile error points at the line babel names, without babel’s path and position in the heading', () => {
  withApp((dir, file) => {
    const error = new SyntaxError(
      `${file}: Unexpected token (8:10)\n\n  6 |\n  7 | export default function App() {\n> 8 |   return <Broken />;`,
    );
    error.loc = { line: 8, column: 9 };
    error.stack = `SyntaxError: x\n    at JSXParserMixin.raise (${dir}/node_modules/@babel/parser/lib/index.js:6397:19)`;
    const info = describeError({ kind: 'compile', error, filename: file }, dir);
    assert.strictEqual(info.heading, 'SyntaxError: Unexpected token');
    assert.strictEqual(info.detail, '', 'the window draws its own excerpt');
    assert.strictEqual(
      info.location.where,
      'app.jsx:8:10',
      'babel counts columns from 0',
    );
    assert.ok(info.excerpt.find((line) => line.at).text.includes('<Broken />'));
    assert.deepStrictEqual(
      info.frames,
      [],
      'the stack is the parser’s, not the app’s',
    );
    assert.strictEqual(info.hidden, 0);
  });
});

test('a compile error with no position keeps the frame it carries as detail', () => {
  withApp((dir, file) => {
    const error = new SyntaxError(
      `${file}: react-x11/refresh: \`createRoot\` is a named import called at module top level.\n  1 | import { createRoot } from 'react-x11';\n> 2 | await createRoot();`,
    );
    error.stack = `SyntaxError: ${error.message}`;
    const info = describeError({ kind: 'compile', error, filename: file }, dir);
    assert.strictEqual(
      info.heading,
      'SyntaxError: react-x11/refresh: `createRoot` is a named import called at module top level.',
    );
    assert.match(info.detail, /^ {2}1 \| import \{ createRoot \}/);
    assert.strictEqual(info.location, null);
  });
});

test('a component that returns a bare string is pointed at by its declaration', async () => {
  // Nothing of the app's is on this error's stack: the component has
  // returned before React makes the text the renderer refuses, so the
  // window has no frame to open. The renderer tags the throw with the
  // component, and the window opens where it is declared.
  // resolved: macOS's tmpdir is a symlink, and V8 names the real path
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'react-x11-errwin-')));
  const file = join(dir, 'bare.mjs');
  writeFileSync(
    file,
    [
      '// a line above, so the answer is not line 1 by accident',
      '',
      'export default function Bare() {',
      "  return 'foobar';",
      '}',
    ].join('\n'),
  );
  try {
    const { default: Bare } = await import(pathToFileURL(file).href);
    let failure = null;
    const root = await createRoot({
      app: createMockApp(),
      onUncaughtError(error, info) {
        failure = { error, componentStack: info?.componentStack };
      },
    });
    root.render(React.createElement(Bare));
    await new Promise((resolve) => setImmediate(resolve));
    root.unmount();

    assert.ok(failure, 'the bare string was refused');
    assert.match(failure.error.message, /raw text "foobar"/);
    // the tag is invisible to anything that prints or compares the error
    assert.deepStrictEqual(Object.keys(failure.error), []);

    const info = describeError({ kind: 'render', ...failure }, dir);
    assert.deepStrictEqual(info.frames, []);
    assert.strictEqual(info.location.file, file);
    assert.strictEqual(info.location.line, 3);
    assert.strictEqual(info.location.where.split(':')[0], 'bare.mjs');
    assert.ok(info.excerpt.find((l) => l.at).text.includes('function Bare'));

    // The same throw on a reload under --devtools: the one frame left is
    // react-devtools-core's wrapper around scheduleRefresh. The component
    // still wins over another package's line.
    const reloaded = new Error(failure.error.message);
    reloaded.stack = [
      `Error: ${failure.error.message}`,
      `    at renderer.scheduleRefresh (${join(dir, 'node_modules', 'react-devtools-core', 'dist', 'backend.js')}:8212:32)`,
    ].join('\n');
    const tag = Symbol.for('react-x11.renderedBy');
    Object.defineProperty(reloaded, tag, { value: failure.error[tag] });
    const again = describeError(
      { kind: 'render', error: reloaded, componentStack: '' },
      dir,
    );
    assert.strictEqual(again.location.file, file);
    assert.strictEqual(again.location.line, 3);
    assert.strictEqual(again.frames.length, 1, 'the frame is still listed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a click anywhere on a token of the excerpt opens the editor at its start, on a 2x display', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'react-x11-errwin-')));
  const file = join(dir, 'clicked.mjs');
  const source = [
    "import React from 'react';",
    '',
    'export default function Clicked() {',
    "  throw new Error('boom');",
    '}',
  ];
  writeFileSync(file, source.join('\n'));
  const error = new Error('boom');
  error.stack = `Error: boom\n    at Clicked (${pathToFileURL(file)}:4:9)`;
  const opened = [];
  const fontDir = join(
    dirname(createRequire(import.meta.url).resolve('katex/package.json')),
    'dist',
    'fonts',
  );
  try {
    const { getByText } = await renderX11(
      h(ErrorWindow, {
        failure: { kind: 'render', error, componentStack: '' },
        title: 'error',
        openSource: (target) => opened.push(target),
      }),
      {
        wrap: false,
        // ev.x is logical and textIndexAt device pixels: at 1x the two agree,
        // and a click reading the wrong one still passes
        scale: 2,
        fonts: {
          'sans-serif': join(fontDir, 'KaTeX_Main-Regular.ttf'),
          monospace: join(fontDir, 'KaTeX_Typewriter-Regular.ttf'),
        },
      },
    );
    const line = getByText(source[2]);
    // the excerpt's line is coloured: `export` and `default` are spans of
    // one paragraph, so the paragraph is still one text
    assert.strictEqual(line.textContent(), source[2]);
    const centre = line.abs.x + line.abs.width / 2;
    // the right half of a character: the nearest boundary is the next one
    const clickOn = async (index) => {
      const left = line.textCaretRect(index).x;
      const right = line.textCaretRect(index + 1).x;
      await userEvent.click(line, {
        dx: left + 0.75 * (right - left) - centre,
      });
    };
    const start = (token) => source[2].indexOf(token);
    await clickOn(start('default') + 3); // the `a` of `default`
    await clickOn(start('default') + 6); // its last letter
    await clickOn(start('Clicked') + 2);
    await clickOn(start('export'));
    assert.deepStrictEqual(
      opened.map(({ file: f, line: l, column }) => [f, l, column]),
      [
        [file, 3, start('default') + 1],
        [file, 3, start('default') + 1],
        [file, 3, start('Clicked') + 1],
        [file, 3, 1],
      ],
    );
  } finally {
    await cleanup();
    rmSync(dir, { recursive: true, force: true });
  }
});
