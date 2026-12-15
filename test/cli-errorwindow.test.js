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
import { createTransformer } from '../src/refresh/loader.js';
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

test('a coloured compile error reaches the window without its escape codes', () => {
  withApp((dir, file) => {
    // babel's frame as a colour terminal gets it, and no position: the
    // frame is all the window has to show
    const error = new SyntaxError(
      `${file}: \x1b[1mUnexpected\x1b[22m token\n` +
        `\x1b[0m \x1b[90m 7 |\x1b[39m \x1b[36mexport\x1b[39m \x1b[36mdefault\x1b[39m\n` +
        `\x1b[31m\x1b[1m>\x1b[22m\x1b[39m\x1b[90m 8 |\x1b[39m   \x1b[36mreturn\x1b[39m\x1b[0m`,
    );
    const info = describeError({ kind: 'compile', error, filename: file }, dir);
    assert.strictEqual(info.heading, 'SyntaxError: Unexpected token');
    assert.strictEqual(info.detail, '  7 | export default\n> 8 |   return');
  });
});

// The rehearsal's error, end to end: a save with a top-level call of a named
// import, compiled by the hot loader in a terminal that takes colour, shown
// in the window.
test('a top-level named-import call opens on the call, with no escape codes anywhere in the window', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'react-x11-errwin-')));
  const file = join(dir, 'Counter.tsx');
  const source = [
    "import React from 'react';",
    "import { registerApplication } from 'react-x11';",
    '',
    'type Props = { start: number };',
    'const hello = <text>hi</text>;',
    '',
    "await registerApplication({ appId: 'com.example.X' });",
    '',
    'export default function Counter({ start }: Props) {',
    '  return hello;',
    '}',
  ];
  writeFileSync(file, source.join('\n'));
  const forced = process.env.FORCE_COLOR;
  process.env.FORCE_COLOR = '1';
  let error;
  try {
    const t = await createTransformer();
    assert.throws(
      () => t.transform(source.join('\n'), file),
      (err) => ((error = err), true),
    );
  } finally {
    if (forced === undefined) delete process.env.FORCE_COLOR;
    else process.env.FORCE_COLOR = forced;
  }
  // the premise: babel coloured its frame, as it does for `dev` in a terminal
  assert.ok(error.message.includes('\x1b['), 'babel coloured its frame');

  const fontDir = join(
    dirname(createRequire(import.meta.url).resolve('katex/package.json')),
    'dist',
    'fonts',
  );
  const opened = [];
  try {
    const failure = { kind: 'compile', error, filename: file };
    const info = describeError(failure, dir);
    assert.doesNotMatch(JSON.stringify(info), /\\u001b/);
    assert.match(
      info.heading,
      /^SyntaxError: react-x11\/refresh: `registerApplication`/,
    );
    assert.strictEqual(
      info.heading,
      'SyntaxError: react-x11/refresh: `registerApplication` is a named import called at module top level inside a hot module.',
      'what is wrong, in a sentence',
    );
    assert.match(
      info.hint,
      /^Named imports here become live bindings.*`import \* as ReactX11 from 'react-x11'`/,
      'and what to do about it, as the hint',
    );
    assert.strictEqual(info.detail, '', 'the window draws its own excerpt');
    assert.strictEqual(info.location.where, 'Counter.tsx:7:7');
    assert.strictEqual(
      info.excerpt.find((line) => line.at).text,
      source[6],
      'the line of the source, past the types and the JSX',
    );

    const { getByText, queryAllByText } = await renderX11(
      h(ErrorWindow, {
        failure,
        title: 'Counter.tsx — error',
        openSource: (target) => opened.push(target),
      }),
      {
        wrap: false,
        fonts: {
          'sans-serif': join(fontDir, 'KaTeX_Main-Regular.ttf'),
          monospace: join(fontDir, 'KaTeX_Typewriter-Regular.ttf'),
        },
      },
    );
    assert.deepStrictEqual(
      // ESC, or the symbol a font draws for it
      // eslint-disable-next-line no-control-regex
      queryAllByText(/[\x1b\u241b]/).map((node) => node.textContent()),
      [],
    );
    // the caret stands under the call, and a click on the call opens it
    const code = getByText(source[6]);
    const caret = getByText(/^ *\^$/);
    const under = caret.textCaretRect(caret.textContent().length - 1).x;
    const target = code.textCaretRect(
      source[6].indexOf('registerApplication'),
    ).x;
    assert.ok(
      Math.abs(under - target) < 0.5,
      `the caret at ${under}, the call at ${target}`,
    );
    const left = code.textCaretRect(
      source[6].indexOf('registerApplication') + 3,
    ).x;
    await userEvent.click(code, {
      dx: left + 2 - (code.abs.x + code.abs.width / 2),
    });
    assert.deepStrictEqual(
      opened.map(({ line, column }) => [line, column]),
      [[7, source[6].indexOf('registerApplication') + 1]],
    );
  } finally {
    await cleanup();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a component that returns a bare string is pointed at by its return', async () => {
  // Nothing of the app's is on this error's stack: the component has
  // returned before React makes the text the renderer refuses, so the
  // window has no frame to open. The renderer tags the throw with the
  // component, and the window opens its one return.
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
    assert.strictEqual(info.location.line, 4);
    assert.strictEqual(info.location.column, 3, 'at `return`');
    assert.strictEqual(info.location.where, 'bare.mjs:4:3');
    assert.ok(info.excerpt.find((l) => l.at).text.includes("return 'foobar'"));

    // The same throw on a reload under --devtools: the one frame left is
    // react-devtools-core's wrapper around scheduleRefresh, which is
    // tooling — never shown, never opened.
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
    assert.strictEqual(again.location.where, 'bare.mjs:4:3');
    assert.deepStrictEqual(again.frames, []);
    assert.strictEqual(again.hidden, 1);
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

test('the caret stands under the column, past a tab', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'react-x11-errwin-')));
  const file = join(dir, 'caret.mjs');
  // a tab, which the excerpt shows as two spaces and V8 counts as one
  const thrown = "\tthrow new Error('boom');";
  writeFileSync(file, ['function Caret() {', thrown, '}'].join('\n'));
  const error = new Error('boom');
  error.stack = `Error: boom\n    at Caret (${pathToFileURL(file)}:2:8)`;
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
        openSource: () => {},
      }),
      {
        wrap: false,
        fonts: {
          'sans-serif': join(fontDir, 'KaTeX_Main-Regular.ttf'),
          monospace: join(fontDir, 'KaTeX_Typewriter-Regular.ttf'),
        },
      },
    );
    const code = getByText("  throw new Error('boom');");
    const caret = getByText(/^ *\^$/);
    const shown = code.textContent();
    const under = caret.textCaretRect(caret.textContent().length - 1).x;
    // column 8 is the `n` of `new`, two spaces and `throw ` into the line
    const target = code.textCaretRect(shown.indexOf('new')).x;
    assert.ok(
      Math.abs(under - target) < 0.5,
      `the caret at ${under}, the column at ${target}`,
    );
  } finally {
    await cleanup();
    rmSync(dir, { recursive: true, force: true });
  }
});

