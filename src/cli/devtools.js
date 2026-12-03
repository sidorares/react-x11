// `react-x11 dev --devtools`: open the React DevTools window, not only connect
// to one. The connection is DevToolsIntegration.js's, and it retries every two
// seconds, so this only has to get a window listening — the app finds it
// whenever it comes up, before the first render or after.
//
// Opt-in, where connecting is on by default: the standalone DevTools is an
// Electron app, about 100 MB on its first run and a second window on every
// `dev` after it. That is the browser's split too — the extension is always
// there, the panel opens when asked.
//
// Three things are easy to undo:
//  - **One already listening is used, not doubled.** A window from an earlier
//    session, or one the developer opened by hand, is on the port this one
//    would take, and a second Electron there fails to bind and says nothing.
//  - **The version is the app's.** The window and the backend speak a
//    protocol that moves with react-devtools-core's version, and `react-devtools`
//    pins its core exactly, so the command asks for the version the app's
//    backend is. A local `react-devtools` is run as installed: the project
//    chose it.
//  - **It goes with the session, as a process group.** `react-devtools` is a
//    script that runs Electron in a child and waits, so killing the process
//    we started leaves the window up. It is started as a group of its own and
//    the group is ended when this process ends — the app's window closing,
//    or Ctrl+C, which the group no longer hears from the terminal.
//
// And one that is not ours to fix but is ours to get past: **Electron's binary
// comes from its install script**, and package managers have stopped running
// a dependency's install scripts unless told to — npm from 12 (`allow-scripts`),
// pnpm from 10 (`dlx --allow-build`, from 10.2). Without it Electron says it
// "failed to install correctly" and that reinstalling will help, which it does
// not. So the runner is told Electron may run its script, each in a way an
// older copy of it survives: npm through its env config, which an npm that
// does not know it warns about and ignores; pnpm through the flag, only where
// its version takes it; bun not at all, since it trusts Electron by default.
// npx caches an install under the package spec alone, so a broken one left by
// an earlier plain `npx react-devtools` is reused as is: that failure is
// recognised, and the cache entry to delete named (`electronFailure`).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** Whether something accepts a TCP connection at host:port, within 1s. */
export function isListening(host, port) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const done = (answer) => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(1000, () => done(false));
    socket.on('error', () => done(false));
    socket.on('connect', () => done(true));
  });
}

/** The one package in react-devtools' tree with an install script. */
const ELECTRON = 'electron';

/** The command a developer is told to run by hand, wherever they are told. */
export const MANUAL_COMMAND = `npx --allow-scripts=${ELECTRON} react-devtools`;

/**
 * The command that opens the DevTools window, as argv plus what it adds to
 * the environment: the project's own `react-devtools` where it has one,
 * otherwise the package manager's one-off runner for the version of
 * react-devtools-core the app connects with, allowed to run Electron's
 * install script. `local` says which, for the line the developer is shown.
 * `managerVersion` is the runner's version where it decides the flags (pnpm),
 * or null when it is not known.
 */
export function devToolsCommand({
  projectDir,
  manager,
  coreVersion,
  managerVersion = null,
  env = process.env,
}) {
  const bin = localBin(projectDir);
  if (bin) return { argv: [process.execPath, bin], env: {}, local: true };
  const pkg = `react-devtools@${coreVersion}`;
  switch (manager) {
    case 'pnpm':
      return {
        argv: pnpmAllowsBuild(managerVersion)
          ? ['pnpm', 'dlx', `--allow-build=${ELECTRON}`, pkg]
          : ['pnpm', 'dlx', pkg],
        env: {},
        local: false,
      };
    case 'bun':
      // electron is in bun's default trustedDependencies
      return { argv: ['bunx', pkg], env: {}, local: false };
    default:
      // yarn included: classic has no dlx, and npx comes with Node
      return {
        argv: ['npx', '--yes', pkg],
        env: { npm_config_allow_scripts: withElectron(env) },
        local: false,
      };
  }
}

