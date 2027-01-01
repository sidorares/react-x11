// The 2d context's path fills and clips (src/wayland/context2d.js) against a
// real GPU: coverage-rasterised fills are antialiased, stencil clips are
// exact, nested clips intersect, and `restore()` drops them. The pixels are
// read back with `getImageData`, so the assertions are on what a frame
// would have carried.
//
// Needs a render node (x11-dri's `Gpu`), which CI does not have: the tests
// skip where `probe()` says no, and run on any Linux box with /dev/dri.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { WaylandContext2D } from '../../src/wayland/context2d.js';
import { releaseDevice } from '../../src/wayland/device.js';
import { GLTarget } from '../../src/wayland/target.js';

const require = createRequire(import.meta.url);

function openGpu() {
  let dri;
  try {
    dri = require('x11-dri');
  } catch {
    return null;
  }
  try {
    const probe = dri.probe();
    if (probe.gbm !== true || probe.egl !== true || probe.gles !== true)
      return null;
    const gpu = new dri.Gpu({
      format: dri.FORMAT.ARGB8888,
      depthSize: 16,
      stencilSize: 8,
    });
    const holder = gpu.createSurface(1, 1);
    gpu.makeCurrent(holder);
    return { dri, gpu, holder };
  } catch {
    return null;
  }
}

const SIZE = 64;

function makeContext(env) {
  const target = new GLTarget(env.gpu.gl, {
    width: SIZE,
    height: SIZE,
    stencil: true,
  });
  const ctx = new WaylandContext2D(env.gpu.gl, { fontManager: null, target });
  ctx.init();
  return { ctx, target };
}