// React's own errors about what a component returned: none has a frame of
// the app's above React's, and none names more than the component. `dev`
// tags each with the component its stack names (src/cli/dev.js), and the
// window opens that component's return and says what to write instead.
const RETURNS = [
  // [the component's body, React's message, the hint]
  [
    'return {};',
    /^Objects are not valid as a React child \(found: object with keys \{\}\)/,
    /^Returns rendered an object with keys \{\} where React wants something to draw.*\{\{ … \}\}` in JSX is an object/,
  ],
  [
    'return new Date(0);',
    /found: \[object Date\]/,
    /^Returns rendered a Date where React wants/,
  ],
  [
    'return Promise.resolve(null);',
    /async Client Component/,
    /^Returns returned a Promise: it is an async function/,
  ],
  [
    'return React.createElement(Missing);',
    /^Element type is invalid/,
    /^Returns renders an element whose type is not a component: check the import/,
  ],
];

for (const [body, message, hint] of RETURNS) {
  test(`React's error for \`${body}\` opens the return and says what to write`, async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'react-x11-errwin-')));
    const file = join(dir, 'returns.mjs');
    writeFileSync(
      file,
      [
        'const React = globalThis.__errwinReact, Missing = undefined;',
        '',
        'export default function Returns() {',
        '  const unused = 1;',
        `  ${body}`,
        '}',
      ].join('\n'),
    );
    globalThis.__errwinReact = React;
    try {
      const { default: Returns } = await import(pathToFileURL(file).href);
      let failure = null;
      const root = await createRoot({
        app: createMockApp(),
        onUncaughtError(error, info) {
          failure ??= { error, componentStack: info?.componentStack };
        },
      });
      root.render(h(Returns));
      await new Promise((resolve) => setTimeout(resolve, 20));
      root.unmount();
      assert.ok(failure, 'React refused it');
      assert.match(failure.error.message, message);

      const untagged = describeError({ kind: 'render', ...failure }, dir);
      assert.deepStrictEqual(untagged.components, ['Returns']);
      assert.match(untagged.hint, hint);
      // nothing of React's or of react-x11's is offered to open
      assert.ok(
        untagged.frames.every((frame) => !frame.file.startsWith(SRC)),
        untagged.frames.map((frame) => frame.where).join('\n'),
      );

      // what dev does with the component the stack names
      Object.defineProperty(failure.error, Symbol.for('react-x11.renderedBy'), {
        value: Returns,
        configurable: true,
      });
      const info = describeError({ kind: 'render', ...failure }, dir);
      assert.strictEqual(info.location.where, 'returns.mjs:5:3');
      assert.ok(info.excerpt.find((line) => line.at).text.includes(body));
    } finally {
      delete globalThis.__errwinReact;
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("an app's frame above React's work loop wins over one below it, which only called React", () => {
  withApp((dir, file) => {
    const error = new Error('boom');
    error.stack = [
      'Error: boom',
      `    at reconcileChildFibersImpl (${join(dir, 'node_modules/react-reconciler/cjs/react-reconciler.development.js')}:4837:11)`,
      `    at main (${file}:8:3)`,
    ].join('\n');
    const caller = describeError({ kind: 'render', error }, dir);
    // the caller is still the best line there is, and still listed
    assert.strictEqual(caller.location.where, 'app.jsx:8:3');

    // a frame of the app's above the work loop wins over a caller below it
    error.stack = [
      'Error: boom',
      `    at Broken (${file}:4:9)`,
      `    at renderWithHooks (${join(dir, 'node_modules/react-reconciler/cjs/react-reconciler.development.js')}:100:1)`,
      `    at main (${file}:8:3)`,
    ].join('\n');
    assert.strictEqual(
      describeError({ kind: 'render', error }, dir).location.where,
      'app.jsx:4:9',
    );
  });
});

test("beside the app's window, the error window is its dialog and takes no focus as it maps", async () => {
  const app = createMockApp();
  const root = await createRoot({ app, desktop: false });
  const failure = {
    kind: 'compile',
    error: new SyntaxError('Unexpected token'),
    filename: '/tmp/Counter.tsx',
  };
  const appWindow = h('window', { key: 'app', title: 'app', width: 200 });
  root.render(h(React.Fragment, null, appWindow));
  const owner = app._rootChildren[0];
  root.render(
    h(
      React.Fragment,
      null,
      appWindow,
      h(ErrorWindow, {
        key: 'error',
        failure,
        title: 'Counter.tsx — error',
        owner,
      }),
    ),
  );
  const wnd = app.windows[1];
  const names = () => wnd.calls.map(([name, ...args]) => [name, ...args]);
  // created hidden, until the property that says "do not focus" is out
  assert.ok(!names().some(([name]) => name === 'map'), 'not mapped yet');
  assert.strictEqual(wnd.attributes.windowType, 'dialog');
  assert.deepStrictEqual(wnd.transientFor, owner.window.id);
  const states = names()
    .filter(([name, , action]) => name === 'setWmState' && action === 'add')
    .map(([, state]) => state);
  assert.deepStrictEqual(states.sort(), ['skip_pager', 'skip_taskbar']);
  await new Promise((resolve) => setImmediate(resolve));
  const userTime = names().findIndex(
    ([name, prop, value]) =>
      name === 'setProperty' &&
      prop === '_NET_WM_USER_TIME' &&
      value.length === 1 &&
      value[0] === 0,
  );
  const map = names().findIndex(([name]) => name === 'map');
  assert.ok(userTime !== -1 && map > userTime, JSON.stringify(names()));
  await root.unmount();
});

test('with no window of the app to belong to, the error window stands alone', async () => {
  const app = createMockApp();
  const root = await createRoot({ app, desktop: false });
  root.render(
    h(ErrorWindow, {
      failure: { kind: 'render', error: new Error('boom') },
      title: 'app.jsx — error',
    }),
  );
  const [wnd] = app.windows;
  assert.strictEqual(wnd.attributes.windowType, undefined);
  assert.strictEqual(wnd.transientFor, undefined);
  assert.ok(
    wnd.calls.some(([name]) => name === 'map'),
    'mapped at once',
  );
  assert.ok(
    !wnd.calls.some(
      ([name, prop]) => name === 'setProperty' && prop === '_NET_WM_USER_TIME',
    ),
  );
  await root.unmount();
});
