// `react-x11 dev <file>` (src/cli/). The sessions run the command for real in
// a child process — test/fixtures/dev/driver.mjs, which is the bin with the
// mock app where the display would be — write the app's files into a scratch
// directory, edit them while it runs, and read what came out: the command's
// own `DEV` lines, and a RENDER line from the app's effect carrying its
// useState id, its code version and the tree it is mounted in. The options
// around a session, and the pieces a session cannot reach, are in
// test/cli-dev-options.test.js; test/helpers/dev-session.js is the harness
// both run, and says why there are two files.
import { test } from 'node:test';
import assert from 'node:assert';
import {
  skip,
  OWN_WINDOW,
  THROWS,
  RENDER,
  DEV_WINDOW,
  WINDOWS,
  ERROR_WINDOW,
  APP_WINDOW,
  EMPTY_WINDOW,
  FORGOT_RETURN,
  component,
  devSession,
} from './helpers/dev-session.js';

test(
  'one file, no <window>: shown in a window of its own, and saving it reloads in place',
  { skip },
  async () => {
    const s = devSession({ 'app.jsx': component() });
    try {
      const first = await s.next(RENDER('v1'), 'the first render');
      assert.strictEqual(first[2], DEV_WINDOW);
      assert.match(s.stdout, /DEV app\.jsx renders no <window>/);
      // on by default under dev
      assert.match(s.stdout, /click-to-component enabled/);
      // the render that found no window committed nothing: one mount
      assert.strictEqual(s.stdout.match(/RENDER /g).length, 1);

      await s.write('app.jsx', component({ version: 'v2' }));
      const second = await s.next(RENDER('v2'), 'the hot re-render');
      assert.strictEqual(second[1], first[1], 'useState survives the reload');
      assert.strictEqual(second[2], DEV_WINDOW);
      await s.next(/DEV reloaded app\.jsx\n/, 'the reload line');
      assert.strictEqual(s.stderr, '');
    } finally {
      s.stop();
    }
  },
);

test(
  'a tree with its own <window> is mounted as it is, and sees its own argv',
  { skip },
  async () => {
    const s = devSession(
      {
        'app.jsx': component({
          body: OWN_WINDOW,
          head: 'console.log(`ARGV ${JSON.stringify(process.argv.slice(1))}`);',
        }),
      },
      'app.jsx',
      ['--size', 'large'],
    );
    try {
      const first = await s.next(RENDER('v1'), 'the first render');
      assert.strictEqual(first[2], 'window(mine)[box]');
      await s.next(/READY/);
      assert.doesNotMatch(s.stdout, /renders no <window>/);
      // what `node app.jsx --size large` would have handed it
      const [, argv] = s.stdout.match(/ARGV (.*)\n/);
      assert.deepStrictEqual(JSON.parse(argv).slice(1), ['--size', 'large']);
      assert.match(JSON.parse(argv)[0], /app\.jsx$/);
    } finally {
      s.stop();
    }
  },
);

test(
  'the window is decided again on every reload, both ways',
  { skip },
  async () => {
    const s = devSession({ 'app.jsx': component() });
    try {
      assert.strictEqual((await s.next(RENDER('v1')))[2], DEV_WINDOW);

      // gains a <window>: the dev window goes, rather than holding it nested
      await s.write('app.jsx', component({ version: 'v2', body: OWN_WINDOW }));
      await s.next(/DEV app\.jsx renders its own <window> now/);
      const own = await s.next(/RENDER (\w+) v2 (window\(mine\)\[box\])\n/);
      assert.ok(own, 'mounted in its own window alone');

      // loses it again: back into one
      await s.write('app.jsx', component({ version: 'v3' }));
      await s.next(/DEV app\.jsx renders no <window>/);
      assert.strictEqual((await s.next(RENDER('v3')))[2], DEV_WINDOW);
    } finally {
      s.stop();
    }
  },
);