/** npm's allow-scripts list from `env`, with electron on it. */
function withElectron(env) {
  const names = (env.npm_config_allow_scripts ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  return names.includes(ELECTRON)
    ? names.join(',')
    : [...names, ELECTRON].join(',');
}

/**
 * Whether this pnpm takes `dlx --allow-build` (10.2 on). An older one fails
 * on an option it does not know, and before 10 it runs every build anyway;
 * an unknown version gets the flag, since pnpm 10 is what blocks.
 */
export function pnpmAllowsBuild(version) {
  const match = /^(\d+)\.(\d+)/.exec(version ?? '');
  if (!match) return version == null;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major > 10 || (major === 10 && minor >= 2);
}

/** `<manager> --version`, for the managers whose flags depend on it. */
export function managerVersion(manager) {
  if (manager !== 'pnpm') return null;
  try {
    const result = spawnSync(manager, ['--version'], {
      encoding: 'utf8',
      timeout: 5000,
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    return result.status === 0 ? result.stdout.trim() : null;
  } catch {
    return null;
  }
}

/**
 * What to do about a DevTools that exited because Electron never installed —
 * its install script blocked — read off what the launch printed. Null when
 * the failure is something else.
 */
export function electronFailure(stderr, { manager, local = false } = {}) {
  if (!/Electron failed to install correctly/.test(stderr)) return null;
  // npx keeps the broken install under a hash of the spec, and reuses it
  const cached =
    /(\S*?[\\/]_npx[\\/][0-9a-f]+)[\\/]node_modules[\\/]electron/.exec(
      stderr,
    )?.[1];
  const why =
    "Electron's install script, which downloads its binary, did not run: " +
    "npm 12 and pnpm 10 run a dependency's install scripts only when allowed.";
  if (cached) {
    return (
      `${why} An earlier run left that install in npx's cache, where it is ` +
      `reused as is — delete it, then run again:\n\n  ${removeCommand(cached)}\n`
    );
  }
  if (local) {
    return (
      `${why} The project's own react-devtools is the one run: allow ` +
      `${ELECTRON}'s script where the project installs (npm 12: ` +
      `\`npm install-scripts approve ${ELECTRON}\`; pnpm: \`pnpm approve-builds\`), ` +
      'and reinstall.'
    );
  }
  if (manager === 'pnpm') {
    return (
      `${why} This pnpm does not take \`dlx --allow-build\` (10.2 does): ` +
      'update it, or install react-devtools in the project ' +
      `(pnpm add -D react-devtools, approving ${ELECTRON}'s build) and it is used instead.`
    );
  }
  return `${why} Start it yourself with \`${MANUAL_COMMAND}\`; the app connects whenever it is up.`;
}

function removeCommand(dir, platform = process.platform) {
  return platform === 'win32' ? `rmdir /s /q "${dir}"` : `rm -rf "${dir}"`;
}

/** The `react-devtools` bin the project at `projectDir` installs, or null. */
function localBin(projectDir) {
  let manifest;
  try {
    manifest = nodeModule
      .createRequire(join(projectDir, 'package.json'))
      .resolve('react-devtools/package.json');
  } catch {
    return null;
  }
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
  const rel = typeof bin === 'string' ? bin : bin?.['react-devtools'];
  const path = rel && join(dirname(manifest), rel);
  return path && existsSync(path) ? path : null;
}

/** The react-devtools-core version this copy of react-x11 connects with. */
export function coreVersion() {
  const manifest = nodeModule
    .createRequire(import.meta.url)
    .resolve('react-devtools-core/package.json');
  return JSON.parse(readFileSync(manifest, 'utf8')).version;
}

/**
 * Start `argv` as a process group of its own, its output dropped but for the
 * end of its stderr, which is what a failure is reported with. Returns
 * `{ child, stop }`; nothing here holds this process up.
 */
export function launchGroup(argv, env) {
  const win = process.platform === 'win32';
  const child = spawn(argv[0], argv.slice(1), {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    // POSIX: a group of its own, to end as one. Windows has no groups to
    // signal; taskkill /T walks the tree instead, and npx is a .cmd there.
    detached: !win,
    shell: win,
    windowsHide: true,
  });
  child.unref();
  child.stderr.unref?.();
  const stop = () => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) {
      return;
    }
    try {
      if (win) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } else {
        process.kill(-child.pid, 'SIGTERM');
      }
    } catch {
      // gone already
    }
  };
  return { child, stop };
}

/**
 * Open the DevTools window for this session unless one is listening already.
 * Resolves once that is decided, with the `stop` that closes a window this
 * started (and does nothing otherwise). `listening`, `launch`, `version` and
 * `endWith` are the seams the tests replace.
 */
export async function openDevTools({
  projectDir,
  manager,
  log,
  host = process.env.REACT_X11_DEVTOOLS_HOST || 'localhost',
  port = Number(process.env.REACT_X11_DEVTOOLS_PORT) || 8097,
  listening = isListening,
  launch = launchGroup,
  version = coreVersion,
  runnerVersion = managerVersion,
  endWith = endWithProcess,
}) {
  const none = () => {};
  if (!LOCAL_HOSTS.has(host)) {
    log(
      `--devtools opens React DevTools on this machine, and ` +
        `REACT_X11_DEVTOOLS_HOST is ${host}: start it there ` +
        `(${MANUAL_COMMAND}), and the app connects to it.`,
    );
    return none;
  }
  if (await listening(host, port)) {
    log(`React DevTools is already listening on ${host}:${port}; using it.`);
    return none;
  }

  const { argv, env, local } = devToolsCommand({
    projectDir,
    manager,
    coreVersion: version(),
    managerVersion: runnerVersion(manager),
  });
  const line = argv
    .map((arg, i) => (i === 0 && local ? 'node' : arg))
    .join(' ');
  log(
    `opening React DevTools: ${line}` +
      (local ? '' : ' (its first run downloads Electron, about 100 MB)'),
  );

  const { child, stop } = launch(argv, {
    ...process.env,
    ...env,
    REACT_DEVTOOLS_PORT: String(port),
  });
  let stopped = false;
  let stderr = '';
  child.stderr?.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-4000);
  });
  child.on('error', (err) => {
    log(
      `could not open React DevTools — \`${line}\` did not start ` +
        `(${err.code ?? err.message}). Start it yourself (${MANUAL_COMMAND}); ` +
        'the app connects whenever it is up.',
    );
  });
  child.on('exit', (code) => {
    if (stopped || !code) return;
    const electron = electronFailure(stderr, { manager, local });
    if (electron) {
      log(`React DevTools exited with code ${code}. ${electron}`);
      return;
    }
    log(
      `React DevTools exited with code ${code}` +
        (stderr.trim() ? `:\n\n${stderr.trim()}\n` : '.'),
    );
  });

  const end = () => {
    stopped = true;
    stop();
  };
  endWith(end);
  return end;
}

/** Run `end` when this process ends, however it does. */
function endWithProcess(end) {
  process.once('exit', end);
  // A terminal's Ctrl+C reaches the foreground group, which the window is
  // no longer in; end it, then let the signal do what it would have done.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(signal, () => {
      end();
      if (process.listenerCount(signal) === 0) {
        process.kill(process.pid, signal);
      }
    });
  }
}
