// `react-x11 dev --devtools` (src/cli/devtools.js): which command opens the
// DevTools window, when it is not opened, and what a failure says. Nothing
// here starts Electron — `launch` is the seam, and test/cli-dev.test.js runs
// the real thing against a DevTools that is already listening.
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
  isListening,
  launchGroup,
  openDevTools,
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
    assert.deepStrictEqual(devToolsCommand({ ...args, manager: 'pnpm' }), {
      argv: ['pnpm', 'dlx', 'react-devtools@8.0.0'],
      local: false,
    });
    assert.deepStrictEqual(devToolsCommand({ ...args, manager: 'bun' }), {
      argv: ['bunx', 'react-devtools@8.0.0'],
      local: false,
    });
    assert.deepStrictEqual(
      devToolsCommand({ ...args, manager: 'yarn' }).argv[0],
      'npx',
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
      local: true,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