test(
  'a render that throws is shown in a window, and the save that fixes it brings the app back',
  { skip },
  async () => {
    const s = devSession({ 'app.jsx': component() });
    try {
      await s.next(RENDER('v1'));
      await s.write('app.jsx', component({ version: 'v2', body: THROWS }));
      await s.next(/DEV thrown rendering App\. Fix it and save/);
      // the app's tree is down, and the error window stands in for it
      await s.next(WINDOWS(ERROR_WINDOW), 'the error window alone');
      // with no window of the app's left to belong to, it stands alone
      assert.ok(
        s.stdout
          .trimEnd()
          .split('\n')
          .filter((l) => l.startsWith('OWNERS '))
          .at(-1) === 'OWNERS []',
        s.stdout,
      );
      assert.match(s.stderr, /Error: boom/);

      await s.write('app.jsx', component({ version: 'v3' }));
      assert.strictEqual((await s.next(RENDER('v3')))[2], DEV_WINDOW);
      await s.next(WINDOWS(APP_WINDOW), 'the app back, the error window gone');
      // tried once per save: the reload that threw does not retry it
      assert.strictEqual(s.stdout.match(/DEV thrown rendering/g).length, 1);
      assert.strictEqual(s.stderr.match(/Error: boom/g).length, 1);
    } finally {
      s.stop();
    }
  },
);

test(
  'a first render that throws opens the error window, and a save mounts the app',
  { skip },
  async () => {
    const s = devSession({ 'app.jsx': component({ body: THROWS }) });
    try {
      await s.next(WINDOWS(ERROR_WINDOW), 'the error window');
      await s.write('app.jsx', component({ version: 'v2' }));
      assert.strictEqual((await s.next(RENDER('v2')))[2], DEV_WINDOW);
      await s.next(WINDOWS(APP_WINDOW));
    } finally {
      s.stop();
    }
  },
);

test(
  'an app that renders nothing is told why in a window, and the save that fixes it replaces it',
  { skip },
  async () => {
    const s = devSession({ 'app.jsx': FORGOT_RETURN });
    try {
      await s.next(
        /DEV App has JSX in it but no `return`, so it returns `undefined`\..* \(app\.jsx:3:\d+\)/,
        'the reason, and where App is',
      );
      await s.next(WINDOWS(EMPTY_WINDOW), 'the empty window');
      await s.write('app.jsx', component({ version: 'v2' }));
      // in the dev window, the empty one beside it until the next check —
      // which stayed up through the render that found no window: it is in
      // a root of dev's own, which that render's failure did not take down
      assert.ok((await s.next(RENDER('v2')))[2].includes(DEV_WINDOW));
      await s.next(WINDOWS(APP_WINDOW), 'the app, the empty window gone');
      assert.strictEqual(s.stderr, '');
    } finally {
      s.stop();
    }
  },
);

test(
  'an app that renders once something loads is given the grace, and one that takes longer loses the window as it renders',
  { skip },
  async () => {
    const later = (ms) =>
      component({
        head: 'const after = (ms, f) => setTimeout(f, ms);',
        body: 'shown ? <box style={{ width: 60, height: 24 }} /> : null',
      }).replace(
        'React.useEffect(() => {',
        `const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    after(${ms}, () => setShown(true));
  }, []);
  React.useEffect(() => {`,
      );
    // inside the grace: never said to render nothing
    const quick = devSession({ 'app.jsx': later(20) });
    try {
      await quick.next(WINDOWS(APP_WINDOW), 'the app, in the dev window');
      await new Promise((resolve) => setTimeout(resolve, 400));
      assert.doesNotMatch(quick.stdout, /nothing rendered/);
    } finally {
      quick.stop();
    }
    // past it: the window comes, and goes once the app renders
    const slow = devSession({ 'app.jsx': later(800) });
    try {
      await slow.next(WINDOWS(EMPTY_WINDOW), 'the empty window');
      await slow.next(WINDOWS(APP_WINDOW), 'replaced by the app');
    } finally {
      slow.stop();
    }
  },
);