/** Straight-alpha RGBA of one pixel, after ending the frame. */
function pixel(ctx, x, y) {
  return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

function fresh(ctx) {
  ctx.begin(SIZE, SIZE);
  ctx.clearRect(0, 0, SIZE, SIZE);
}

const env = openGpu();
const skip = env ? false : 'no GPU render node on this machine';

test(
  'a path fill is antialiased at its edge and solid inside',
  { skip },
  () => {
    const { ctx, target } = makeContext(env);
    fresh(ctx);
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(SIZE, 0);
    ctx.lineTo(0, SIZE);
    ctx.closePath();
    ctx.fill();
    ctx.end();
    assert.deepEqual(pixel(ctx, 10, 10), [255, 0, 0, 255], 'inside');
    assert.equal(pixel(ctx, 40, 40)[3], 0, 'outside');
    // the pixel whose centre sits on the diagonal is half covered
    const edge = pixel(ctx, 31, 32)[3];
    assert.ok(edge > 40 && edge < 215, `edge coverage ${edge} is partial`);
    assert.equal(ctx.shapeStats.paths, 1);
    ctx.destroy();
    target.destroy();
  },
);

test('even-odd leaves the hole', { skip }, () => {
  const { ctx, target } = makeContext(env);
  fresh(ctx);
  ctx.fillStyle = '#00ff00';
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.lineTo(56, 8);
  ctx.lineTo(56, 56);
  ctx.lineTo(8, 56);
  ctx.closePath();
  ctx.moveTo(24, 24);
  ctx.lineTo(40, 24);
  ctx.lineTo(40, 40);
  ctx.lineTo(24, 40);
  ctx.closePath();
  ctx.fill('evenodd');
  ctx.end();
  assert.deepEqual(pixel(ctx, 12, 12), [0, 255, 0, 255], 'ring');
  assert.equal(pixel(ctx, 32, 32)[3], 0, 'hole');
  ctx.destroy();
  target.destroy();
});

test('even-odd leaves the hole in a path of rects alone', { skip }, () => {
  // `rect` and `roundRect` paths fill analytically, a shape at a time, which
  // has no fill rule in it: a ring drawn as one rect inside another came out
  // solid, and so did every rounded CSS border drawn that way.
  const { ctx, target } = makeContext(env);
  const ring = (add) => {
    fresh(ctx);
    ctx.fillStyle = '#00ff00';
    ctx.beginPath();
    add();
    ctx.fill('evenodd');
    ctx.end();
    assert.deepEqual(pixel(ctx, 12, 32), [0, 255, 0, 255], 'ring');
    assert.equal(pixel(ctx, 32, 32)[3], 0, 'hole');
  };
  ring(() => {
    ctx.rect(8, 8, 48, 48);
    ctx.rect(24, 24, 16, 16);
  });
  ring(() => {
    ctx.roundRect(8, 8, 48, 48, 12);
    ctx.roundRect(20, 20, 24, 24, 6);
  });
  ctx.destroy();
  target.destroy();
});

test('a rounded clip is exact, not its bounding box', { skip }, () => {
  const { ctx, target } = makeContext(env);
  fresh(ctx);
  ctx.beginPath();
  ctx.roundRect(0, 0, SIZE, SIZE, SIZE / 2); // a circle
  ctx.clip();
  ctx.fillStyle = '#0000ff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.end();
  assert.deepEqual(pixel(ctx, 32, 32), [0, 0, 255, 255], 'centre');
  assert.deepEqual(pixel(ctx, 1, 32), [0, 0, 255, 255], 'left middle');
  assert.equal(pixel(ctx, 1, 1)[3], 0, 'outside the corner');
  assert.equal(pixel(ctx, 62, 62)[3], 0, 'outside the far corner');
  assert.equal(ctx.clipApproximations, 0);
  ctx.destroy();
  target.destroy();
});

test('nested clips intersect, and restore() drops them', { skip }, () => {
  const { ctx, target } = makeContext(env);
  fresh(ctx);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, SIZE, SIZE, SIZE / 2); // the circle
  ctx.clip();
  ctx.beginPath();
  ctx.rect(0, 0, 32, SIZE); // the left half: a scissor
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(SIZE, 0);
  ctx.lineTo(0, SIZE);
  ctx.closePath(); // the upper-left triangle: a second stencil clip
  ctx.clip();
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.restore();
  // no clip left: a second fill reaches everywhere
  ctx.fillStyle = 'rgba(0, 0, 255, 1)';
  ctx.fillRect(0, 0, 8, 8);
  ctx.end();
  assert.deepEqual(pixel(ctx, 16, 20), [255, 0, 0, 255], 'in all three');
  assert.equal(pixel(ctx, 40, 10)[3], 0, 'right half is out (scissor)');
  assert.equal(pixel(ctx, 20, 50)[3], 0, 'below the diagonal is out');
  assert.equal(pixel(ctx, 12, 12)[0], 255, 'inside the circle');
  assert.deepEqual(pixel(ctx, 1, 1), [0, 0, 255, 255], 'after restore');
  ctx.destroy();
  target.destroy();
});

test('a clip survives a flush and a foreign-GL state restore', { skip }, () => {
  const { ctx, target } = makeContext(env);
  fresh(ctx);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(SIZE, 0);
  ctx.lineTo(0, SIZE);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.flush();
  // what a <glarea> leaves behind
  const gl = env.gpu.gl;
  gl.disable(gl.STENCIL_TEST);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  ctx.restoreGLState();
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.end();
  assert.deepEqual(pixel(ctx, 10, 10), [0, 255, 0, 255], 'inside, green');
  assert.equal(pixel(ctx, 50, 50)[3], 0, 'still clipped');
  ctx.destroy();
  target.destroy();
});

