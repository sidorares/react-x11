// StrictMode on the root (src/Reconciler.js, `resolveStrictMode`): the
// `strictMode` option over REACT_X11_STRICT_MODE over off, set on the root
// fiber so that the app's own top component is strict — which is what React
// DevTools reads for its "not running in StrictMode" mark — and the library's
// own effects through the set up, clean up, set up again it plays on mount.
// `react-x11 dev`'s half, on by default and `--no-strict`, is in
// test/cli-dev-options.test.js; Select's and the launcher's are beside their own
// tests.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {
  createRoot,
  useBadge,
  useLauncherMenu,
  useTray,
} from '../src/index.js';
import { createMockApp } from '../src/testing/mock-app.js';

const h = React.createElement;
const tick = () => new Promise((resolve) => setImmediate(resolve));

// React's StrictLegacyMode bit (ReactTypeOfMode), the one DevTools tests.
const STRICT_LEGACY_MODE = 0b1000;

const saved = process.env.REACT_X11_STRICT_MODE;
afterEach(() => {
  if (saved === undefined) delete process.env.REACT_X11_STRICT_MODE;
  else process.env.REACT_X11_STRICT_MODE = saved;
});

/** Mount `<App>` in a window; what its effect saw, and its fiber's mode. */
async function mountProbe(rootOptions, env) {
  if (env === undefined) delete process.env.REACT_X11_STRICT_MODE;
  else process.env.REACT_X11_STRICT_MODE = env;
  const app = createMockApp();
  const root = await createRoot({ app, ...rootOptions });
  const log = [];
  let fiber = null;
  function App() {
    log.push('render');
    React.useEffect(() => {
      log.push('up');
      return () => log.push('down');
    }, []);
    return h('window', { title: 'probe' }, h('box'));
  }
  root.render(h(App));
  await tick();
  for (let f = app._rootChildren[0]._reactFiber; f; f = f.return) {
    if (f.type === App) fiber = f;
  }
  await root.unmount();
  return {
    log: log.join(','),
    strict: (fiber.mode & STRICT_LEGACY_MODE) !== 0,
    windows: app.windows.length,
  };
}

const STRICT = 'render,render,up,down,up,down';
const PLAIN = 'render,up,down';

test('off by default, as a React root is', async () => {
  const probe = await mountProbe({}, undefined);
  assert.equal(probe.log, PLAIN);
  assert.equal(probe.strict, false);
});

test('strictMode: true makes the top component itself strict, and runs its effects twice on mount', async () => {
  const probe = await mountProbe({ strictMode: true }, undefined);
  assert.equal(probe.strict, true, 'what DevTools reads');
  assert.equal(probe.log, STRICT);
  assert.equal(probe.windows, 1, 'a render twice is still one X window');
});

test('REACT_X11_STRICT_MODE fills in an unset option, and the option wins over it', async () => {
  assert.equal((await mountProbe({}, '1')).strict, true);
  assert.equal((await mountProbe({}, '0')).strict, false);
  assert.equal((await mountProbe({}, '')).strict, false);
  assert.equal((await mountProbe({ strictMode: false }, '1')).log, PLAIN);
  assert.equal((await mountProbe({ strictMode: true }, '0')).log, STRICT);
});

test('a <StrictMode> element is not the same: its effects are not run twice on mount', async () => {
  // The root's provider sits above the element and is the placed fiber, and
  // React replays effects only below a placed fiber that is itself strict —
  // which is why the option is on the root rather than an element dev adds.
  const app = createMockApp();
  const root = await createRoot({ app });
  const log = [];
  function Inner() {
    React.useEffect(() => {
      log.push('up');
      return () => log.push('down');
    }, []);
    return h('window', null);
  }
  root.render(h(React.StrictMode, null, h(Inner)));
  await tick();
  await root.unmount();
  assert.deepEqual(log, ['up', 'down']);
});

test('createRoot({ strictMode }) takes a boolean, and says so before anything starts', async () => {
  await assert.rejects(
    createRoot({ app: createMockApp(), strictMode: 'yes' }),
    /createRoot\(\{ strictMode \}\) takes true or false, not 'yes'/,
  );
});

// --------------------------------------------- the library's own effects

test('useTray under StrictMode: one item up while mounted, none after', async () => {
  const app = createMockApp();
  const items = [];
  app.createStatusItem = (options) => {
    const item = {
      options,
      removed: false,
      update(next) {
        this.options = next;
      },
      remove() {
        this.removed = true;
      },
    };
    items.push(item);
    return item;
  };
  const root = await createRoot({ app, strictMode: true });
  function Tray({ title }) {
    useTray({ icon: 'circle.fill', title });
    return h('window', null);
  }
  root.render(h(Tray, { title: 'one' }));
  await tick();
  const live = () => items.filter((i) => !i.removed);
  assert.equal(live().length, 1);
  root.render(h(Tray, { title: 'two' }));
  await tick();
  assert.equal(
    live()[0].options.title,
    'two',
    'the live one is the one patched',
  );
  await root.unmount();
  assert.equal(live().length, 0);
});

test('useBadge and useLauncherMenu under StrictMode: shown once mounted, gone after', async () => {
  const app = createMockApp();
  const badges = [];
  const menus = [];
  app.setDockBadge = (label) => badges.push(label);
  app.setLauncherMenu = (items) => menus.push(items);
  const root = await createRoot({ app, strictMode: true });
  const items = [{ label: 'New Window' }];
  function Launcher() {
    useBadge(5);
    useLauncherMenu(items);
    return h('window', null);
  }
  root.render(h(Launcher));
  await tick();
  assert.equal(badges.at(-1), '5');
  assert.equal(menus.at(-1), items);
  await root.unmount();
  await tick();
  assert.equal(badges.at(-1), null);
  assert.equal(menus.at(-1), null);
});