test(
  'a save that does not compile is shown beside the running app, which keeps its state',
  { skip },
  async () => {
    const s = devSession({ 'app.jsx': component() });
    try {
      const first = await s.next(RENDER('v1'));
      await s.write(
        'app.jsx',
        component({ version: 'v2' }).replace('return', 'return <'),
      );
      await s.next(
        WINDOWS(APP_WINDOW, ERROR_WINDOW),
        'the error window beside the app',
      );
      // and it is the app's window's dialog (test/cli-errorwindow.test.js)
      assert.ok(
        s.stdout.includes(
          `OWNERS ${JSON.stringify([[ERROR_WINDOW, APP_WINDOW]])}\n`,
        ),
        s.stdout,
      );
      // The terminal gets where and what, and babel's frame — not the
      // parser's stack and the error's fields, which the window has no use
      // for either.
      await s.nextErr(
        /react-x11 dev: app\.jsx:\d+:\d+ SyntaxError: [^\n]+\n\n[^\n]*\|/,
        'the brief compile error',
      );
      assert.doesNotMatch(
        s.stderr,
        /\bat \w+Mixin\.|BABEL_PARSE_ERROR|reasonCode/,
      );

      await s.write('app.jsx', component({ version: 'v3' }));
      // gone once the file compiles, before the reload renders it
      await s.next(WINDOWS(APP_WINDOW), 'the error window gone');
      const fixed = await s.next(RENDER('v3'));
      assert.strictEqual(fixed[1], first[1], 'the app was never unmounted');
    } finally {
      s.stop();
    }
  },
);

test(
  'a file that mounts its own root runs as it is, and what it imports reloads',
  { skip },
  async () => {
    const main = `import React from 'react';
import ReactX11 from '../../../src/index.js';
import * as Mock from '../../../src/testing/mock-app.js';
import App from './app.jsx';

globalThis.devApp = Mock.createMockApp();
const root = await ReactX11.createRoot({ app: globalThis.devApp });
root.render(<App />);
`;
    const s = devSession(
      { 'main.jsx': main, 'app.jsx': component({ body: OWN_WINDOW }) },
      'main.jsx',
    );
    try {
      const first = await s.next(RENDER('v1'));
      assert.strictEqual(first[2], 'window(mine)[box]', 'one window, its own');
      await s.next(/DEV main\.jsx mounted a root of its own/);
      await s.next(/READY/);
      assert.doesNotMatch(s.stdout, /opens another window/);

      await s.write('app.jsx', component({ version: 'v2', body: OWN_WINDOW }));
      const second = await s.next(RENDER('v2'));
      assert.strictEqual(second[1], first[1]);
      assert.strictEqual(second[2], 'window(mine)[box]');
    } finally {
      s.stop();
    }
  },
);

test(
  'a file that mounts itself and exports its component is told every save opens a window',
  { skip },
  async () => {
    const app = component({
      body: OWN_WINDOW,
      head: `import ReactX11 from '../../../src/index.js';
import * as Mock from '../../../src/testing/mock-app.js';`,
    }).concat(`
globalThis.devApp = Mock.createMockApp();
const root = await ReactX11.createRoot({ app: globalThis.devApp });
root.render(<App />);
`);
    const s = devSession({ 'app.jsx': app });
    try {
      await s.next(/DEV app\.jsx mounted a root of its own/);
      await s.next(
        /DEV app\.jsx also exports only components[^\n]*another window/,
      );
    } finally {
      s.stop();
    }
  },
);

test(
  'a module that cannot reload in place says why, before the first save is wasted',
  { skip },
  async () => {
    const s = devSession({
      'app.jsx': component({
        declaration: 'export default function ()',
        head: 'export const answer = 42;',
      }),
    });
    try {
      const [line] = await s.next(
        /DEV saving app\.jsx will not reload it[^\n]*/,
      );
      assert.match(line, /default export is not a component/);
      assert.match(line, /answer is not/);
      // and it still runs
      await s.next(RENDER('v1'));
    } finally {
      s.stop();
    }
  },
);