// The flat rectangle list is what `Render.FillRectangles` takes on the wire,
// and what every batching caller in react-x11 builds — selection bands, the
// small-text strip, preedit underlines. Read as one rectangle per element it
// painted nothing, and nothing is what `pure.test.js` cannot see: these are
// the pixels (#564).
test(
  'fillRects paints the flat list, the same as the nested one',
  { skip },
  () => {
    const { ctx, target } = makeContext(env);
    fresh(ctx);
    ctx.fillStyle = '#ff0000';
    ctx.fillRects([0, 0, 16, 16, 32, 32, 16, 16]);
    ctx.fillStyle = '#00ff00';
    ctx.fillRects([
      [0, 32, 16, 16],
      [32, 0, 16, 16],
    ]);
    ctx.end();
    assert.deepEqual(pixel(ctx, 8, 8), [255, 0, 0, 255], 'flat, first');
    assert.deepEqual(pixel(ctx, 40, 40), [255, 0, 0, 255], 'flat, second');
    assert.deepEqual(pixel(ctx, 8, 40), [0, 255, 0, 255], 'nested, first');
    assert.deepEqual(pixel(ctx, 40, 8), [0, 255, 0, 255], 'nested, second');
    assert.equal(pixel(ctx, 24, 24)[3], 0, 'between them, untouched');
    ctx.destroy();
    target.destroy();
  },
);

test('a stroke is antialiased', { skip }, () => {
  const { ctx, target } = makeContext(env);
  fresh(ctx);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 32.5);
  ctx.lineTo(SIZE, 32.5);
  ctx.stroke();
  ctx.end();
  assert.equal(pixel(ctx, 20, 32)[3], 255, 'on the line');
  assert.equal(pixel(ctx, 20, 31)[3], 0, 'above');
  assert.equal(pixel(ctx, 20, 33)[3], 0, 'below');
  fresh(ctx);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(SIZE, SIZE);
  ctx.stroke();
  ctx.end();
  const beside = pixel(ctx, 32, 31)[3];
  assert.ok(beside > 0 && beside < 255, `diagonal edge ${beside} is partial`);
  ctx.destroy();
  target.destroy();
});

test(
  'restoreGLState() draws what was still buffered under the restored state',
  { skip },
  () => {
    const { ctx, target } = makeContext(env);
    fresh(ctx);
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, SIZE, SIZE); // buffered, not flushed
    // what a <glarea> leaves behind, with a batch still in hand: another
    // framebuffer bound and a blend function that would halve the quad
    const gl = env.gpu.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    ctx.restoreGLState();
    ctx.end();
    assert.deepEqual(pixel(ctx, 32, 32), [255, 0, 0, 255], 'landed, opaque');
    ctx.destroy();
    target.destroy();
  },
);

test.after(() => {
  if (!env) return;
  try {
    env.holder.destroy();
  } catch {
    /* gone */
  }
});

test(
  'glyphs placed in a run that grows the atlas are all drawn',
  { skip },
  () => {
    // 400 distinct 30px glyphs: the first 512² atlas holds 256, so it grows in
    // the middle of the run and flushes the quads it already holds first.
    // Those glyphs were only in the CPU copy; drawn before an upload they
    // sampled nothing and came out transparent — "garbled text". Every glyph
    // is at its own place, so a lost one cannot be hidden by a later one.
    const size = 512;
    const target = new GLTarget(env.gpu.gl, { width: size, height: size });
    const ctx = new WaylandContext2D(env.gpu.gl, { fontManager: null, target });
    ctx.init();
    const font = {
      key: 'test-solid-squares',
      rasterize: () => ({
        width: 30,
        height: 30,
        left: 0,
        top: -30,
        data: new Uint8Array(30 * 30).fill(255),
      }),
    };
    const glyphs = [];
    for (let i = 0; i < 400; i++) {
      glyphs.push({
        id: i + 1,
        x: (i % 20) * 25,
        y: Math.floor(i / 20) * 25 + 30,
      });
    }
    ctx.begin(size, size);
    ctx.clearRect(0, 0, size, size);
    ctx.drawTextRuns([{ font, size: 30, glyphs, color: '#ffffff' }]);
    ctx.end();
    assert.ok(ctx.atlas.size > 512, 'the atlas grew during the run');
    for (const [x, y] of [
      [5, 5], // the first glyph, placed before the atlas grew
      [130, 105],
      [255, 255],
      [490, 490], // the last, placed after
    ]) {
      assert.deepEqual(pixel(ctx, x, y), [255, 255, 255, 255], `at ${x},${y}`);
    }
    ctx.destroy();
    target.destroy();
  },
);

