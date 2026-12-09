// Draw lists against per-call drawing on the Cocoa context: a chart's
// scatter of translucent circles, a fill and a stroke each — the shape that
// cannot be merged into fewer paths, since overlapping translucent shapes
// composite one by one.
//
//   npm run bench:drawlist -- [--circles=4000] [--rounds=12] [--frames=5]
//                              [--clipped]
//
// macOS only, against the real bridge (REACT_X11_CALAYERS_PATH to point it
// at a checkout). Three modes, interleaved round by round and in a rotating
// order so drift and thermal state fall on all of them alike:
//
//   calls   the canvas methods on the context, one crossing per call
//   list    the same commands encoded with createDrawList and run with
//           ctx.drawList — encoding included, since a caller replaying a
//           recorded canvas pays it every frame
//   decode  the list drawn back through the methods (replayDrawList): what
//           a context without the verb does, for the cost of the detour
//
// Every frame draws into a 1024x768 surface at scale 2 and reads one pixel
// back, so CoreGraphics has finished before the clock stops.
import { BackendContext2D } from '../../src/backend/context2d.js';
import { loadNative } from '../../src/cocoa/native.js';
import { createDrawList, replayDrawList } from '../../src/drawlist.js';

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : fallback;
};
const CIRCLES = arg('circles', 4000);
const ROUNDS = arg('rounds', 12);
const FRAMES = arg('frames', 5);
const W = 1024;
const H = 768;

const native = loadNative();
if (typeof native.ctxDrawList !== 'function') {
  console.error(
    'this @windowkit/appkit has no ctxDrawList; point REACT_X11_CALAYERS_PATH at a build that has',
  );
  process.exit(1);
}

// one fixed scatter, as a chart's data would be
const points = [];
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < CIRCLES; i++) {
  points.push({
    x: rand() * W,
    y: rand() * H,
    r: 2 + rand() * 4,
    fill: `rgba(${(rand() * 255) | 0}, 99, 132, 0.5)`,
    stroke: `rgba(${(rand() * 255) | 0}, 99, 132, 0.8)`,
  });
}

// Chart.js's drawPoint for a circle, as a page's canvas replays it
function scatter(c) {
  for (const p of points) {
    c.lineWidth = 1;
    c.fillStyle = p.fill;
    c.strokeStyle = p.stroke;
    c.beginPath();
    c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    c.closePath();
    c.fill();
    c.stroke();
  }
}

const surface = native.createSurface(W, H, 2);
const ctx = new BackendContext2D(
  native,
  () => surface,
  () => 1,
);
const list = createDrawList(CIRCLES * 24);

// --clipped draws under an empty clip, so CoreGraphics builds every path
// and rasterizes nothing: what is left is the cost of getting the commands
// to it, which is what a list changes
if (process.argv.includes('--clipped')) {
  ctx.beginPath();
  ctx.rect(0, 0, 0, 0);
  ctx.clip();
}

const MODES = {
  calls() {
    scatter(ctx);
  },
  list() {
    list.reset();
    scatter(list);
    ctx.drawList(list);
  },
  decode() {
    list.reset();
    scatter(list);
    replayDrawList(ctx, list);
  },
};

function frame(mode) {
  ctx.clearRect(0, 0, W, H);
  MODES[mode]();
  native.ctxGetImageData(surface, 0, 0, 1, 1);
}

// warm up every path, JIT and colour cache included
for (const mode of Object.keys(MODES)) for (let i = 0; i < 3; i++) frame(mode);

const names = Object.keys(MODES);
const samples = Object.fromEntries(names.map((m) => [m, []]));
for (let r = 0; r < ROUNDS; r++) {
  const order = names.map((_, i) => names[(i + r) % names.length]);
  for (const mode of order) {
    const t0 = performance.now();
    for (let f = 0; f < FRAMES; f++) frame(mode);
    samples[mode].push((performance.now() - t0) / FRAMES);
  }
}

// the split of a list frame: the encode, and the one native call — which
// is CoreGraphics' own time, all but the one crossing
const enc = [];
const run = [];
for (let r = 0; r < ROUNDS; r++) {
  let e = 0;
  let d = 0;
  for (let f = 0; f < FRAMES; f++) {
    ctx.clearRect(0, 0, W, H);
    const t0 = performance.now();
    list.reset();
    scatter(list);
    const t1 = performance.now();
    ctx.drawList(list);
    native.ctxGetImageData(surface, 0, 0, 1, 1);
    d += performance.now() - t1;
    e += t1 - t0;
  }
  enc.push(e / FRAMES);
  run.push(d / FRAMES);
}

const q = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const fmt = (v) => v.toFixed(2).padStart(8);
console.log(
  `${CIRCLES} translucent circles, fill + stroke, ${W}x${H} @2x; ` +
    `${ROUNDS} interleaved rounds x ${FRAMES} frames (ms per frame)`,
);
console.log(
  `${'mode'.padEnd(8)}${'min'.padStart(8)}${'p50'.padStart(8)}${'max'.padStart(8)}`,
);
for (const m of names) {
  const xs = samples[m];
  console.log(
    `${m.padEnd(8)}${fmt(Math.min(...xs))}${fmt(q(xs, 0.5))}${fmt(Math.max(...xs))}`,
  );
}
console.log(
  `${'encode'.padEnd(8)}${fmt(Math.min(...enc))}${fmt(q(enc, 0.5))}${fmt(Math.max(...enc))}`,
);
console.log(
  `${'native'.padEnd(8)}${fmt(Math.min(...run))}${fmt(q(run, 0.5))}${fmt(Math.max(...run))}` +
    '   (the ctxDrawList call: CoreGraphics)',
);
const cg = q(run, 0.5);
console.log(
  `outside CoreGraphics, p50: calls ${(q(samples.calls, 0.5) - cg).toFixed(2)} ms, ` +
    `list ${(q(samples.list, 0.5) - cg).toFixed(2)} ms`,
);
const sep = Math.max(...samples.list) < Math.min(...samples.calls);
console.log(
  `list vs calls: p50 ${(q(samples.calls, 0.5) / q(samples.list, 0.5)).toFixed(2)}x, ` +
    (sep ? 'fully separated' : 'ranges overlap'),
);
native.releaseSurface(surface);
