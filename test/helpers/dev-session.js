// The `react-x11 dev` session harness, shared by test/cli-dev.test.js and
// test/cli-dev-options.test.js: a session runs the command for real in a
// child process — test/fixtures/dev/driver.mjs, which is the bin with the
// mock app where the display would be — over app files written into a
// scratch directory, and reads what came out. Two files rather than one so
// that each stays well inside the runner's per-file timeout: a session
// spawns a process and waits on a file watcher, and twenty-odd of them in
// one file came to more than a minute on CI's Node 22.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A port nobody listens on, so the sessions run with DevTools on — the
// command's default — without reaching a DevTools the developer has open.
export const NO_DEVTOOLS = await new Promise((resolve) => {
  const probe = createServer().listen(0, () => {
    const { port } = probe.address();
    probe.close(() => resolve(String(port)));
  });
});

const supported = typeof nodeModule.registerHooks === 'function';
export const skip = supported
  ? false
  : 'module.registerHooks needs Node >= 22.15';

export const repo = fileURLToPath(new URL('../..', import.meta.url));
export const bin = join(repo, 'src/cli/index.js');
export const driver = join(repo, 'test/fixtures/dev/driver.mjs');
export const { version } = nodeModule.createRequire(import.meta.url)(
  '../../package.json',
);

/** An app module whose effect reports who it is and where it is mounted. */
export function component({
  version: v = 'v1',
  body = '<box style={{ width: 60, height: 24 }} />',
  head = '',
  declaration = 'export default function App()',
} = {}) {
  return `import React from 'react';
${head}
const VERSION = '${v}';

${declaration} {
  const [id] = React.useState(() => Math.random().toString(36).slice(2, 10));
  React.useEffect(() => {
    globalThis.devReport(\`RENDER \${id} \${VERSION} \${globalThis.devTree()}\`);
  });
  return ${body};
}
`;
}

export const OWN_WINDOW =
  '<window title="mine"><box style={{ width: 60, height: 24 }} /></window>';
export const THROWS = "(() => { throw new Error('boom'); })()";

let sessions = 0;

/**
 * Run the command on `entry` among `files`, in a directory of their own
 * inside test/fixtures — so `react` and react-x11 resolve from this checkout
 * — with that directory as the working one, so the command names the files
 * the way a developer would see them.
 */
export function devSession(files, entry = 'app.jsx', args = [], env = {}) {
  const dir = join(
    repo,
    'test/fixtures',
    `dev-run-${process.pid}-${sessions++}`,
  );
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [name, source] of Object.entries(files)) {
    writeFileSync(join(dir, name), source);
  }
  const child = spawn(process.execPath, [driver, join(dir, entry), ...args], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      REACT_X11_CLICK_TO_COMPONENT: undefined,
      REACT_X11_DEVTOOLS: undefined,
      REACT_X11_STRICT_MODE: undefined,
      REACT_X11_DEVTOOLS_PORT: NO_DEVTOOLS,
      REACT_X11_DEVTOOLS_STATE: join(
        tmpdir(),
        `react-x11-dev-dt-${process.pid}.json`,
      ),
      ...env,
    },
  });
  let stdout = '';
  let stderr = '';
  let cursor = 0;
  const waiters = new Set();
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
    for (const check of [...waiters]) check();
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
    for (const check of [...waiters]) check();
  });
  return {
    get stdout() {
      return stdout;
    },
    get stderr() {
      return stderr;
    },
    /** The next match of `pattern` past the last one this returned. */
    next(pattern, what = String(pattern)) {
      return new Promise((resolve, reject) => {
        const check = () => {
          const match = stdout.slice(cursor).match(pattern);
          if (!match) return;
          waiters.delete(check);
          clearTimeout(timer);
          cursor += match.index + match[0].length;
          resolve(match);
        };
        const timer = setTimeout(() => {
          waiters.delete(check);
          reject(
            new Error(
              `timed out waiting for ${what}\n--- stdout ---\n${stdout}\n` +
                `--- stderr ---\n${stderr}`,
            ),
          );
        }, 30_000);
        waiters.add(check);
        check();
      });
    },
    /** Whether `pattern` turns up on stderr, within the time `next` waits. */
    nextErr(pattern, what = String(pattern)) {
      return new Promise((resolve, reject) => {
        const check = () => {
          const match = stderr.match(pattern);
          if (!match) return;
          waiters.delete(check);
          clearTimeout(timer);
          resolve(match);
        };
        const timer = setTimeout(() => {
          waiters.delete(check);
          reject(
            new Error(
              `timed out waiting for ${what} on stderr\n--- stderr ---\n` +
                stderr,
            ),
          );
        }, 30_000);
        waiters.add(check);
        check();
      });
    },
    /**
     * Rewrite one of the files. The first edit waits for the watcher to
     * settle on the fresh tree, or the change can race its registration.
     */
    async write(name, source) {
      if (!this.settled) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        this.settled = true;
      }
      writeFileSync(join(dir, name), source);
    },
    stop() {
      child.kill();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const RENDER = (v) => new RegExp(`RENDER (\\w+) ${v} (.*)\\n`);
export const DEV_WINDOW = 'window(app.jsx — react-x11 dev)[box]';

export const WINDOWS = (...titles) =>
  new RegExp(
    `WINDOWS ${JSON.stringify(titles).replace(/[[\]().|]/g, '\\$&')}\\n`,
  );
export const ERROR_WINDOW = 'app.jsx — error';
export const APP_WINDOW = 'app.jsx — react-x11 dev';

export const EMPTY_WINDOW = 'app.jsx — nothing rendered';

/** A default export that forgot its `return`: a body with JSX and none. */
export const FORGOT_RETURN = `import React from 'react';

export default function App() {
  <box style={{ width: 60, height: 24 }} />;
}
`;

/**
 * Every name React DevTools was told of: an `operations` message opens with
 * the renderer's id, the root's, and a string table — its length, then each
 * string as its length and its code points — which is where a component's
 * display name goes.
 */
export function devtoolsNames(received) {
  const names = new Set();
  for (const { event, payload } of received) {
    if (event !== 'operations' || !Array.isArray(payload)) continue;
    const end = 3 + payload[2];
    for (let i = 3; i < end;) {
      const length = payload[i++];
      names.add(String.fromCodePoint(...payload.slice(i, i + length)));
      i += length;
    }
  }
  return names;
}

/** `promise`, or `fallback` once `ms` have passed. */
export const within = (promise, ms, fallback) =>
  Promise.race([
    promise,
    new Promise((resolve) => setTimeout(resolve, ms, fallback)),
  ]);

/** Run the real bin, to completion. */
export function cli(args, { cwd = repo, env = {} } = {}) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [bin, ...args],
    {
      cwd,
      env: { ...process.env, ...env },
      encoding: 'utf8',
    },
  );
  return { status, stdout, stderr };
}