test(
  'the documented drawGlyphs spelling inks glyphs in the solid it names',
  { skip },
  () => {
    // What a caller that positions its own glyphs writes on every backend:
    // `drawGlyphs(ctx.Render.PictOp.Over, ctx.createSolidPicture(…), runs)`.
    // With no `createSolidPicture` here that call threw, and the feature
    // test callers wrote instead came back false and drew a frame with
    // every cell in its colour and no text in any of them (issue #565).
    const { ctx, target } = makeContext(env);
    fresh(ctx);
    const font = {
      key: 'test-solid-squares',
      rasterize: () => ({
        width: 10,
        height: 10,
        left: 0,
        top: -10,
        data: new Uint8Array(10 * 10).fill(255),
      }),
    };
    ctx.fillStyle = '#00ff00'; // not the ink: the source names it
    ctx.drawGlyphs(ctx.Render.PictOp.Over, ctx.createSolidPicture(1, 0, 0, 1), [
      {
        run: {
          font,
          size: 10,
          glyphs: [
            { id: 1, ax: 12 },
            { id: 2, ax: 12 },
          ],
        },
        x: 4,
        y: 14,
      },
    ]);
    ctx.end();
    assert.deepEqual(pixel(ctx, 8, 8), [255, 0, 0, 255], 'the first glyph');
    assert.deepEqual(
      pixel(ctx, 20, 8),
      [255, 0, 0, 255],
      'the second, a pen advance along',
    );
    assert.equal(pixel(ctx, 15, 8)[3], 0, 'the gap between them');
    ctx.destroy();
    target.destroy();
  },
);

// Deleting a program detaches its shaders and leaves them (GLES 3.0, 7.3):
// the two a context's program was linked from were never deleted, so each
// context — a window's, and every offscreen surface's — left two shader
// objects in the driver. Flagged for deletion after the link, they go with
// the program.
test("a context's shaders go with it", { skip }, () => {
  const { gl } = env.gpu;
  const { ctx, target } = makeContext(env);
  const shaders = gl.getAttachedShaders(ctx._program);
  assert.equal(shaders.length, 2, 'linked from two');
  ctx.destroy();
  target.destroy();
  for (const sh of shaders) {
    assert.equal(gl.isShader(sh), false, 'and neither is left');
  }
});

/** A font of squares of one coverage, counting what it rasterised. */
function squares(px, coverage = 255) {
  const font = {
    key: `test-squares-${px}-${coverage}`,
    rasterised: 0,
    rasterize: () => {
      font.rasterised++;
      return {
        width: px,
        height: px,
        left: 0,
        top: -px,
        data: new Uint8Array(px * px).fill(coverage),
      };
    },
  };
  return font;
}

// The glyph atlas is the device's, not the context's: every offscreen
// surface's context began with an empty one and rasterised every glyph it
// drew again, which <Html> paid at each width of a resize.
test('two contexts on one device rasterise a glyph once', { skip }, () => {
  const a = makeContext(env);
  const b = makeContext(env);
  assert.equal(a.ctx.atlas, b.ctx.atlas, 'one atlas');
  const font = squares(8);
  const run = {
    font,
    size: 8,
    color: '#ffffff',
    glyphs: [1, 2, 3].map((id, i) => ({ id, x: 4 + i * 12, y: 20 })),
  };
  for (const { ctx } of [a, b]) {
    fresh(ctx);
    ctx.drawTextRuns([run]);
    ctx.end();
    assert.deepEqual(pixel(ctx, 30, 16), [255, 255, 255, 255], 'drawn');
  }
  assert.equal(font.rasterised, 3, 'each glyph once, for both');
  for (const { ctx, target } of [a, b]) {
    ctx.destroy();
    target.destroy();
  }
});

