// What `react-x11 dev` says when the app renders nothing (src/cli/emptywindow.js):
// which component, where it is declared, the likely reason, and the links the
// window offers. test/cli-dev.test.js sees the window come and go in a session;
// this is what is in it.
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import {
  describeEmpty,
  EmptyWindow,
  GETTING_STARTED,
  reasonOf,
} from '../src/cli/emptywindow.js';
import { AppProvider } from '../src/appcontext.js';
import { cleanup, renderX11, userEvent } from '../src/testing/index.js';

const h = React.createElement;

/** Imports `source` as a module of its own, in a directory removed after. */
async function withModule(source, run) {
  // resolved: macOS's tmpdir is a symlink, and V8 names the real path
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'react-x11-empty-')));
  const file = join(dir, 'app.mjs');
  writeFileSync(file, source);
  try {
    await run(await import(pathToFileURL(file).href), file, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// A module in a temporary directory cannot import react; compiled JSX only
// has to call something named createElement.
const FORGOT_RETURN = [
  'const React = { createElement: () => null };',
  '',
  'export default function App() {',
  "  React.createElement('text', null, 'hi');",
  '}',
  '',
  'export const after = 1;',
].join('\n');

test('a body with JSX and no return: named, located, and the reason is the missing return', async () => {
  await withModule(FORGOT_RETURN, async ({ default: App }, file, dir) => {
    const info = describeEmpty(App, dir);
    assert.strictEqual(info.name, 'App');
    assert.strictEqual(info.missingReturn, true);
    assert.strictEqual(info.hasJsx, true);
    assert.strictEqual(info.location.file, file);
    assert.strictEqual(info.location.line, 3);
    assert.strictEqual(info.location.where.split(':')[0], 'app.mjs');
    // the declaration down to its closing brace, and no line marked as an
    // error
    assert.deepStrictEqual(
      info.excerpt.map(({ number, at }) => [number, at]),
      [
        [3, false],
        [4, false],
        [5, false],
      ],
    );
    assert.match(reasonOf(info), /^App has JSX in it but no `return`/);
  });
});

test('returning null is not a missing return, and an arrow with an expression body has none to miss', async () => {
  await withModule(
    [
      'export default function App() {',
      '  return null;',
      '}',
      'export const Arrow = () => null;',
      'export const Block = () => {',
      '  const x = 1;',
      '};',
    ].join('\n'),
    async ({ default: App, Arrow, Block }) => {
      const app = describeEmpty(App);
      assert.strictEqual(app.missingReturn, false);
      assert.match(reasonOf(app), /^App returned `null` or `undefined`/);
      assert.strictEqual(describeEmpty(Arrow).missingReturn, false);
      const block = describeEmpty(Block);
      assert.strictEqual(block.missingReturn, true);
      assert.strictEqual(block.hasJsx, false);
      assert.match(reasonOf(block), /^Block has no `return`/);
    },
  );
});

test('a memo is described by the function it renders with', async () => {
  await withModule(
    ['export function Inner() {}'].join('\n'),
    async ({ Inner }) => {
      const info = describeEmpty(React.memo(Inner));
      assert.strictEqual(info.name, 'Inner');
      assert.strictEqual(info.location.line, 1);
    },
  );
});

test('the window opens the declaration in the editor and the guide in the browser', async () => {
  const fontDir = join(
    dirname(createRequire(import.meta.url).resolve('katex/package.json')),
    'dist',
    'fonts',
  );
  await withModule(FORGOT_RETURN, async ({ default: App }, file) => {
    const opened = [];
    const links = [];
    try {
      const { getByText, queryByText } = await renderX11(
        h(EmptyWindow, {
          App,
          title: 'nothing',
          devtools: true,
          openSource: (target) => opened.push(target),
          openLink: (url) => links.push(url),
        }),
        {
          wrap: false,
          fonts: {
            'sans-serif': join(fontDir, 'KaTeX_Main-Regular.ttf'),
            monospace: join(fontDir, 'KaTeX_Typewriter-Regular.ttf'),
          },
        },
      );
      getByText('App rendered nothing');
      assert.ok(queryByText(/In React DevTools, App is in the tree/));
      await userEvent.click(getByText(/app\.mjs:3:\d+$/));
      assert.strictEqual(opened.length, 1);
      assert.strictEqual(opened[0].file, file);
      assert.strictEqual(opened[0].line, 3);
      await userEvent.click(getByText('Getting started with react-x11 →'));
      assert.deepStrictEqual(links, [GETTING_STARTED]);
    } finally {
      await cleanup();
    }
  });
});

test('the provider every tree sits in has a name React DevTools shows', () => {
  // React 19 keeps the context on its provider; older versions are the same
  // object
  const context = AppProvider._context ?? AppProvider;
  assert.strictEqual(context.displayName, 'ReactX11App');
});
