// `react-x11 dev <file>` as the bin runs it, with the mock app where the
// display would be: test/cli-dev.test.js spawns this, edits the file under
// it, and reads stdout. `DEV …` lines are what the command printed;
// `devTree()` is the tree the app is in, for the fixtures' own RENDER lines.
// Nothing here imports the renderer before runDev has registered the hot
// loader — that order is the command's to keep, and the test is of it.
import { runDev } from '../../../src/cli/dev.js';
import { describeError } from '../../../src/cli/errorwindow.js';

// `npm test` runs every module under test/, this one included, with no file
// to hand it; that run is not a session, and ends here.
if (process.argv[2] === undefined) process.exit(0);

let app = null;

function describe(node) {
  const label = node.isWindow ? `window(${node.props.title ?? ''})` : node.kind;
  const children = (node.children ?? []).map(describe);
  return children.length > 0 ? `${label}[${children.join(',')}]` : label;
}

globalThis.devTree = () =>
  ((app ?? globalThis.devApp)?._rootChildren ?? []).map(describe).join(' ') ||
  '(empty)';

// A fixture's effect reports through this, so one mount is one line. `dev`
// runs the app under StrictMode, which sets a mount's effect up, cleans it up
// and sets it up again at once: logged directly that is two lines, arriving
// together or apart as the pipe has it. So the same line again in the same
// synchronous stretch is dropped. The first is printed there and then, where
// it was among the command's own lines, and a second mount has another
// useState id, so it is still a line of its own.
const reports = new Set();
globalThis.devReport = (line) => {
  if (reports.has(line)) return;
  if (reports.size === 0) queueMicrotask(() => reports.clear());
  reports.add(line);
  console.log(line);
};

await runDev(process.argv[2], {
  args: process.argv.slice(3),
  // the bin's --devtools, which the session sets through the environment
  devtools: process.env.DEV_DEVTOOLS === '1',
  // and its --no-strict
  strictMode: process.env.DEV_NO_STRICT === '1' ? false : undefined,
  // a tree that renders nothing is said so after this long; the sessions
  // keep it short
  emptyGrace: Number(process.env.DEV_EMPTY_GRACE ?? 150),
  log: (line) => console.log(`DEV ${line}`),
  async createRoot(options) {
    const { createRoot } = await import('../../../src/index.js');
    const { createMockApp } = await import('../../../src/testing/mock-app.js');
    app = createMockApp();
    // What the error window says about each render error, as one JSON line:
    // the sessions assert on the window's content, not only that it came.
    const { onUncaughtError } = options;
    return createRoot({
      app,
      ...options,
      onUncaughtError(error, info) {
        // after the command's own handler, which tags the error with the
        // component the window opens
        const result = onUncaughtError(error, info);
        if (!info?.handler) {
          const { heading, location, frames, components } = describeError({
            kind: 'render',
            error,
            componentStack: info?.componentStack,
          });
          console.log(
            `DESCRIBE ${JSON.stringify({
              heading,
              where: location?.where ?? null,
              frames: frames.map((f) => f.where),
              components,
            })}`,
          );
        }
        return result;
      },
    });
  },
});
console.log('READY');

// The top-level windows by title, printed whenever they change: an error
// window comes and goes with no render of the app's to report it.
// And, ahead of them, which window each one is transient for, by title.
let windows = null;
let owners = null;
setInterval(() => {
  const tops = (app ?? globalThis.devApp)?._rootChildren ?? [];
  const titleOf = (id) =>
    tops.find((w) => w.window?.id === id)?.props.title ?? id;
  const owned = JSON.stringify(
    tops
      .filter((w) => w.window?.transientFor != null)
      .map((w) => [w.props.title, titleOf(w.window.transientFor)]),
  );
  if (owned !== owners) console.log(`OWNERS ${(owners = owned)}`);
  const now = JSON.stringify(tops.map((w) => w.props.title));
  if (now !== windows) console.log(`WINDOWS ${(windows = now)}`);
}, 20);

// The mock app holds no socket, and the file watcher is deliberately not
// persistent; the interval above keeps it alive, and the test ends it.