// A context may keep a batch across foreign GL with no owner at all
// (`releaseDevice`): a <glarea>'s frame comes between its draws and its
// `restoreGLState`. If another context grows the shared atlas meanwhile,
// the kept glyph quads name a texture that is gone — so the atlas draws
// every context's glyph batch before it grows, owner or not.
test(
  'a glyph batch kept across foreign GL is drawn before another context grows the atlas',
  { skip },
  () => {
    const a = makeContext(env);
    const size = 512;
    const btarget = new GLTarget(env.gpu.gl, { width: size, height: size });
    const b = new WaylandContext2D(env.gpu.gl, {
      fontManager: null,
      target: btarget,
    });
    b.init();
    const small = squares(10);
    fresh(a.ctx);
    a.ctx.drawTextRuns([
      {
        font: small,
        size: 10,
        color: '#ffffff',
        glyphs: [{ id: 1, x: 10, y: 30 }],
      },
    ]);
    // foreign GL drew, and said so
    releaseDevice(env.gpu.gl);
    const atlasSize = b.atlas.size;
    // Another coverage than the kept glyph's. The driver may hand the
    // deleted atlas texture's name to the new one, and then a stale quad
    // samples one of these where its glyph was — so a solid white run here
    // would hide the stale quad behind a white square of its own.
    const big = squares(30, 100);
    const glyphs = [];
    for (let i = 0; i < 400; i++) {
      glyphs.push({
        id: i + 1,
        x: (i % 20) * 25,
        y: Math.floor(i / 20) * 25 + 30,
      });
    }
    b.begin(size, size);
    b.clearRect(0, 0, size, size);
    b.drawTextRuns([{ font: big, size: 30, glyphs, color: '#ffffff' }]);
    b.end();
    assert.ok(b.atlas.size > atlasSize, 'the atlas grew');
    a.ctx.restoreGLState();
    a.ctx.end();
    assert.deepEqual(
      pixel(a.ctx, 14, 25),
      [255, 255, 255, 255],
      'the kept glyph',
    );
    assert.deepEqual(
      pixel(b, 490, 490),
      [255, 255, 255, 100],
      'the last of the run, at its coverage',
    );
    a.ctx.destroy();
    a.target.destroy();
    b.destroy();
    btarget.destroy();
  },
);

// A context's vertex array starts small and grows as it draws, where it
// was as large as a batch can be for every surface, however little it drew.
test('a context draws more quads than it first had room for', { skip }, () => {
  const { ctx, target } = makeContext(env);
  fresh(ctx);
  ctx.fillStyle = '#ffffff';
  for (let y = 0; y < SIZE; y += 2) {
    for (let x = 0; x < SIZE; x += 2) ctx.fillRect(x, y, 1, 1);
  }
  ctx.end();
  for (const [x, y] of [
    [0, 0],
    [32, 32],
    [SIZE - 2, SIZE - 2],
  ]) {
    assert.deepEqual(pixel(ctx, x, y), [255, 255, 255, 255], `at ${x},${y}`);
  }
  assert.equal(pixel(ctx, 1, 1)[3], 0, 'and nothing between');
  ctx.destroy();
  target.destroy();
});

// ---- patterns ---------------------------------------------------------------

/** A 2×2 straight-RGBA image: red, green / blue, white. */
function quadTile() {
  return {
    width: 2,
    height: 2,
    data: new Uint8ClampedArray([
      255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
    ]),
  };
}

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const WHITE = [255, 255, 255, 255];
const NONE = [0, 0, 0, 0];

test(
  'a repeating pattern tiles its image across a fill, pixel for pixel',
  { skip },
  () => {
    const { ctx } = makeContext(env);
    fresh(ctx);
    ctx.fillStyle = ctx.createPattern(quadTile(), 'repeat');
    ctx.fillRect(0, 0, 8, 8);
    assert.deepEqual(pixel(ctx, 0, 0), RED);
    assert.deepEqual(pixel(ctx, 1, 0), GREEN);
    assert.deepEqual(pixel(ctx, 0, 1), BLUE);
    assert.deepEqual(pixel(ctx, 1, 1), WHITE);
    assert.deepEqual(pixel(ctx, 6, 0), RED, 'repeated along x');
    assert.deepEqual(pixel(ctx, 1, 7), WHITE, 'and along y');
    assert.deepEqual(pixel(ctx, 9, 9), NONE, 'and only inside the fill');
  },
);

