// `react-x11 dev <file>` (src/cli/), the second half: the options and what
// surrounds a session — React DevTools, StrictMode, the switches that turn
// things off, TypeScript, and the pieces a session cannot reach (argument
// handling through the real bin, the package-manager guess and the install
// prompt). test/cli-dev.test.js has the reload sessions; the harness both
// run is test/helpers/dev-session.js, which says why there are two files.
import { test } from 'node:test';
import assert from 'node:assert';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import * as nodeModule from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeDevTools } from './helpers/fake-devtools.js';
import {
  DevError,
  ensureToolchain,
  handOverNote,
  installCommand,
  runDev,
  starterSource,
  packageManagerFor,
  reactX11For,
} from '../src/cli/dev.js';
import {
  skip,
  repo,
  version,
  THROWS,
  RENDER,
  WINDOWS,
  ERROR_WINDOW,
  APP_WINDOW,
  EMPTY_WINDOW,
  within,
  component,
  devSession,
  devtoolsNames,
  cli,
} from './helpers/dev-session.js';

test(
  'a wrong return, through reloads under --devtools: each window names the return, never a line of the tooling',
  { skip },
  async () => {
    // Under --devtools a reload runs through react-devtools-core's wrapper
    // around scheduleRefresh, which was the only frame React's own errors
    // left to show.
    const devtools = await fakeDevTools();
    const s = devSession({ 'app.jsx': component() }, 'app.jsx', [], {
      DEV_DEVTOOLS: '1',
      REACT_X11_DEVTOOLS_PORT: String(devtools.port),
    });
    try {
      await s.next(RENDER('v1'), 'the first render');
      await s.write('app.jsx', component({ version: 'v2', body: '{}' }));
      await s.next(
        /DEV thrown rendering App\. App rendered an object with keys \{\} where React wants something to draw/,
        'the hint, in the terminal too',
      );
      const described = JSON.parse(
        (await s.next(/DESCRIBE (\{"heading":"Error: Objects.*)\n/))[1],
      );
      // the return, line 10 of component()'s module
      assert.strictEqual(described.where, 'app.jsx:10:3');
      assert.deepStrictEqual(described.frames, []);
      await s.next(WINDOWS('app.jsx — error'), 'the error window');

      await s.write('app.jsx', component({ version: 'v3', body: '[]' }));
      await s.next(
        /DEV App returns `\[\]` \(line 10\), an empty list/,
        'the return that drew nothing, as the file has it now',
      );
      await s.next(WINDOWS(EMPTY_WINDOW), 'the empty window');

      await s.write('app.jsx', component({ version: 'v4' }));
      await s.next(WINDOWS(APP_WINDOW), 'the app again');
    } finally {
      s.stop();
      await devtools.close();
    }
  },
);

test(
  "dev's error window is not among the app's components in React DevTools",
  { skip },
  async () => {
    const devtools = await fakeDevTools();
    const s = devSession(
      {
        'app.jsx': component({
          body: '<window title="mine"><Inner /></window>',
          head: 'const Inner = () => <box style={{ width: 60, height: 24 }} />;',
        }),
      },
      'app.jsx',
      [],
      { REACT_X11_DEVTOOLS_PORT: String(devtools.port) },
    );
    const settle = () => new Promise((resolve) => setTimeout(resolve, 500));
    try {
      await s.next(RENDER('v1'), 'the first render');
      await devtools.connected;
      await devtools.waitFor('operations');
      // beside the running app, and standing in for it
      await s.write(
        'app.jsx',
        component({ version: 'v2' }).replace('return', 'return <'),
      );
      await s.next(WINDOWS('mine', ERROR_WINDOW), 'the compile error window');
      await settle();
      await s.write('app.jsx', component({ version: 'v3', body: THROWS }));
      await s.next(WINDOWS(ERROR_WINDOW), 'the render error window');
      await settle();

      const names = devtoolsNames(devtools.received);
      // the decoding is right, and the app is listed
      assert.ok(names.has('App') && names.has('Inner'), [...names].join());
      for (const tooling of ['ErrorWindow', 'ExcerptLine']) {
        assert.ok(!names.has(tooling), `${tooling} in ${[...names].join()}`);
      }
    } finally {
      s.stop();
      await devtools.close();
    }
  },
);

test(
  'React DevTools started after the app attaches to it, and saving still reloads',
  { skip },
  async () => {
    const devtools = await fakeDevTools();
    await devtools.close();
    // the port the app will retry, and nothing listening there yet
    const s = devSession({ 'app.jsx': component() }, 'app.jsx', [], {
      REACT_X11_DEVTOOLS_PORT: String(devtools.port),
    });
    let late = null;
    try {
      const first = await s.next(RENDER('v1'), 'the first render');
      await new Promise((resolve) => setTimeout(resolve, 300));
      late = await fakeDevTools({ port: devtools.port });
      assert.strictEqual(
        await within(
          late.connected.then(() => 'connected'),
          10_000,
          'none',
        ),
        'connected',
      );
      await late.waitFor('operations');
      // Refresh patches the hook DevTools installed, not one of its own
      await s.write('app.jsx', component({ version: 'v2' }));
      const second = await s.next(RENDER('v2'), 'the hot re-render');
      assert.strictEqual(second[1], first[1], 'useState survives the reload');
    } finally {
      s.stop();
      await late?.close();
    }
  },
);

test(
  'the app runs under StrictMode, its own top component included; REACT_X11_STRICT_MODE=0 and --no-strict turn it off',
  { skip },
  async () => {
    // An effect StrictMode sets up, cleans up and sets up again as it
    // mounts — in the component dev mounts, which no <StrictMode> of the
    // file's own could reach.
    const app = `import React from 'react';
export default function App() {
  React.useEffect(() => {
    console.log('EFFECT up');
    return () => console.log('EFFECT down');
  }, []);
  return <window title="mine"><box style={{ width: 60, height: 24 }} /></window>;
}
`;
    const effects = async (env) => {
      const s = devSession({ 'app.jsx': app }, 'app.jsx', [], env);
      try {
        await s.next(/READY/, 'the mount');
        await s.next(/WINDOWS \["mine"\]/, 'the window');
        return s.stdout.match(/EFFECT \w+/g);
      } finally {
        s.stop();
      }
    };
    assert.deepStrictEqual(
      await effects({}),
      ['EFFECT up', 'EFFECT down', 'EFFECT up'],
      'on by default',
    );
    assert.deepStrictEqual(
      await effects({ REACT_X11_STRICT_MODE: '0' }),
      ['EFFECT up'],
      'off by the variable',
    );
    assert.deepStrictEqual(
      await effects({ REACT_X11_STRICT_MODE: '1', DEV_NO_STRICT: '1' }),
      ['EFFECT up'],
      'and by the flag, over the variable',
    );
  },
);

test(
  'REACT_X11_CLICK_TO_COMPONENT=0 and REACT_X11_DEVTOOLS=0 turn the two off, an editor named or not',
  { skip },
  async () => {
    const devtools = await fakeDevTools();
    const s = devSession({ 'app.jsx': component() }, 'app.jsx', [], {
      REACT_X11_CLICK_TO_COMPONENT: '0',
      REACT_X11_EDITOR: 'code',
      REACT_X11_DEVTOOLS: '0',
      REACT_X11_DEVTOOLS_PORT: String(devtools.port),
    });
    try {
      // installing it logs before the root is made, so ahead of this
      await s.next(RENDER('v1'), 'the first render');
      assert.doesNotMatch(s.stdout, /click-to-component/);
      assert.strictEqual(
        await within(
          devtools.connected.then(() => 'connected'),
          2500,
          'none',
        ),
        'none',
      );
    } finally {
      s.stop();
      await devtools.close();
    }
  },
);

test(
  'a .tsx file importing a .ts module: types stripped, and saving it reloads in place',
  { skip },
  async () => {
    const s = devSession(
      {
        'size.ts': `export type Size = 'small' | 'large';
export const widthOf = (size: Size): number => (size === 'large' ? 120 : 60);
`,
        'app.tsx': component({
          head: "import { widthOf, type Size } from './size.ts';",
          declaration:
            'export default function App({ size = "small" }: { size?: Size })',
          body: '<box style={{ width: widthOf(size), height: 24 }} />',
        }),
      },
      'app.tsx',
    );
    try {
      const first = await s.next(RENDER('v1'), 'the first render');
      assert.strictEqual(first[2], 'window(app.tsx — react-x11 dev)[box]');
      // compiled, and a boundary: no "will not reload" or "needs a restart"
      assert.doesNotMatch(s.stdout, /restart/);

      await s.write(
        'app.tsx',
        component({
          version: 'v2',
          head: "import { widthOf, type Size } from './size.ts';",
          declaration:
            'export default function App({ size = "large" }: { size?: Size })',
          body: '<box style={{ width: widthOf(size), height: 24 }} />',
        }),
      );
      const second = await s.next(RENDER('v2'), 'the hot re-render');
      assert.strictEqual(second[1], first[1], 'useState survives the reload');
      assert.strictEqual(s.stderr, '');
    } finally {
      s.stop();
    }
  },
);

test(
  '--devtools uses a React DevTools already listening, rather than opening a second',
  { skip },
  async () => {
    const devtools = await fakeDevTools();
    const s = devSession({ 'app.jsx': component() }, 'app.jsx', [], {
      DEV_DEVTOOLS: '1',
      REACT_X11_DEVTOOLS_PORT: String(devtools.port),
    });
    try {
      await s.next(RENDER('v1'), 'the first render');
      assert.match(
        s.stdout,
        new RegExp(
          `DEV React DevTools is already listening on localhost:${devtools.port}; using it\\.`,
        ),
      );
      assert.doesNotMatch(s.stdout, /opening React DevTools/);
      assert.strictEqual(
        await within(
          devtools.connected.then(() => 'connected'),
          10_000,
          'none',
        ),
        'connected',
      );
      await devtools.waitFor('operations');
    } finally {
      s.stop();
      await devtools.close();
    }
  },
);

test('the bin: usage, version and the arguments it refuses', () => {
  const bare = cli([]);
  assert.strictEqual(bare.status, 2);
  assert.match(
    bare.stderr,
    /^Usage: react-x11 dev \[--devtools\] \[--no-strict\] <file>/,
  );

  const help = cli(['dev', '--help']);
  assert.strictEqual(help.status, 0);
  assert.match(help.stdout, /^Usage:/);

  assert.strictEqual(cli(['--version']).stdout, `${version}\n`);

  const unknown = cli(['start', 'app.jsx']);
  assert.strictEqual(unknown.status, 2);
  assert.match(unknown.stderr, /no command "start"/);

  const noFile = cli(['dev']);
  assert.strictEqual(noFile.status, 2);
  assert.match(noFile.stderr, /which file\?/);

  const option = cli(['dev', '--devtools', '--no-strict', '--port', 'app.jsx']);
  assert.strictEqual(option.status, 2);
  assert.match(
    option.stderr,
    /no option --port — options after the file are the app's/,
  );

  const missing = cli(['dev', 'no-such-app.jsx']);
  assert.strictEqual(missing.status, 1);
  // no terminal to ask on: nothing is written, and the error carries the
  // starter the prompt would have
  assert.match(
    missing.stderr,
    /^react-x11 dev: no-such-app\.jsx: no such file\. A component to start it with:\n/,
  );
  assert.match(missing.stderr, /export default function NoSuchApp\(\)/);
});

test(
  'the bin refuses what it cannot run, saying what to change',
  { skip },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'react-x11-dev-'));
    try {
      writeFileSync(join(dir, 'app.vue'), '<template></template>\n');
      const vue = cli(['dev', 'app.vue'], { cwd: dir });
      assert.strictEqual(vue.status, 1);
      assert.match(
        vue.stderr,
        /compiles \.jsx, \.tsx, \.ts, \.mts files, and runs \.js and \.mjs as Node does — \.vue is neither/,
      );

      // no react-x11 where the file is: an install line, not a resolve error
      writeFileSync(join(dir, 'app.jsx'), 'export default function App() {}\n');
      const outside = cli(['dev', 'app.jsx'], { cwd: dir });
      assert.strictEqual(outside.status, 1);
      assert.match(
        outside.stderr,
        /app\.jsx cannot import react-x11[\s\S]*npm install react-x11 react/,
      );

      const off = cli(['dev', '--devtools', join(repo, 'examples/tasks.jsx')], {
        env: { REACT_X11_DEVTOOLS: '0' },
      });
      assert.strictEqual(off.status, 1);
      assert.match(
        off.stderr,
        /--devtools opens React DevTools[\s\S]*REACT_X11_DEVTOOLS=0 turns the connection off/,
      );

      const production = cli(['dev', join(repo, 'examples/tasks.jsx')], {
        env: { NODE_ENV: 'production' },
      });
      assert.strictEqual(production.status, 1);
      assert.match(production.stderr, /NODE_ENV is 'production'/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

// Only the half that holds in this process: `npm test` runs under tsx, which
// applies tsconfig.json's `paths` — `react-x11` mapped at the declarations —
// to every file, so here even a file outside any project finds this
// checkout. The bin runs under plain node, and the test above holds it to
// the other half: a file that imports no react-x11 is told to install it.
test('reactX11For finds the copy a file imports', () => {
  assert.strictEqual(
    reactX11For(join(repo, 'examples/tasks.jsx')),
    repo.replace(/\/$/, ''),
  );
});

test('packageManagerFor reads the nearest lockfile, then the launcher', () => {
  const dir = mkdtempSync(join(tmpdir(), 'react-x11-pm-'));
  try {
    const app = join(dir, 'packages', 'app');
    mkdirSync(app, { recursive: true });
    assert.strictEqual(packageManagerFor(app, ''), 'npm');
    assert.strictEqual(
      packageManagerFor(app, 'pnpm/9.12.0 npm/? node/v22.15.0'),
      'pnpm',
    );
    writeFileSync(join(dir, 'yarn.lock'), '');
    assert.strictEqual(
      packageManagerFor(app, 'pnpm/9.12.0'),
      'yarn',
      'a lockfile wins',
    );
    writeFileSync(join(app, 'bun.lock'), '');
    assert.strictEqual(packageManagerFor(app, ''), 'bun', 'the nearest one');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.deepStrictEqual(installCommand('pnpm', ['a@^1']), [
    'pnpm',
    'add',
    '--save-dev',
    'a@^1',
  ]);
  assert.deepStrictEqual(installCommand('yarn', ['a@^1']), [
    'yarn',
    'add',
    '--dev',
    'a@^1',
  ]);
  assert.deepStrictEqual(installCommand('bun', ['a@^1']), [
    'bun',
    'add',
    '--dev',
    'a@^1',
  ]);
  assert.deepStrictEqual(installCommand('npm', ['a@^1']), [
    'npm',
    'install',
    '--save-dev',
    'a@^1',
  ]);
});

test('ensureToolchain: asks, installs the pinned versions, or prints the command', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'react-x11-tc-'));
  writeFileSync(join(dir, 'package-lock.json'), '{}');
  const absent = new Set(['@babel/core', 'react-refresh/babel']);
  const resolveSpecifier = (specifier) => {
    if (absent.has(specifier)) throw new Error(`Cannot find ${specifier}`);
    return specifier;
  };
  const { peerDependencies } = nodeModule.createRequire(import.meta.url)(
    '../package.json',
  );
  const pinned = [
    `@babel/core@${peerDependencies['@babel/core']}`,
    `react-refresh@${peerDependencies['react-refresh']}`,
  ];
  const lines = [];
  const base = {
    projectDir: dir,
    log: (line) => lines.push(line),
    resolveSpecifier,
  };
  try {
    assert.strictEqual(
      await ensureToolchain({ ...base, resolveSpecifier: (s) => s }),
      'ready',
    );

    // no terminal to ask on: the command, with the versions, and no install
    await assert.rejects(
      ensureToolchain({
        ...base,
        interactive: false,
        run: () => assert.fail('ran'),
      }),
      (err) =>
        err instanceof DevError &&
        err.message.includes('@babel/core, react-refresh') &&
        err.message.includes(
          `npm install --save-dev '${pinned[0]}' '${pinned[1]}'`,
        ),
    );

    // asked, and the answer is no
    await assert.rejects(
      ensureToolchain({
        ...base,
        interactive: true,
        ask: async () => 'n',
        run: () => assert.fail('ran'),
      }),
      /not installed\. To install them yourself/,
    );

    // asked, and Enter means yes: the project's package manager, in the project
    const ran = [];
    assert.strictEqual(
      await ensureToolchain({
        ...base,
        interactive: true,
        ask: async (question) => (ran.push(question), ''),
        run: (argv, cwd) => (ran.push({ argv, cwd }), 0),
      }),
      'installed',
    );
    assert.match(ran[0], /\[Y\/n\] $/);
    assert.deepStrictEqual(ran[1], {
      argv: ['npm', 'install', '--save-dev', ...pinned],
      cwd: dir,
    });

    // and an install that fails says so
    await assert.rejects(
      ensureToolchain({
        ...base,
        interactive: true,
        ask: async () => 'y',
        run: () => 1,
      }),
      /failed \(exit 1\)/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a hand-over to another version says which one runs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'react-x11-handover-'));
  try {
    const theirs = join(dir, 'node_modules', 'react-x11');
    mkdirSync(theirs, { recursive: true });
    writeFileSync(
      join(theirs, 'package.json'),
      JSON.stringify({ name: 'react-x11', version: '3.7.2' }),
    );
    writeFileSync(join(dir, 'package.json'), '{}');
    writeFileSync(join(dir, 'package-lock.json'), '{}');

    // the same version: the hand-over is invisible and right
    assert.strictEqual(handOverNote(theirs, dir, '3.7.2'), null);

    // a newer copy asked for: name both, and how to get the newer one
    const newer = handOverNote(theirs, dir, '3.7.3');
    assert.match(
      newer,
      /running this project's react-x11 3\.7\.2 .*not 3\.7\.3/s,
    );
    // a dependency: the app renders with it
    assert.match(newer, /\n {2}npm install react-x11@3\.7\.3\n/);

    // an older copy (a stale global): the project wins, nothing to install
    const older = handOverNote(theirs, dir, '3.6.0');
    assert.match(older, /react-x11 3\.7\.2 .*not 3\.6\.0/s);
    assert.doesNotMatch(older, /install/);

    // a prerelease of the project's version is older than it
    assert.doesNotMatch(handOverNote(theirs, dir, '3.7.2-rc.1'), /install/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a starter is named after its file, and JSX only where it compiles', () => {
  assert.strictEqual(
    starterSource('/p/status-panel.tsx'),
    `import React from 'react';

export default function StatusPanel() {
  return <text>StatusPanel</text>;
}
`,
  );
  assert.match(starterSource('/p/2d.jsx'), /function App2d\(\)/);
  assert.match(
    starterSource('/p/app.mjs'),
    /return React\.createElement\('text', null, 'App'\);/,
  );
});

test('a missing file is offered on a terminal, and written on a yes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'react-x11-starter-'));
  const lines = [];
  const asked = [];
  const run = (answer, file) =>
    runDev(join(dir, file), {
      interactive: true,
      ask: async (question) => {
        asked.push(question);
        return answer;
      },
      log: (line) => lines.push(line),
    });
  try {
    await assert.rejects(
      run('n', 'no.tsx'),
      /no such file, and none was created/,
    );
    assert.throws(() => readFileSync(join(dir, 'no.tsx')), /ENOENT/);
    assert.match(asked[0], /no\.tsx does not exist\. Create it .*\[Y\/n\]/);

    // a yes writes it and the run goes on with it; where it then stops (a
    // scratch directory has no project around it) is not this test's
    await run('', 'src/panel.tsx').catch(() => {});
    assert.strictEqual(
      readFileSync(join(dir, 'src/panel.tsx'), 'utf8'),
      starterSource('panel.tsx'),
    );
    assert.match(lines.at(-1), /created .*panel\.tsx/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
