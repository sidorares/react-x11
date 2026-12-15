// `react-x11 dev --devtools` (src/cli/devtools.js): which command opens the
// DevTools window, when it is not opened, and what a failure says. Nothing
// here starts Electron — `launch` is the seam, and test/cli-dev-options.test.js
// runs the real thing against a DevTools that is already listening.
import { test } from 'node:test';
import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  coreVersion,
  devToolsCommand,
  electronFailure,
  isListening,
  launchGroup,
  MANUAL_COMMAND,
  openDevTools,
  pnpmAllowsBuild,
} from '../src/cli/devtools.js';
import { ensureToolchain } from '../src/cli/dev.js';
import { fakeDevTools } from './helpers/fake-devtools.js';

/** A child process, as far as openDevTools reads one. */
function fakeChild() {
  const child = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

function harness(overrides = {}) {
  const lines = [];
  const launched = [];
  let ends = 0;
  const child = fakeChild();
  const options = {
    projectDir: mkdtempSync(join(tmpdir(), 'react-x11-devtools-')),
    manager: 'npm',
    log: (line) => lines.push(line),
    host: 'localhost',
    port: 8123,
    listening: async () => false,
    launch: (argv, env) => {
      launched.push({ argv, env });
      return { child, stop: () => ends++ };
    },
    version: () => '8.0.0',
    runnerVersion: () => null,
    endWith: () => {},
    ...overrides,
  };
  return {
    options,
    lines,
    launched,
    child,
    get ends() {
      return ends;
    },
    cleanup: () => rmSync(options.projectDir, { recursive: true, force: true }),
  };
}

test('nothing listening: opens the version the app connects with, on its port', async () => {
  const h = harness();
  try {
    const end = await openDevTools(h.options);
    assert.strictEqual(h.launched.length, 1);
    assert.deepStrictEqual(h.launched[0].argv, [
      'npx',
      '--yes',
      'react-devtools@8.0.0',
    ]);
    assert.strictEqual(h.launched[0].env.REACT_DEVTOOLS_PORT, '8123');
    // npm 12 runs no dependency install script unasked, and Electron's
    // is what downloads it
    assert.match(h.launched[0].env.npm_config_allow_scripts, /(^|,)electron$/);
    assert.match(
      h.lines[0],
      /^opening React DevTools: npx --yes react-devtools@8\.0\.0 \(its first run downloads Electron/,
    );
    end();
    assert.strictEqual(h.ends, 1);
    // ended by us: the exit that follows is not news
    h.child.emit('exit', null);
    h.child.emit('exit', 143);
    assert.strictEqual(h.lines.length, 1);
  } finally {
    h.cleanup();
  }
});

test('one already listening is used, and none is opened beside it', async () => {
  const devtools = await fakeDevTools();
  const h = harness({ port: devtools.port, listening: isListening });
  try {
    await openDevTools(h.options);
    assert.strictEqual(h.launched.length, 0);
    assert.deepStrictEqual(h.lines, [
      `React DevTools is already listening on localhost:${devtools.port}; using it.`,
    ]);
  } finally {
    h.cleanup();
    await devtools.close();
  }
  // and the probe answers no once it is gone
  assert.strictEqual(await isListening('localhost', devtools.port), false);
});

test('a DevTools on another host is not opened here', async () => {
  const h = harness({ host: 'devbox.lan' });
  try {
    await openDevTools(h.options);
    assert.strictEqual(h.launched.length, 0);
    assert.match(h.lines[0], /REACT_X11_DEVTOOLS_HOST is devbox\.lan/);
  } finally {
    h.cleanup();
  }
});

test('a launch that fails says so, with what it printed', async () => {
  const h = harness();
  try {
    await openDevTools(h.options);
    h.child.stderr.emit('data', 'npm error network ENOTFOUND\n');
    h.child.emit('exit', 1);
    assert.match(
      h.lines[1],
      /^React DevTools exited with code 1:\n\nnpm error network ENOTFOUND/,
    );
    h.child.emit('error', Object.assign(new Error('x'), { code: 'ENOENT' }));
    assert.match(h.lines[2], /did not start \(ENOENT\)/);
    assert.ok(h.lines[2].includes(MANUAL_COMMAND));
  } finally {
    h.cleanup();
  }
});

test("the command: the project's own react-devtools, else the package manager's runner", () => {
  // real: resolution reports /private/var where tmpdir() says /var
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'react-x11-devtools-')));
  try {
    writeFileSync(join(dir, 'package.json'), '{}');
    const args = { projectDir: dir, coreVersion: '8.0.0' };
    assert.deepStrictEqual(
      devToolsCommand({ ...args, manager: 'pnpm', managerVersion: '10.26.0' }),
      {
        argv: ['pnpm', 'dlx', '--allow-build=electron', 'react-devtools@8.0.0'],
        env: {},
        local: false,
      },
    );
    // a pnpm that does not know the flag would fail on it
    assert.deepStrictEqual(
      devToolsCommand({ ...args, manager: 'pnpm', managerVersion: '9.15.0' })
        .argv,
      ['pnpm', 'dlx', 'react-devtools@8.0.0'],
    );
    // bun trusts electron's script by default
    assert.deepStrictEqual(devToolsCommand({ ...args, manager: 'bun' }), {
      argv: ['bunx', 'react-devtools@8.0.0'],
      env: {},
      local: false,
    });
    for (const manager of ['npm', 'yarn']) {
      assert.deepStrictEqual(devToolsCommand({ ...args, manager, env: {} }), {
        argv: ['npx', '--yes', 'react-devtools@8.0.0'],
        env: { npm_config_allow_scripts: 'electron' },
        local: false,
      });
    }
    // a list the developer set is kept, and electron joins it once
    assert.deepStrictEqual(
      devToolsCommand({
        ...args,
        manager: 'npm',
        env: { npm_config_allow_scripts: 'sharp, canvas' },
      }).env,
      { npm_config_allow_scripts: 'sharp,canvas,electron' },
    );
    assert.deepStrictEqual(
      devToolsCommand({
        ...args,
        manager: 'npm',
        env: { npm_config_allow_scripts: 'electron' },
      }).env,
      { npm_config_allow_scripts: 'electron' },
    );

    const pkg = join(dir, 'node_modules', 'react-devtools');
    mkdirSync(pkg, { recursive: true });
    writeFileSync(
      join(pkg, 'package.json'),
      JSON.stringify({
        name: 'react-devtools',
        bin: { 'react-devtools': 'bin.js' },
      }),
    );
    writeFileSync(join(pkg, 'bin.js'), '');
    assert.deepStrictEqual(devToolsCommand({ ...args, manager: 'pnpm' }), {
      argv: [process.execPath, join(pkg, 'bin.js')],
      env: {},
      local: true,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pnpm gets --allow-build from 10.2, where dlx learned it', () => {
  assert.strictEqual(pnpmAllowsBuild('9.15.4'), false);
  assert.strictEqual(pnpmAllowsBuild('10.1.0'), false);
  assert.strictEqual(pnpmAllowsBuild('10.2.0'), true);
  assert.strictEqual(pnpmAllowsBuild('11.0.0-rc.1'), true);
  // unknown: pnpm 10 is the one that blocks, so the flag goes on
  assert.strictEqual(pnpmAllowsBuild(null), true);
  assert.strictEqual(pnpmAllowsBuild('garbage'), false);
});

// What node prints when react-devtools' bin requires an Electron whose
// install script never ran (captured from npm 12.2.2, react-devtools 8.0.0).
const CACHE = '/Users/dev/.npm/_npx/b07ba6b149d08f13';
const ELECTRON_STDERR = `${CACHE}/node_modules/electron/index.js:17
    throw new Error(
    ^

Error: Electron failed to install correctly, please delete node_modules/electron and try installing again
    at getElectronPath (${CACHE}/node_modules/electron/index.js:17:11)
    at Object.<anonymous> (${CACHE}/node_modules/electron/index.js:21:18)
    at Object.<anonymous> (${CACHE}/node_modules/react-devtools/bin.js:12:18)

Node.js v24.22.0
`;

test("Electron's blocked install script: names the npx cache entry to delete", async () => {
  const h = harness();
  try {
    await openDevTools(h.options);
    h.child.stderr.emit('data', ELECTRON_STDERR);
    h.child.emit('exit', 1);
    assert.match(h.lines[1], /^React DevTools exited with code 1\. /);
    assert.match(h.lines[1], /install scripts only when allowed/);
    assert.ok(
      h.lines[1].includes(`rm -rf "${CACHE}"`) ||
        h.lines[1].includes(`rmdir /s /q "${CACHE}"`),
      h.lines[1],
    );
    // not Electron's own advice, which does not help
    assert.doesNotMatch(h.lines[1], /please delete node_modules/);
  } finally {
    h.cleanup();
  }
});

test("Electron's blocked install script, elsewhere: what to do there", () => {
  const bare = ELECTRON_STDERR.replaceAll(
    '/.npm/_npx/b07ba6b149d08f13',
    '/proj',
  );
  assert.match(
    electronFailure(bare, { manager: 'npm', local: true }),
    /npm install-scripts approve electron/,
  );
  assert.match(electronFailure(bare, { manager: 'pnpm' }), /dlx --allow-build/);
  assert.ok(electronFailure(bare, { manager: 'npm' }).includes(MANUAL_COMMAND));
  assert.strictEqual(
    electronFailure('npm error network ENOTFOUND', { manager: 'npm' }),
    null,
  );
});

test('the version asked for is the installed react-devtools-core', () => {
  assert.match(coreVersion(), /^\d+\.\d+\.\d+/);
});

test('--devtools adds react-devtools-core to what ensureToolchain installs', async () => {
  const lines = [];
  const ran = [];
  const result = await ensureToolchain({
    projectDir: tmpdir(),
    log: (line) => lines.push(line),
    devtools: true,
    resolveSpecifier: (specifier) => {
      if (specifier === 'react-devtools-core') throw new Error('missing');
      return specifier;
    },
    interactive: true,
    ask: async () => 'y',
    run: (argv) => {
      ran.push(argv);
      return 0;
    },
  });
  assert.strictEqual(result, 'installed');
  assert.match(
    lines[0],
    /^--devtools needs a package this project does not have: react-devtools-core\./,
  );
  assert.strictEqual(ran[0].at(-1), 'react-devtools-core@^8.0.0');
});

test(
  'ending the session ends the window, though it runs under a script that waits',
  { skip: process.platform === 'win32' ? 'taskkill /T, not a group' : false },
  async () => {
    // react-devtools' bin is a script that runs Electron in a child and
    // waits: killing the script alone leaves the window up.
    const script =
      "const c = require('node:child_process').spawn(process.execPath, " +
      "['-e', 'console.error(process.pid); setInterval(() => {}, 1000)'], " +
      "{ stdio: ['ignore', 'ignore', 'inherit'] }); c.on('exit', () => {});";
    const { child, stop } = launchGroup(
      [process.execPath, '-e', script],
      process.env,
    );
    // The launcher unrefs the pipe, as it should — nothing it starts may
    // hold the app's process up — so the test holds the loop open itself
    // while it waits. Node 24 happened to keep it alive; 20 and 22 do not.
    const awake = setInterval(() => {}, 50);
    const grandchild = await new Promise((resolve) =>
      child.stderr.once('data', (chunk) => resolve(Number(String(chunk)))),
    ).finally(() => clearInterval(awake));
    const alive = (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    assert.ok(alive(grandchild));
    stop();
    for (let i = 0; i < 50 && alive(grandchild); i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(!alive(grandchild), 'the window went with the session');
  },
);