test('repeat-x and no-repeat repeat only where they say', { skip }, () => {
  const { ctx } = makeContext(env);
  fresh(ctx);
  ctx.fillStyle = ctx.createPattern(quadTile(), 'repeat-x');
  ctx.fillRect(0, 0, 8, 8);
  assert.deepEqual(pixel(ctx, 4, 1), BLUE, 'along x');
  assert.deepEqual(pixel(ctx, 4, 2), NONE, 'not along y');
  fresh(ctx);
  ctx.fillStyle = ctx.createPattern(quadTile(), 'no-repeat');
  ctx.fillRect(0, 0, 8, 8);
  assert.deepEqual(pixel(ctx, 1, 1), WHITE);
  assert.deepEqual(pixel(ctx, 2, 0), NONE);
  assert.deepEqual(pixel(ctx, 0, 2), NONE);
});

test('a pattern is laid down in the space it is filled in', { skip }, () => {
  const { ctx } = makeContext(env);
  fresh(ctx);
  ctx.fillStyle = ctx.createPattern(quadTile(), 'repeat');
  ctx.translate(1, 0);
  ctx.fillRect(0, 0, 4, 2);
  assert.deepEqual(pixel(ctx, 1, 0), RED, 'its origin moved with the fill');
  assert.deepEqual(pixel(ctx, 2, 0), GREEN);
});

test('a pattern fills a path', { skip }, () => {
  const { ctx } = makeContext(env);
  fresh(ctx);
  ctx.fillStyle = ctx.createPattern(quadTile(), 'repeat');
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(SIZE, 0);
  ctx.lineTo(0, SIZE);
  ctx.closePath();
  ctx.fill();
  assert.deepEqual(pixel(ctx, 4, 4), RED, 'inside, on the tile');
  assert.deepEqual(pixel(ctx, 5, 5), WHITE);
  assert.deepEqual(pixel(ctx, 60, 60), NONE, 'and nothing outside');
});

test(
  'a surface a context drew into is a pattern the right way up',
  { skip },
  () => {
    const tile = new GLTarget(env.gpu.gl, {
      width: 4,
      height: 4,
      stencil: true,
    });
    const on = new WaylandContext2D(env.gpu.gl, {
      fontManager: null,
      target: tile,
    });
    on.init();
    on.begin(4, 4);
    on.clearRect(0, 0, 4, 4);
    on.fillStyle = '#ff0000';
    on.fillRect(0, 0, 1, 1); // one dot, top left
    on.end();
    const { ctx } = makeContext(env);
    fresh(ctx);
    const pattern = ctx.createPattern(tile, 'repeat');
    assert.ok(pattern, 'a render target makes a pattern');
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, 8, 8);
    assert.deepEqual(pixel(ctx, 0, 0), RED);
    assert.deepEqual(pixel(ctx, 4, 4), RED, 'every tile');
    assert.deepEqual(pixel(ctx, 0, 3), NONE, 'not flipped');
    on.destroy();
    tile.destroy();
  },
);

test(
  'createPattern answers null for an image with nothing in it, and throws for a repetition it does not know',
  { skip },
  () => {
    const { ctx } = makeContext(env);
    assert.equal(
      ctx.createPattern(
        { width: 0, height: 0, data: new Uint8ClampedArray() },
        'repeat',
      ),
      null,
    );
    assert.throws(() => ctx.createPattern(quadTile(), 'sideways'), SyntaxError);
    assert.ok(ctx.createPattern(quadTile(), null), 'null is repeat');
    assert.ok(ctx.createPattern(quadTile(), ''), 'and so is the empty string');
  },
);
