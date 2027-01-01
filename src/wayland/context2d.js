// Tier D's 2d context: canvas-shaped drawing that ends up as GLES draw calls.
//
// This is the piece the RFC calls the largest workstream, and the shape it
// takes here is worth stating because it is not the obvious one.
//
// **Analytic shapes first, stencil second.** A rounded rectangle — which is
// most of what a UI draws — is a signed distance field evaluated in the
// fragment shader: antialiased without multisampling, and batched, so every
// box in a window can share one draw call. Arbitrary paths (SVG, custom
// canvas drawing) go the conventional way, stencil-then-cover: the flattened
// path's winding is counted into the stencil attachment of the render target
// (target.js), then a quad over its bounds is drawn wherever the count is
// non-zero. That path is aliased for now; the stencil bits it needs came with
// x11-dri 0.8.0 and the target's own renderbuffer.
//
// **One shader, batched by mode.** Vertices carry position, texture
// coordinates, a premultiplied colour and four shape parameters; per-batch
// uniforms pick how the fragment shader reads them. A batch flushes when the
// mode, the texture, the texture's byte layout or the scissor changes, which
// for a widget UI means a handful of draw calls for a whole window.
//
// **Transforms on the CPU.** The matrix is applied as vertices are emitted
// rather than sent as a uniform, so a translate does not break a batch. A UI
// emits thousands of vertices per frame, not millions.
//
// **Clipping is the scissor.** Rectangular clips — a scroll pane, a list row,
// a text field — are exact. A non-rectangular clip falls back to its bounding
// box, which over-paints rather than under-paints; `clipApproximations`
// counts them.
//
// **Three pixel layouts, one texture path.** ntk's `Image` is premultiplied
// BGRA (it was made for XRender), canvas `ImageData` is straight RGBA (the
// spec), and a render target is premultiplied RGBA (ours). Converting on the
// CPU would cost a pass per upload; the fragment shader swizzles instead,
// selected per batch.
//
// **Text is ntk's up to the last inch.** `drawGlyphs` is the contract
// `TextLayout.draw` calls, and everything before it — matching, shaping,
// bidi, line breaking — is the same code the X11 backend runs. Only the
// composite changes: an A8 atlas texture instead of a server glyph set.

import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { cssColor } from 'ntk/color';
import { Image as NtkImage } from 'ntk/image';
import { Path2D } from 'ntk/path';
import { glDevice } from './device.js';
import { GlyphAtlas } from './glyphatlas.js';
import { GLTarget } from './target.js';

// ntk's exports map hides lib/path.js, and `flattenPath` is what turns a
// Path2D into device-space polygons — reach it by file.
const require = createRequire(import.meta.url);
const ntkLib = path.dirname(require.resolve('ntk'));
const { flattenPath } = await import(
  pathToFileURL(path.join(ntkLib, 'path.js'))
);
const { rasterizePolys } = await import(
  pathToFileURL(path.join(ntkLib, 'rasterize.js'))
);

const MODE_SOLID = 0;
const MODE_TEXTURE = 1;
const MODE_GLYPH = 2;
const MODE_RRECT = 3;
const MODE_GRADIENT = 4;
/** A texture read through a projection: `vParams` is (s/w, t/w, 1/w). */
const MODE_PROJECTIVE = 5;
/** A pattern: an image laid down from the fragment's device position. */
const MODE_PATTERN = 6;

/**
 * The stencil buffer, shared between two uses: bit 7 is the clip (set where
 * drawing may land while a non-rectangular clip is in force) and the low
 * seven bits are the winding count stencil-then-cover works in. A path's
 * passes write with `WINDING_MASK` and never disturb the clip; the clip's
 * passes write with `CLIP_BIT` and leave the counts to their cleanup.
 */
const CLIP_BIT = 0x80;
const WINDING_MASK = 0x7f;
/**
 * The largest fill the CPU rasteriser takes (see `_fillCoverage`): a
 * 512×512 raster is well under a millisecond; a screen-sized one is not, and
 * it goes through the stencil instead.
 */
const COVERAGE_MAX_PIXELS = 512 * 512;

/** `uSwizzle`: how the bound texture's bytes are to be read. */
const SWIZZLE_RGBA = 0; // premultiplied RGBA (render targets)
const SWIZZLE_BGRA = 1; // premultiplied BGRA (ntk Image)
const SWIZZLE_STRAIGHT = 2; // straight RGBA (ImageData)

/** floats per vertex: pos(2) uv(2) color(4) params(4) */
const STRIDE = 12;
const MAX_VERTS = 6 * 4096;
/** What a context's vertex array starts at: a surface that draws a handful
 *  of quads should not pay for the window's batch. */
const FIRST_VERTS = 6 * 64;
const TRI = [0, 1, 2, 0, 2, 3];

const VERT = `
attribute vec2 aPos;
attribute vec2 aUV;
attribute vec4 aColor;
attribute vec4 aParams;
uniform vec2 uViewport;
varying vec2 vUV;
varying vec4 vColor;
varying vec4 vParams;
void main() {
  vUV = aUV;
  vColor = aColor;
  vParams = aParams;
  // Device pixels (y down, origin top-left) to clip space (y up).
  gl_Position = vec4(aPos.x / uViewport.x * 2.0 - 1.0,
                     1.0 - aPos.y / uViewport.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `
precision mediump float;
varying vec2 vUV;
varying vec4 vColor;
// highp: in MODE_PROJECTIVE these are texture coordinates over w, divided
// per fragment, and half floats would put a large texture a pixel out
varying highp vec4 vParams;
uniform int uMode;
uniform int uSwizzle;
uniform sampler2D uTex;
// highp to match the vertex stage's default: GLSL ES links a uniform used in
// both stages only when their precisions agree, and device coordinates past
// 2048 need the range anyway.
uniform highp vec2 uViewport;
uniform int uGradKind;
uniform vec4 uGradA;
uniform vec4 uGradB;
// a pattern: device position to its pixels (the inverse transform it is
// filled under, a b c d and then e f), its size, and which axes repeat (1 x,
// 2 y) and whether its rows run bottom up (4: a render target)
uniform highp vec4 uPatInv;
uniform highp vec4 uPatOff;
uniform int uPatFlags;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec4 sampleTex(vec2 uv) {
  vec4 c = texture2D(uTex, uv);
  if (uSwizzle == 1) c = c.bgra;
  else if (uSwizzle == 2) c = vec4(c.rgb * c.a, c.a);
  return c;
}

void main() {
  if (uMode == 0) {
    gl_FragColor = vColor;
  } else if (uMode == 1) {
    gl_FragColor = vColor * sampleTex(vUV);
  } else if (uMode == 2) {
    gl_FragColor = vColor * texture2D(uTex, vUV).r; // an R8 atlas
  } else if (uMode == 3) {
    // vUV is the offset from the rect centre, in pixels; vParams.w selects
    // fill (0), stroke of that width (> 0) or a shadow feathered by that
    // much (< 0).
    float d = sdRoundBox(vUV, vParams.xy, vParams.z);
    float w = vParams.w;
    float a;
    if (w > 0.0) a = 1.0 - smoothstep(w * 0.5 - 0.5, w * 0.5 + 0.5, abs(d));
    else if (w < 0.0) a = 1.0 - smoothstep(w, -w, d);
    else a = 1.0 - smoothstep(-0.5, 0.5, d);
    gl_FragColor = vColor * a;
  } else if (uMode == 5) {
    // Interpolated across the quad in the plane of the screen, s/w, t/w and
    // 1/w are each exact, and so is their quotient: a texture in perspective.
    gl_FragColor = vColor * sampleTex(vParams.xy / vParams.z);
  } else if (uMode == 6) {
    // A pattern, from the fragment's device position as a gradient is, so
    // any shape can be filled with one: back through the transform it was
    // filled under to its own pixels, wrapped along the axes it repeats on
    // and clear off the ones it does not, and read at the centre of the
    // texel it lands in, so a tile drawn at its own size lands pixel for
    // pixel — a grid's dots do not smear across a seam.
    highp vec2 p = vec2(gl_FragCoord.x, uViewport.y - gl_FragCoord.y);
    highp vec2 q = vec2(uPatInv.x * p.x + uPatInv.z * p.y + uPatOff.x,
                        uPatInv.y * p.x + uPatInv.w * p.y + uPatOff.y);
    highp vec2 size = uPatOff.zw;
    highp vec2 t = q / size;
    float flags = float(uPatFlags);
    if (mod(flags, 2.0) >= 1.0) t.x = fract(t.x);
    if (mod(floor(flags / 2.0), 2.0) >= 1.0) t.y = fract(t.y);
    if (t.x < 0.0 || t.x >= 1.0 || t.y < 0.0 || t.y >= 1.0) {
      gl_FragColor = vec4(0.0);
    } else {
      t = (floor(t * size) + 0.5) / size;
      if (flags >= 4.0) t.y = 1.0 - t.y;
      gl_FragColor = vColor * sampleTex(t);
    }
  } else {
    // Gradients are evaluated per fragment from its device position, so any
    // shape — a cover quad over a path included — can be filled with one.
    vec2 p = vec2(gl_FragCoord.x, uViewport.y - gl_FragCoord.y);
    float t;
    if (uGradKind == 0) {
      vec2 d = uGradB.xy - uGradA.xy;
      float l = dot(d, d);
      t = l > 0.0 ? dot(p - uGradA.xy, d) / l : 0.0;
    } else {
      float r0 = uGradA.z;
      float r1 = uGradB.x;
      float dist = length(p - uGradA.xy);
      t = r1 > r0 ? (dist - r0) / (r1 - r0) : 0.0;
    }
    gl_FragColor = vColor * texture2D(uTex, vec2(clamp(t, 0.0, 1.0), 0.5));
  }
}`;

// ---- small helpers ----------------------------------------------------------

/** A 2x3 affine matrix in canvas order [a b c d e f]. */
const IDENTITY = Object.freeze([1, 0, 0, 1, 0, 0]);

function mul(m, n) {
  // m × n, where n is applied first (canvas semantics for ctx.transform)
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function applyX(m, x, y) {
  return m[0] * x + m[2] * y + m[4];
}
function applyY(m, x, y) {
  return m[1] * x + m[3] * y + m[5];
}
function isAxisAligned(m) {
  return m[1] === 0 && m[2] === 0;
}
/** the uniform scale a matrix applies, for stroke widths */
function scaleOf(m) {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

/**
 * The Render ops a `drawGlyphs` call can name, numbered as XRender numbers
 * them — the same table the native backends answer (`src/backend/context2d.js`),
 * so `ctx.Render.PictOp.Over` reads the same on every backend. The op is
 * ignored here: text composites Over, and for the opaque inks text uses Src
 * and Over agree.
 */
const RENDER = Object.freeze({ PictOp: Object.freeze({ Src: 1, Over: 3 }) });

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

const colorCache = new Map();

/**
 * Parse a CSS-ish colour into premultiplied 0..1 RGBA. Memoised: the
 * renderer above resolves palettes long before a paint call, so a frame sees
 * a few dozen distinct strings thousands of times.
 */
export function parseColor(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return BLACK;
  const hit = colorCache.get(value);
  if (hit) return hit;
  const c = parseColorUncached(value);
  if (colorCache.size > 4096) colorCache.clear();
  colorCache.set(value, c);
  return c;
}

const BLACK = Object.freeze([0, 0, 0, 1]);
const CLEAR = Object.freeze([0, 0, 0, 0]);
const OPAQUE = Object.freeze([1, 1, 1, 1]);

// ntk's parser, which is the one the other backends read a colour with, so
// one spelling paints one colour everywhere: this context had a parser of its
// own, which knew fifteen names and painted `tomato` black. What is not a
// colour is black here, as it is in the shared context, and core does not
// hand one over from a style (`isColor` in src/styles.js).
function parseColorUncached(value) {
  const s = value.trim();
  // SVG's word for no paint, which this context has always read as clear
  if (s === 'none') return CLEAR;
  const c = cssColor(s);
  return c ? Object.freeze(c) : BLACK;
}

/**
 * A gradient: stops, and a 256-texel ramp texture baked from them on first
 * use. Interpolated premultiplied, which is what keeps a fade to transparent
 * from passing through grey.
 */
/**
 * The textures made for a gradient or an image are found by the object, in
 * a WeakMap — and a WeakMap cannot say when its key goes, so its entry went
 * with the key and the texture stayed in the driver. A page that makes its
 * gradients as it paints made a texture a paint, and every surface context
 * left behind what it had uploaded. Each is registered here and deleted
 * when its key is collected, unless the context that made it was destroyed
 * first and deleted it then (`made` is that context's set, which is all the
 * registration holds of it).
 */
const textureReaper = new FinalizationRegistry(({ gl, tex, made }) => {
  if (!made.delete(tex)) return;
  try {
    gl.deleteTexture(tex);
  } catch {
    // the device went first
  }
});

/**
 * What the contexts on one device share (device.js): the program and its
 * locations, the GL buffer a batch goes up through, and the glyph atlas.
 * Each was a context's own, so every offscreen surface compiled and linked
 * the program, allocated a buffer as large as the window's batch and
 * rasterised every glyph it drew into an empty atlas — a few milliseconds a
 * surface, which <Html> made at every width of a resize. Counted by the
 * contexts that hold it; the last one destroyed deletes it.
 *
 * Not the vertex array: the device's owner is the only context with quads
 * buffered, but `releaseDevice` lets a context keep a batch across foreign
 * GL with no owner at all, and another context's quads written into a
 * shared array would land on top of it. Each context keeps its own, grown
 * as it draws. The GL buffer is filled from it immediately before each draw,
 * so sharing that is safe.
 */
function sharedOf(device, gl) {
  if (device.shared) return device.shared;
  const atlas = new GlyphAtlas(gl);
  const shared = {
    refs: 0,
    program: null,
    loc: null,
    buffer: null,
    atlas,
    /** the contexts with glyph quads buffered against the atlas */
    glyphHolders: new Set(),
  };
  // Quads already buffered against the atlas must be drawn before it lays
  // itself out again under them — every context's, owner or not: drawing
  // one claims the device and puts its own state back first.
  atlas.onBeforeGrow = () => {
    for (const ctx of [...shared.glyphHolders]) ctx._flush();
  };
  device.shared = shared;
  return shared;
}

class Gradient {
  constructor(kind, a) {
    this.kind = kind; // 'linear' | 'radial'
    this.a = a; // linear: [x0,y0,x1,y1]; radial: [cx0,cy0,r0,cx1,cy1,r1]
    this.stops = [];
    this._ramp = null;
    this._baked = 0;
  }

  addColorStop(offset, color) {
    const o = Math.min(1, Math.max(0, Number(offset) || 0));
    this.stops.push({ offset: o, color: parseColor(color) });
    this.stops.sort((p, q) => p.offset - q.offset);
    return this;
  }

  /** the ramp as premultiplied RGBA8, 256 texels */
  ramp() {
    if (this._ramp && this._baked === this.stops.length) return this._ramp;
    const out = new Uint8Array(256 * 4);
    const stops = this.stops.length
      ? this.stops
      : [{ offset: 0, color: CLEAR }];
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let lo = stops[0];
      let hi = stops[stops.length - 1];
      for (let s = 0; s < stops.length - 1; s++) {
        if (t >= stops[s].offset && t <= stops[s + 1].offset) {
          lo = stops[s];
          hi = stops[s + 1];
          break;
        }
      }
      const span = hi.offset - lo.offset;
      const f = span > 0 ? Math.min(1, Math.max(0, (t - lo.offset) / span)) : 0;
      for (let c = 0; c < 4; c++) {
        out[i * 4 + c] = Math.round(
          (lo.color[c] + (hi.color[c] - lo.color[c]) * f) * 255,
        );
      }
    }
    this._ramp = out;
    this._baked = this.stops.length;
    this._dirty = true;
    return out;
  }
}

/**
 * The CSS font shorthand, as much of it as a UI writes:
 * `[style] [weight] size[px|pt] family[, family…]`.
 */
export function parseFont(font) {
  const m = String(font ?? '')
    .trim()
    .match(
      /^(?:(italic|oblique|normal)\s+)?(?:(normal|bold|bolder|lighter|[1-9]00)\s+)?(\d+(?:\.\d+)?)(px|pt)?(?:\s*\/\s*[^\s]+)?\s+(.+)$/i,
    );
  if (!m) return { italic: false, weight: 400, size: 16, family: 'sans-serif' };
  const size = parseFloat(m[3]) * (m[4]?.toLowerCase() === 'pt' ? 4 / 3 : 1);
  const w = (m[2] ?? 'normal').toLowerCase();
  const weight =
    w === 'bold' || w === 'bolder'
      ? 700
      : w === 'lighter'
        ? 300
        : w === 'normal'
          ? 400
          : parseInt(w, 10);
  const family = m[5]
    .split(',')[0]
    .trim()
    .replace(/^["']|["']$/g, '');
  return { italic: /italic|oblique/i.test(m[1] ?? ''), weight, size, family };
}

// ---- the context --------------------------------------------------------------

/**
 * A font's identity for the glyph cache. ntk's `font.key` is its file and
 * face, plus the axis values of a variable-font instance, so Adwaita Sans at
 * 400 and at 700 are two keys. The PostScript name used before is shared by
 * every instance of a variable font and missing from some faces — and two
 * faces with one key share bitmaps, which is text drawn in another face's
 * glyphs. A key ntk derived from the name alone (`mem:#…`) gets the object's
 * identity added.
 */
const fontIds = new WeakMap();
let nextFontId = 1;
const REPETITIONS = new Set(['repeat', 'repeat-x', 'repeat-y', 'no-repeat']);

/**
 * A pattern: an image or a surface, and the axes it repeats along. Its
 * texture is looked up as it is filled rather than made here, so a surface
 * drawn on again after the pattern was made fills with what it holds then,
 * as a canvas pattern of a canvas does.
 */
class Pattern {
  constructor(source, repetition) {
    this.source = source;
    this.repetition = repetition;
    /** its own transform, under the one it is filled with (`setTransform`) */
    this.m = null;
  }

  setTransform(m) {
    this.m = m
      ? [m.a ?? 1, m.b ?? 0, m.c ?? 0, m.d ?? 1, m.e ?? 0, m.f ?? 0]
      : null;
  }
}

function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return null;
  const a = m[3] / det;
  const b = -m[1] / det;
  const c = -m[2] / det;
  const d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

/** A paint that is not a colour: drawn from the fragment's position. */
const isPaint = (style) =>
  style instanceof Gradient || style instanceof Pattern;

function fontKey(font) {
  let id = fontIds.get(font);
  if (!id) fontIds.set(font, (id = `f${nextFontId++}`));
  const key = typeof font.key === 'string' ? font.key : '';
  return key && !key.startsWith('mem:') ? key : `${key}@${id}`;
}

export class WaylandContext2D {
  /**
   * @param {object} gl the GLES entry points
   * @param {object} [opts]
   * @param {object} [opts.fontManager] an ntk FontManager, for `fillText`
   * @param {import('./target.js').GLTarget} [opts.target] where to draw
   * @param {() => void} [opts.makeCurrent] called before this context takes
   *   the device back, for an owner that has to make a GL surface current
   *   first — an offscreen surface, whose context may be drawn through at
   *   any time, not only inside a window's frame
   */
  constructor(gl, { fontManager = null, target = null, makeCurrent } = {}) {
    this.gl = gl;
    this.fontManager = fontManager;
    /** @see ./device.js — the state this context shares with its siblings */
    this._device = glDevice(gl);
    this._shared = sharedOf(this._device, gl);
    this._shared.refs++;
    this._makeCurrent = makeCurrent ?? null;
    // `TextLayout.draw` opens with `ctx.window.app.display.Render` and reads
    // one constant from it. Satisfy the shape rather than fork the layout.
    this.window = { app: { display: { Render: RENDER } } };
    /** the device's glyph atlas (`sharedOf`) */
    this.atlas = this._shared.atlas;
    /** this context's mask atlas, made the first time a fill needs one */
    this._masks = null;
    this._maskSeq = 0;
    /** the non-rectangular clips in force, device space, outermost first */
    this._clipPath = null;
    /** inside a stencil pass: `_flush` leaves the stencil state alone */
    this._stencilling = false;
    this._target = target;

    this.fillStyle = '#000000';
    this.strokeStyle = '#000000';
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.lineJoin = 'miter';
    this.miterLimit = 10;
    this.globalAlpha = 1;
    this.textAlign = 'start';
    this.textBaseline = 'alphabetic';
    this.timestamp = 0;
    this._font = '16px sans-serif';
    this._fontSpec = parseFont(this._font);
    this._fontFace = null;
    this._fontFaceFor = null;

    /** how many non-rectangular clips were approximated by their bbox */
    this.clipApproximations = 0;
    this.shapeStats = { quads: 0, batches: 0, glyphs: 0, paths: 0 };

    this._m = IDENTITY;
    this._stack = [];
    this._clip = null;
    this._path = new Path2D();
    this._rects = [];
    this._rectOnly = true;

    this._width = 0;
    this._height = 0;

    this._verts = new Float32Array(FIRST_VERTS * STRIDE);
    this._n = 0;
    this._mode = MODE_SOLID;
    this._texture = null;
    this._swizzle = SWIZZLE_RGBA;
    this._drew = false;

    this._program = null;
    this._buffer = null;
    this._loc = {};
    /** image object -> { tex, w, h } */
    this._textures = new WeakMap();
    this._gradTex = new WeakMap();
    /** the textures the two maps above hold, for `destroy()` */
    this._madeTextures = new Set();
  }

  /**
   * Path fills that go through the CPU rasteriser land here as A8 masks,
   * drawn like glyphs; emptied every frame, since a mask is one draw. A
   * mask's key is this context's own count (`_maskSeq`), so the atlas is
   * this context's — and only made once a fill needs it.
   */
  get masks() {
    if (!this._masks) {
      this._masks = new GlyphAtlas(this.gl, { size: 256 });
      this._masks.onBeforeGrow = () => this._flush();
    }
    return this._masks;
  }

  // ---- lifecycle --------------------------------------------------------

  /** Take the device's program and buffer, compiling and allocating them
   *  the first time. Context must be current. */
  init() {
    if (this._program) return;
    const shared = this._shared;
    if (!shared.program) this._build(shared);
    this._program = shared.program;
    this._loc = shared.loc;
    this._buffer = shared.buffer;
  }

  /** Compile the program and allocate the vertex buffer the device shares. */
  _build(shared) {
    const gl = this.gl;
    const vs = compile(gl, gl.VERTEX_SHADER, VERT, 'vertex');
    let fs;
    try {
      fs = compile(gl, gl.FRAGMENT_SHADER, FRAG, 'fragment');
    } catch (err) {
      gl.deleteShader(vs);
      throw err;
    }
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    const linked = gl.getProgramParameter(p, gl.LINK_STATUS);
    const log = linked ? '' : gl.getProgramInfoLog(p);
    // The shader objects are ours to delete once the program is linked.
    // Deleting a program detaches its shaders and leaves them (GLES 3.0,
    // 7.3), so every context — a window's, and each offscreen surface's —
    // left two behind, and a resize that makes a surface a frame left two a
    // frame. Deleted while attached, they are flagged and go with the
    // program.
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!linked) {
      gl.deleteProgram(p);
      throw new Error(`2d program failed to link: ${log}`);
    }
    shared.program = p;
    const u = (n) => gl.getUniformLocation(p, n);
    shared.loc = {
      aPos: gl.getAttribLocation(p, 'aPos'),
      aUV: gl.getAttribLocation(p, 'aUV'),
      aColor: gl.getAttribLocation(p, 'aColor'),
      aParams: gl.getAttribLocation(p, 'aParams'),
      uViewport: u('uViewport'),
      uMode: u('uMode'),
      uSwizzle: u('uSwizzle'),
      uTex: u('uTex'),
      uGradKind: u('uGradKind'),
      uGradA: u('uGradA'),
      uGradB: u('uGradB'),
      uPatInv: u('uPatInv'),
      uPatOff: u('uPatOff'),
      uPatFlags: u('uPatFlags'),
    };
    shared.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, shared.buffer);
    // The addon's bufferData takes a TypedArray, not the byte-length
    // overload WebGL also accepts. Allocated once a device, as large as a
    // batch can be; frames use bufferSubData.
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array(MAX_VERTS * STRIDE),
      gl.DYNAMIC_DRAW,
    );
  }

  /** Where this context draws. A window's backing, or a surface's target. */
  attach(target) {
    if (this._target === target) return;
    this._flush();
    this._target = target;
    // The projection and the bound framebuffer both belonged to the old
    // target; the next draw re-establishes them against this one.
    this._release();
  }

  get target() {
    return this._target;
  }

  /**
   * Start a frame. Resets state as a fresh canvas would, binds the target,
   * and sizes the projection to it.
   */
  begin(width, height, timestamp = 0) {
    this.init();
    this._take();
    const t = this._target;
    if (t) {
      t.bind();
      width = t.width;
      height = t.height;
    }
    this._width = width;
    this._height = height;
    this._m = IDENTITY;
    this._stack.length = 0;
    this._clip = null;
    this._path = new Path2D();
    this._rects = [];
    this._rectOnly = true;
    this._n = 0;
    this._drew = false;
    this.timestamp = timestamp;
    this.shapeStats = { quads: 0, batches: 0, glyphs: 0, paths: 0 };
    this.clipApproximations = 0;
    this._clipPath = null;
    this._stencilling = false;
    this._maskSeq = 0;
    this._masks?.reset();
    this._applyState();
    // scratch for paths and clips: a frame starts with it clean
    const gl = this.gl;
    gl.stencilMask(0xff);
    gl.clear(gl.STENCIL_BUFFER_BIT);
  }

  /**
   * The GL state every draw here assumes: the target bound, the projection
   * sized to it, and the rest of the device saying what the shader was
   * written against. `begin()` sets it; `_claim()` sets it again whenever
   * something else has been drawing — another context, or a `<glarea>`'s
   * foreign GL — since this one last did.
   */
  _applyState() {
    const gl = this.gl;
    this._target?.bind();
    gl.useProgram(this._program);
    gl.uniform2f(this._loc.uViewport, this._width, this._height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    // Premultiplied alpha throughout — colours are premultiplied on the way
    // in, and the glyph and texture paths both produce premultiplied output.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // …and what a frame of this context's own never has to say, because
    // nothing here changes it. Foreign GL does.
    if (typeof gl.bindVertexArray === 'function') gl.bindVertexArray(null);
    gl.blendEquation(gl.FUNC_ADD);
    gl.stencilMask(0xff);
    gl.frontFace(gl.CCW);
    gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE0);
  }

  /**
   * Take the device before touching GL (device.js).
   *
   * Contexts on this backend share one GLES context, so the framebuffer and
   * the state a draw needs are whatever the last one to draw left behind.
   * This is the one place that notices and puts them back — which is what
   * makes a held offscreen-surface context work the way ntk documents it,
   * rather than only inside `Surface#render` (#566), and what spares a node
   * that painted into a surface mid-frame from having to restore the
   * window's context by hand afterwards.
   *
   * Nothing happens in the common case: a property compare against a
   * context that is already the owner.
   */
  _claim() {
    // Mid stencil-then-cover the state is set up for the pass, not for a
    // plain batch, and the device cannot have changed hands under it.
    if (this._device.owner === this || this._stencilling) return;
    this._take();
    this._makeCurrent?.();
    this.init();
    // As `begin()` has it: a target's size *is* the projection.
    const t = this._target;
    if (t) {
      this._width = t.width;
      this._height = t.height;
    }
    this._applyState();
  }

  /**
   * Take the device, drawing whatever the last owner still had buffered.
   *
   * A context batches: its quads sit in a vertex buffer until the mode
   * changes, the buffer fills, or someone flushes. So the handover is where
   * the outgoing owner's batch is drawn — otherwise a frame's worth of work
   * can sit there while the pixels it was meant to produce are read by
   * whoever comes next, and stay there until that context happens to draw
   * something of a different kind (#578). The state is still the outgoing
   * owner's at this point, which is what the flush needs.
   *
   * It is also what device.js's invariant rests on: the owner is the only
   * context that can be holding anything.
   */
  _take() {
    const previous = this._device.owner;
    if (previous && previous !== this) previous._flush();
    this._device.owner = this;
  }

  /** Give the device up, so the next draw through this context re-takes it. */
  _release() {
    if (this._device.owner === this) this._device.owner = null;
  }

  /** After foreign GL drew — a `<glarea>`'s frame — before drawing again. */
  restoreGLState() {
    // Foreign GL leaves no trace in the bookkeeping, so say so and re-take
    // the device. State first, then the flush: anything still buffered is
    // drawn under this context's state rather than under what was left.
    this._release();
    this._claim();
    this._flush();
  }

  /** Flush what is buffered without ending the frame. */
  flush() {
    this._flush();
  }

  /** Flush anything still buffered. Call before presenting. */
  end() {
    this._flush();
    this.gl.disable(this.gl.SCISSOR_TEST);
  }

  /** Whether anything was drawn since `begin()`. */
  get drew() {
    return this._drew || this._n > 0;
  }

  // ---- state ------------------------------------------------------------

  save() {
    this._stack.push({
      m: this._m,
      clip: this._clip,
      clipPath: this._clipPath,
      fill: this.fillStyle,
      stroke: this.strokeStyle,
      lw: this.lineWidth,
      cap: this.lineCap,
      join: this.lineJoin,
      miter: this.miterLimit,
      alpha: this.globalAlpha,
      font: this._font,
      align: this.textAlign,
      baseline: this.textBaseline,
    });
  }

  restore() {
    const s = this._stack.pop();
    if (!s) return;
    if (s.clipPath !== this._clipPath)
      this._rebuildClipStencil(s.clipPath, s.clip);
    if (s.clip !== this._clip) this._flush();
    this._m = s.m;
    this._clip = s.clip;
    this.fillStyle = s.fill;
    this.strokeStyle = s.stroke;
    this.lineWidth = s.lw;
    this.lineCap = s.cap;
    this.lineJoin = s.join;
    this.miterLimit = s.miter;
    this.globalAlpha = s.alpha;
    if (s.font !== this._font) this.font = s.font;
    this.textAlign = s.align;
    this.textBaseline = s.baseline;
  }

  translate(x, y) {
    this._m = mul(this._m, [1, 0, 0, 1, x, y]);
  }

  scale(x, y = x) {
    this._m = mul(this._m, [x, 0, 0, y, 0, 0]);
  }

  rotate(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    this._m = mul(this._m, [c, s, -s, c, 0, 0]);
  }

  transform(a, b, c, d, e, f) {
    this._m = mul(this._m, [a, b, c, d, e, f]);
  }

  setTransform(a, b, c, d, e, f) {
    if (typeof a === 'object' && a) this._m = [a.a, a.b, a.c, a.d, a.e, a.f];
    else this._m = [a, b, c, d, e, f];
  }

  resetTransform() {
    this._m = IDENTITY;
  }

  getTransform() {
    const [a, b, c, d, e, f] = this._m;
    return { a, b, c, d, e, f };
  }

  setLineDash() {
    // Dashes are a stroke-geometry feature not implemented here; accepted
    // and ignored so a caller that dashes a focus ring still gets the ring.
  }

  getLineDash() {
    return [];
  }

  get font() {
    return this._font;
  }

  set font(value) {
    if (value === this._font) return;
    this._font = String(value);
    this._fontSpec = parseFont(this._font);
    this._fontFace = null;
  }

  createLinearGradient(x0, y0, x1, y1) {
    return new Gradient('linear', [x0, y0, x1, y1]);
  }

  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    return new Gradient('radial', [x0, y0, r0, x1, y1, r1]);
  }

  /**
   * A pattern of `image` — an ImageData, an ntk `Image`, a surface or a
   * render target. Null for one with nothing in it, as canvas answers for an
   * image it cannot use; `repetition` is canvas's, null and `''` meaning
   * `'repeat'`, and anything else a `SyntaxError`.
   */
  createPattern(image, repetition) {
    const rep =
      repetition == null || repetition === '' ? 'repeat' : String(repetition);
    if (!REPETITIONS.has(rep)) {
      throw new SyntaxError(
        `createPattern: ${JSON.stringify(rep)} is not a repetition — ` +
          "expected 'repeat', 'repeat-x', 'repeat-y' or 'no-repeat'.",
      );
    }
    if (!((image?.width | 0) > 0 && (image?.height | 0) > 0)) return null;
    return new Pattern(image, rep);
  }

  // ---- paths ------------------------------------------------------------

  beginPath() {
    this._path = new Path2D();
    this._rects = [];
    this._rectOnly = true;
  }

  rect(x, y, w, h) {
    this._rects.push({ x, y, w, h, r: 0 });
    this._path.rect(x, y, w, h);
  }

  roundRect(x, y, w, h, radii) {
    // One radius for all four corners is the analytic rounded rectangle;
    // anything else — `[0, 0, r, r]`, a box with one corner rounded — is a
    // path. Taking the first radius for all four drew the wrong shape, and
    // as a clip made `[0, 0, r, r]` a plain rectangle.
    const list = Array.isArray(radii) ? radii : [radii];
    const first = Number(list[0]) || 0;
    if (list.every((v) => (Number(v) || 0) === first)) {
      this._rects.push({ x, y, w, h, r: first });
    } else {
      this._rectOnly = false;
    }
    this._path.roundRect(x, y, w, h, radii);
  }

  moveTo(x, y) {
    this._rectOnly = false;
    this._path.moveTo(x, y);
  }

  lineTo(x, y) {
    this._rectOnly = false;
    this._path.lineTo(x, y);
  }

  closePath() {
    this._path.closePath();
  }

  bezierCurveTo(x1, y1, x2, y2, x, y) {
    this._rectOnly = false;
    this._path.bezierCurveTo(x1, y1, x2, y2, x, y);
  }

  quadraticCurveTo(x1, y1, x, y) {
    this._rectOnly = false;
    this._path.quadraticCurveTo(x1, y1, x, y);
  }

  arc(x, y, r, a0, a1, ccw) {
    this._rectOnly = false;
    this._path.arc(x, y, r, a0, a1, ccw);
  }

  arcTo(x1, y1, x2, y2, r) {
    this._rectOnly = false;
    this._path.arcTo(x1, y1, x2, y2, r);
  }

  ellipse(x, y, rx, ry, rot, a0, a1, ccw) {
    this._rectOnly = false;
    this._path.ellipse(x, y, rx, ry, rot, a0, a1, ccw);
  }

  /**
   * `fill()`, `fill(rule)`, `fill(path)`, `fill(path, rule)`.
   *
   * Rectangles and rounded rectangles built with `rect`/`roundRect` take the
   * analytic path; anything else is flattened and stencilled. So is an
   * even-odd fill of several of them: the analytic path fills a shape at a
   * time, and a ring's hole is a matter between the two.
   */
  fill(a, b) {
    const external = a instanceof Path2D ? a : null;
    const rule = (external ? b : a) === 'evenodd' ? 'evenodd' : 'nonzero';
    if (
      !external &&
      this._rectOnly &&
      (rule !== 'evenodd' || this._rects.length === 1)
    ) {
      for (const r of this._rects)
        this._rect(r.x, r.y, r.w, r.h, r.r, this.fillStyle, 0);
      return;
    }
    const cmds = external ? external._cmds : this._path._cmds;
    const polys = flattenPath(cmds, this._m);
    this._fillPolys(polys, rule, this.fillStyle);
  }

  stroke(external) {
    const p = external instanceof Path2D ? external : null;
    if (!p && this._rectOnly) {
      for (const r of this._rects)
        this._rect(
          r.x,
          r.y,
          r.w,
          r.h,
          r.r,
          this.strokeStyle,
          Math.max(0.5, this.lineWidth),
        );
      return;
    }
    const cmds = p ? p._cmds : this._path._cmds;
    const polylines = flattenPath(cmds, this._m);
    const width = Math.max(0.5, this.lineWidth * scaleOf(this._m));
    const polys = strokePolys(
      polylines,
      width,
      this.lineJoin,
      this.lineCap,
      this.miterLimit,
    );
    this._fillPolys(polys, 'nonzero', this.strokeStyle);
  }

  /**
   * Intersect the clip with the current path.
   *
   * One axis-aligned rectangle is the scissor, as before, and costs nothing
   * per draw. Anything else — a rounded rectangle (`overflow: hidden` with
   * a radius), a path, several rectangles — is exact through the stencil's
   * clip bit (`_applyClipPath`), and every batch drawn while it is in force
   * tests that bit. The scissor still narrows to the shape's bounds, so the
   * test is only ever paid inside them.
   */
  clip(a, b) {
    const external = a instanceof Path2D ? a : null;
    const rule = (external ? b : a) === 'evenodd' ? 'evenodd' : 'nonzero';
    if (
      !external &&
      this._rectOnly &&
      this._rects.length === 1 &&
      !(this._rects[0].r > 0) &&
      isAxisAligned(this._m)
    ) {
      const r = this._rects[0];
      const bounds = this._deviceRect(r.x, r.y, r.w, r.h);
      this._flush();
      this._clip = this._clip ? intersectRect(this._clip, bounds) : bounds;
      return;
    }
    const polys = flattenPath(
      external ? external._cmds : this._path._cmds,
      this._m,
    );
    const bounds = polysBounds(polys);
    if (!bounds || !(bounds.w > 0) || !(bounds.h > 0)) {
      // an empty path clips everything
      this._flush();
      this._clip = { x: 0, y: 0, w: 0, h: 0 };
      return;
    }
    this._applyClipPath(polys, rule, bounds);
  }

  isPointInPath(x, y) {
    const polys = flattenPath(this._path._cmds, this._m);
    const dx = applyX(this._m, x, y);
    const dy = applyY(this._m, x, y);
    return polysContain(polys, dx, dy);
  }

  // ---- fills ------------------------------------------------------------

  fillRect(x, y, w, h) {
    this._rect(x, y, w, h, 0, this.fillStyle, 0);
  }

  strokeRect(x, y, w, h) {
    this._rect(x, y, w, h, 0, this.strokeStyle, Math.max(0.5, this.lineWidth));
  }

  /**
   * The batched form react-x11 uses for backgrounds and selection bands.
   *
   * Three shapes, because all three are in use: `[[x,y,w,h],…]`,
   * `[{x,y,width,height},…]`, and the flat `[x,y,w,h,x,y,w,h,…]` that
   * `Render.FillRectangles` takes on the wire. ntk and the Cocoa context
   * both accept the flat list, so it is what a caller written against
   * either of them hands us; reading it as one rectangle per element makes
   * every field `undefined` and draws nothing at all.
   */
  fillRects(rects) {
    if (!rects?.length) return;
    if (typeof rects[0] === 'number') {
      // a trailing partial rectangle is not one, so stop four short
      for (let i = 0; i + 3 < rects.length; i += 4) {
        const x = rects[i];
        const y = rects[i + 1];
        const w = rects[i + 2];
        const h = rects[i + 3];
        this._rect(x, y, w, h, 0, this.fillStyle, 0);
      }
      return;
    }
    for (const r of rects) {
      const x = r.x ?? r[0];
      const y = r.y ?? r[1];
      const w = r.width ?? r.w ?? r[2];
      const h = r.height ?? r.h ?? r[3];
      this._rect(x, y, w, h, 0, this.fillStyle, 0);
    }
  }

  /**
   * A blurred rounded-rectangle shadow, drawn analytically: the distance
   * field's edge is feathered by the blur radius instead of stepping at
   * zero. `boxpaint.js` calls this when it exists, in place of rendering
   * coverage to a surface and gaussian-blurring it on the CPU — the same
   * look for the shapes a box shadow can have, at the cost of one quad.
   */
  fillShadow(rect, radius, blur, color) {
    const feather = Math.max(0.5, blur);
    this._rect(
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      radius,
      color,
      -feather,
    );
  }

  /** Clear to transparent — writes zeroes rather than blending. */
  clearRect(x, y, w, h) {
    if (!(w > 0 && h > 0)) return;
    this._flush();
    const gl = this.gl;
    gl.blendFunc(gl.ONE, gl.ZERO);
    this._emitRect(x, y, w, h, CLEAR);
    this._flush();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  _rect(x, y, w, h, radius, style, strokeWidth) {
    if (!(w > 0 && h > 0)) return;
    if (isPaint(style)) {
      if (radius <= 0 && strokeWidth === 0)
        return this._gradientQuad(x, y, w, h, style);
      // rounded/stroked gradient: stencil the shape, cover with the gradient
      const p = new Path2D();
      p.roundRect(x, y, w, h, radius);
      const polys = flattenPath(p._cmds, this._m);
      return this._fillPolys(polys, 'nonzero', style);
    }
    const color = this._color(style);
    if (color[3] === 0) return;
    if (radius <= 0 && strokeWidth === 0 && isAxisAligned(this._m)) {
      return this._emitRect(x, y, w, h, color);
    }
    // Rounded, stroked, shadowed or rotated: hand the shader the rect in its
    // own space, padded so the antialiased edge (or feather) has room.
    const pad =
      strokeWidth > 0
        ? strokeWidth * 0.5 + 1
        : strokeWidth < 0
          ? -strokeWidth + 1
          : 1;
    const hw = w / 2;
    const hh = h / 2;
    const cx = x + hw;
    const cy = y + hh;
    const r = Math.min(Math.max(0, radius), hw, hh);
    this._setMode(MODE_RRECT, null, SWIZZLE_RGBA);
    const m = this._m;
    const s = scaleOf(m);
    const px = pad / s;
    const c = [
      [-hw - px, -hh - px],
      [hw + px, -hh - px],
      [hw + px, hh + px],
      [-hw - px, hh + px],
    ];
    const pos = new Array(8);
    const uv = new Array(8);
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = c[i];
      pos[i * 2] = applyX(m, cx + dx, cy + dy);
      pos[i * 2 + 1] = applyY(m, cx + dx, cy + dy);
      uv[i * 2] = dx * s;
      uv[i * 2 + 1] = dy * s;
    }
    this._quad(pos, uv, color, [hw * s, hh * s, r * s, strokeWidth]);
  }

  _emitRect(x, y, w, h, color) {
    this._setMode(MODE_SOLID, null, SWIZZLE_RGBA);
    const m = this._m;
    this._quad(
      [
        applyX(m, x, y),
        applyY(m, x, y),
        applyX(m, x + w, y),
        applyY(m, x + w, y),
        applyX(m, x + w, y + h),
        applyY(m, x + w, y + h),
        applyX(m, x, y + h),
        applyY(m, x, y + h),
      ],
      UV_UNIT,
      color,
      ZERO4,
    );
  }

  /** Bind a gradient's ramp and endpoints as the current batch's uniforms. */
  _useGradient(grad) {
    const gl = this.gl;
    this._flush();
    let tex = this._gradTex.get(grad);
    const ramp = grad.ramp();
    if (!tex) {
      tex = gl.createTexture();
      this._keepTexture(grad, tex);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this._gradTex.set(grad, tex);
      grad._dirty = true;
    }
    if (grad._dirty) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        256,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        ramp,
      );
      grad._dirty = false;
    }
    this._mode = MODE_GRADIENT;
    this._texture = tex;
    this._swizzle = SWIZZLE_RGBA;
    const m = this._m;
    const a = grad.a;
    gl.useProgram(this._program);
    if (grad.kind === 'linear') {
      gl.uniform1i(this._loc.uGradKind, 0);
      gl.uniform4f(
        this._loc.uGradA,
        applyX(m, a[0], a[1]),
        applyY(m, a[0], a[1]),
        0,
        0,
      );
      gl.uniform4f(
        this._loc.uGradB,
        applyX(m, a[2], a[3]),
        applyY(m, a[2], a[3]),
        0,
        0,
      );
    } else {
      const s = scaleOf(m);
      gl.uniform1i(this._loc.uGradKind, 1);
      gl.uniform4f(
        this._loc.uGradA,
        applyX(m, a[3], a[4]),
        applyY(m, a[3], a[4]),
        a[2] * s,
        0,
      );
      gl.uniform4f(this._loc.uGradB, a[5] * s, 0, 0, 0);
    }
  }

  /** Bind a gradient or a pattern for the next quads; false where there is
   *  nothing to draw with — a pattern of an image that has gone. */
  _usePaint(paint) {
    if (paint instanceof Pattern) return this._usePattern(paint);
    this._useGradient(paint);
    return true;
  }

  /** Bind a pattern's texture, and the way from a device pixel to one of
   *  its own, as the current batch's uniforms. */
  _usePattern(pat) {
    const src = this._textureFor(pat.source);
    if (!src) return false;
    const inv = invert(pat.m ? mul(this._m, pat.m) : this._m);
    if (!inv) return false;
    const gl = this.gl;
    this._flush();
    this._mode = MODE_PATTERN;
    this._texture = src.tex;
    this._swizzle = src.swizzle;
    const rep = pat.repetition;
    const flags =
      (rep === 'repeat' || rep === 'repeat-x' ? 1 : 0) +
      (rep === 'repeat' || rep === 'repeat-y' ? 2 : 0) +
      (src.flipY ? 4 : 0);
    gl.useProgram(this._program);
    gl.uniform4f(this._loc.uPatInv, inv[0], inv[1], inv[2], inv[3]);
    gl.uniform4f(this._loc.uPatOff, inv[4], inv[5], src.w, src.h);
    gl.uniform1i(this._loc.uPatFlags, flags);
    return true;
  }

  _gradientQuad(x, y, w, h, grad) {
    if (!this._usePaint(grad)) return;
    const m = this._m;
    const alpha = this.globalAlpha;
    this._quad(
      [
        applyX(m, x, y),
        applyY(m, x, y),
        applyX(m, x + w, y),
        applyY(m, x + w, y),
        applyX(m, x + w, y + h),
        applyY(m, x + w, y + h),
        applyX(m, x, y + h),
        applyY(m, x, y + h),
      ],
      UV_UNIT,
      [alpha, alpha, alpha, alpha],
      ZERO4,
    );
    this._flush();
  }

  // ---- path fills -------------------------------------------------------

  /**
   * Fill device-space polygons with a paint.
   *
   * Two routes. A solid fill of a shape that fits the CPU budget is
   * **coverage**: ntk's own rasteriser — the one the X11 backend's local
   * raster policy and every glyph use — turns the polygons into an A8 mask,
   * which is drawn like a glyph. Antialiased, deterministic, the same
   * pixels as X11, at ~25µs for an icon. Everything else — a gradient, or a
   * shape bigger than `COVERAGE_MAX_PIXELS` — is **stencil-then-cover**:
   * pass 1 counts winding into the stencil buffer with colour writes off
   * (one triangle fan per subpath, incrementing for one facing and
   * decrementing for the other, or inverting for even-odd), pass 2 covers
   * the bounds with the paint wherever the count is non-zero, zeroing the
   * count as it goes. Aliased at the edge; MSAA is the fix, when a target
   * that can be validated has it.
   *
   * Under a path clip (`_clipPath`) the cover also requires the clip bit,
   * and a third pass clears the counts the cover did not reach.
   */
  _fillPolys(polys, rule, style) {
    const bounds = polysBounds(polys);
    if (!bounds || bounds.w <= 0 || bounds.h <= 0) return;
    // Before `_fillCoverage`, which cuts its raster to `_width`/`_height`:
    // on a context that has never opened a frame those are the target's
    // only once the device has been claimed.
    this._claim();
    let color = null;
    if (!isPaint(style)) {
      color = this._color(style);
      if (color[3] === 0) return;
      if (this._fillCoverage(polys, rule, bounds, color)) return;
    }
    const gl = this.gl;
    this._flush();
    this.shapeStats.paths++;
    this._stencilling = true;
    this._windingPass(polys, rule);

    // cover: where the count is non-zero — and, under a clip, the bit is set
    gl.colorMask(true, true, true, true);
    if (this._clipPath) gl.stencilFunc(gl.LESS, CLIP_BIT, 0xff);
    else gl.stencilFunc(gl.NOTEQUAL, 0, WINDING_MASK);
    // the mask is still WINDING_MASK: the count goes, the clip bit stays
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
    const { x, y, w, h } = bounds;
    const saved = this._m;
    this._m = IDENTITY;
    if (isPaint(style)) {
      this._m = saved; // a gradient's endpoints, a pattern's origin: user space
      const painted = this._usePaint(style);
      this._m = IDENTITY;
      const a = this.globalAlpha;
      // a pattern with nothing to draw with still covers, clear, so the
      // counts the winding pass left are zeroed as the cover always does
      if (!painted) this._setMode(MODE_SOLID, null, SWIZZLE_RGBA);
      this._quad(
        [x, y, x + w, y, x + w, y + h, x, y + h],
        UV_UNIT,
        painted ? [a, a, a, a] : CLEAR,
        ZERO4,
      );
    } else {
      this._emitRect(x, y, w, h, color);
    }
    this._flush();
    this._m = saved;
    if (this._clipPath) {
      // counts outside the clip, which the cover did not reach
      gl.colorMask(false, false, false, false);
      gl.stencilFunc(gl.NOTEQUAL, 0, WINDING_MASK);
      this._stencilQuad(x, y, w, h);
      gl.colorMask(true, true, true, true);
    }
    gl.disable(gl.STENCIL_TEST);
    this._stencilling = false;
  }

  /**
   * The coverage route. The raster is cut to the clip and the target first:
   * pixels outside are never seen, and a large path that is mostly clipped
   * away — a chart line scrolled half out of view — is a small raster.
   *
   * @returns {boolean} false when the stencil route should take the fill
   */
  _fillCoverage(polys, rule, bounds, color) {
    const c = this._clip;
    const x0 = Math.max(0, Math.floor(bounds.x) - 1, c ? Math.floor(c.x) : 0);
    const y0 = Math.max(0, Math.floor(bounds.y) - 1, c ? Math.floor(c.y) : 0);
    const x1 = Math.min(
      this._width,
      Math.ceil(bounds.x + bounds.w) + 1,
      c ? Math.ceil(c.x + c.w) : this._width,
    );
    const y1 = Math.min(
      this._height,
      Math.ceil(bounds.y + bounds.h) + 1,
      c ? Math.ceil(c.y + c.h) : this._height,
    );
    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 0 || h <= 0) return true; // nothing of it is visible
    if (w * h > COVERAGE_MAX_PIXELS) return false;
    const data = rasterizePolys(
      polys.map((poly) => poly.pts),
      w,
      h,
      rule,
      { dx: -x0, dy: -y0 },
    );
    const entry = this.masks.get(`m${this._maskSeq++}`, () => ({
      width: w,
      height: h,
      left: 0,
      top: 0,
      data,
    }));
    // no room even after growing: the stencil takes this one
    if (entry.empty) return false;
    this.shapeStats.paths++;
    this._setMode(MODE_GLYPH, this.masks.bind(), SWIZZLE_RGBA);
    this._quad(
      [x0, y0, x1, y0, x1, y1, x0, y1],
      [
        entry.u0,
        entry.v0,
        entry.u1,
        entry.v0,
        entry.u1,
        entry.v1,
        entry.u0,
        entry.v1,
      ],
      color,
      ZERO4,
    );
    return true;
  }

  /** Pass 1 of stencil-then-cover: winding counts into the low seven bits,
   * colour writes off. Leaves the stencil test on and colour writes off. */
  _windingPass(polys, rule) {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(WINDING_MASK);
    gl.colorMask(false, false, false, false);
    gl.stencilFunc(gl.ALWAYS, 0, 0xff);
    this._mode = MODE_SOLID;
    this._texture = null;
    this._swizzle = SWIZZLE_RGBA;

    const fans = () => {
      for (const poly of polys) {
        const p = poly.pts;
        if (p.length < 6) continue;
        for (let i = 2; i + 1 < p.length; i += 2) {
          this._tri(p[0], p[1], p[i - 2], p[i - 1], p[i], p[i + 1]);
        }
      }
      this._flush();
    };
    if (rule === 'evenodd') {
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
      fans();
    } else {
      // two draws with culling, since the binding has no stencilOpSeparate
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR_WRAP);
      fans();
      gl.cullFace(gl.FRONT);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.DECR_WRAP);
      fans();
      gl.disable(gl.CULL_FACE);
    }
  }

  /** A device-space rectangle drawn for its stencil effect alone. */
  _stencilQuad(x, y, w, h) {
    const saved = this._m;
    this._m = IDENTITY;
    this._emitRect(x, y, w, h, OPAQUE);
    this._flush();
    this._m = saved;
  }

  /**
   * Put a shape into the clip.
   *
   * The first clip sets the bit where the shape's count is non-zero. A
   * nested one intersects instead: across the clip so far, the bit is
   * *cleared* where the new count is zero — which covers the region outside
   * the new shape's bounds too, so the pass runs over the old clip rect,
   * before the scissor narrows. Either way the counts are then cleared, and
   * the scissor narrows to the bounds.
   */
  _applyClipPath(polys, rule, bounds) {
    const gl = this.gl;
    this._flush();
    this._stencilling = true;
    this._windingPass(polys, rule);
    if (!this._clipPath) {
      gl.stencilMask(CLIP_BIT);
      gl.stencilFunc(gl.NOTEQUAL, CLIP_BIT, WINDING_MASK);
      // `stencilOp(sfail, dpfail, dppass)`: only the selected pixels change
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      this._stencilQuad(bounds.x, bounds.y, bounds.w, bounds.h);
    } else {
      const old = this._clip ?? {
        x: 0,
        y: 0,
        w: this._width,
        h: this._height,
      };
      gl.stencilMask(CLIP_BIT);
      gl.stencilFunc(gl.EQUAL, CLIP_BIT, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
      this._stencilQuad(old.x, old.y, old.w, old.h);
    }
    gl.stencilMask(WINDING_MASK);
    gl.stencilFunc(gl.NOTEQUAL, 0, WINDING_MASK);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
    this._stencilQuad(bounds.x, bounds.y, bounds.w, bounds.h);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.STENCIL_TEST);
    this._stencilling = false;
    this._clipPath = [...(this._clipPath ?? []), { polys, rule, bounds }];
    this._clip = this._clip ? intersectRect(this._clip, bounds) : bounds;
  }

  /**
   * `restore()` to a state with a different clip path: the bit is dropped
   * everywhere the current clip could have set it — its rect — and the
   * restored list is applied again from the restored rect. Clips nest
   * rarely and shallowly; re-rendering beats keeping a bit per level.
   */
  _rebuildClipStencil(list, rect) {
    const gl = this.gl;
    this._flush();
    if (this._clipPath) {
      const old = this._clip ?? {
        x: 0,
        y: 0,
        w: this._width,
        h: this._height,
      };
      this._stencilling = true;
      gl.enable(gl.STENCIL_TEST);
      gl.colorMask(false, false, false, false);
      gl.stencilMask(CLIP_BIT);
      gl.stencilFunc(gl.ALWAYS, 0, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
      this._stencilQuad(old.x, old.y, old.w, old.h);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.STENCIL_TEST);
      this._stencilling = false;
    }
    this._clipPath = null;
    this._clip = rect;
    for (const c of list ?? []) this._applyClipPath(c.polys, c.rule, c.bounds);
  }

  // ---- images -----------------------------------------------------------

  /**
   * Draw an image, a canvas `ImageData`, or an offscreen surface.
   *
   * `(img, dx, dy)`, `(img, dx, dy, dw, dh)` and
   * `(img, sx, sy, sw, sh, dx, dy, dw, dh)`, as canvas.
   */
  drawImage(img, ...args) {
    this._claim();
    const src = this._textureFor(img);
    if (!src) return;
    let sx = 0;
    let sy = 0;
    let sw = src.w;
    let sh = src.h;
    let dx;
    let dy;
    let dw;
    let dh;
    if (args.length >= 8) [sx, sy, sw, sh, dx, dy, dw, dh] = args;
    else if (args.length >= 4) [dx, dy, dw, dh] = args;
    else {
      [dx, dy] = args;
      dw = sw;
      dh = sh;
    }
    if (!(dw > 0 && dh > 0 && sw > 0 && sh > 0)) return;
    this._setMode(MODE_TEXTURE, src.tex, src.swizzle);
    let u0 = sx / src.w;
    let v0 = sy / src.h;
    let u1 = (sx + sw) / src.w;
    let v1 = (sy + sh) / src.h;
    if (src.flipY) {
      // a render target's row 0 is the bottom of what was drawn into it
      v0 = 1 - v0;
      v1 = 1 - v1;
    }
    const m = this._m;
    const a = this.globalAlpha;
    this._quad(
      [
        applyX(m, dx, dy),
        applyY(m, dx, dy),
        applyX(m, dx + dw, dy),
        applyY(m, dx + dw, dy),
        applyX(m, dx + dw, dy + dh),
        applyY(m, dx + dw, dy + dh),
        applyX(m, dx, dy + dh),
        applyY(m, dx, dy + dh),
      ],
      [u0, v0, u1, v0, u1, v1, u0, v1],
      [a, a, a, a],
      ZERO4,
    );
  }

  /**
   * Draw `img` through a projection, as one quad: its pixel (u, v) lands
   * where the 3×3 `m` — row-major, `[a, b, c, d, e, f, g, h, i]` — takes it,
   * ((a·u + b·v + c) / w, (d·u + e·v + f) / w) with w = g·u + h·v + i, and
   * the current transform takes that. Clipped and faded by `globalAlpha` as
   * `drawImage` is. Each corner carries its texture coordinates over its w,
   * which are exact anywhere across the quad, and the fragment divides them
   * back: the image in perspective, where a quad's own interpolation would
   * fold it along its diagonal. That fold is what RENDER on glamor draws for
   * a projective picture transform, and why X11 has no such call.
   *
   * Draws nothing and answers false where a corner has w ≤ 0, behind the
   * viewer: the caller draws the part in front another way.
   */
  drawImageProjected(img, m) {
    this._claim();
    const src = this._textureFor(img);
    if (!src) return false;
    const [a, b, c, d, e, f, g, h, i] = m;
    const W = src.w;
    const H = src.h;
    const ctm = this._m;
    const pos = new Array(8);
    const params = new Array(16);
    const us = [0, W, W, 0];
    const vs = [0, 0, H, H];
    for (let k = 0; k < 4; k++) {
      const u = us[k];
      const v = vs[k];
      const w = g * u + h * v + i;
      if (!(w > 1e-9)) return false;
      const x = (a * u + b * v + c) / w;
      const y = (d * u + e * v + f) / w;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      pos[k * 2] = applyX(ctm, x, y);
      pos[k * 2 + 1] = applyY(ctm, x, y);
      const s = u / W;
      // a render target's row 0 is the bottom of what was drawn into it
      const t = src.flipY ? 1 - v / H : v / H;
      params[k * 4] = s / w;
      params[k * 4 + 1] = t / w;
      params[k * 4 + 2] = 1 / w;
      params[k * 4 + 3] = 0;
    }
    this._setMode(MODE_PROJECTIVE, src.tex, src.swizzle);
    const alpha = this.globalAlpha;
    this._quad(pos, ZERO8, [alpha, alpha, alpha, alpha], params);
    return true;
  }

  /**
   * Write pixels, ignoring the transform and the clip (the canvas rule).
   * `dirtyX/Y/Width/Height` select part of the data, as the spec has it.
   */
  putImageData(data, x, y, dirtyX = 0, dirtyY = 0, dirtyWidth, dirtyHeight) {
    if (!data?.width || !data?.height) return;
    const dw = dirtyWidth ?? data.width;
    const dh = dirtyHeight ?? data.height;
    this._flush();
    const savedM = this._m;
    const savedClip = this._clip;
    const savedAlpha = this.globalAlpha;
    this._m = IDENTITY;
    this._clip = null;
    this.globalAlpha = 1;
    // Replace rather than blend, as the spec requires.
    const gl = this.gl;
    gl.blendFunc(gl.ONE, gl.ZERO);
    this.drawImage(
      data,
      dirtyX,
      dirtyY,
      dw,
      dh,
      x + dirtyX,
      y + dirtyY,
      dw,
      dh,
    );
    this._flush();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this._m = savedM;
    this._clip = savedClip;
    this.globalAlpha = savedAlpha;
  }

  /** Read pixels back as straight RGBA, top row first. */
  getImageData(x, y, w, h) {
    this._flush();
    const gl = this.gl;
    // `readPixels` reads the bound framebuffer, and a blit or another
    // context may have left it pointing elsewhere since the last draw.
    this._target?.bind();
    const W = Math.max(0, w | 0);
    const H = Math.max(0, h | 0);
    const raw = new Uint8Array(W * H * 4);
    if (W && H) {
      gl.readPixels(
        x | 0,
        this._height - (y | 0) - H,
        W,
        H,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        raw,
      );
    }
    const data = new Uint8ClampedArray(W * H * 4);
    const row = W * 4;
    for (let r = 0; r < H; r++)
      data.set(raw.subarray((H - 1 - r) * row, (H - r) * row), r * row);
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0 || a === 255) continue;
      data[i] = Math.min(255, (data[i] * 255) / a);
      data[i + 1] = Math.min(255, (data[i + 1] * 255) / a);
      data[i + 2] = Math.min(255, (data[i + 2] * 255) / a);
    }
    return { width: W, height: H, data };
  }

  createImageData(w, h) {
    return {
      width: w | 0,
      height: h | 0,
      data: new Uint8ClampedArray((w | 0) * (h | 0) * 4),
    };
  }

  /**
   * A texture for an image-like thing, with its byte layout.
   *
   * ntk `Image`s are immutable and uploaded once. `ImageData` is written by
   * the caller between draws, so its bytes go up every time — into the same
   * texture when the size has not changed. A render target *is* a texture.
   */
  _textureFor(img) {
    if (!img) return null;
    const gl = this.gl;
    const target =
      img instanceof GLTarget
        ? img
        : img.target instanceof GLTarget
          ? img.target
          : null;
    if (target)
      return {
        tex: target.texture,
        w: target.width,
        h: target.height,
        swizzle: SWIZZLE_RGBA,
        flipY: true,
      };

    const w = img.width | 0;
    const h = img.height | 0;
    const data = img.data ?? img.pixels;
    if (!w || !h || !data) return null;
    const isNtkImage = img instanceof NtkImage;
    const swizzle = isNtkImage
      ? SWIZZLE_BGRA
      : data instanceof Uint8ClampedArray
        ? SWIZZLE_STRAIGHT
        : img.premultiplied === false
          ? SWIZZLE_STRAIGHT
          : SWIZZLE_RGBA;

    let entry = this._textures.get(img);
    const bytes =
      data instanceof Uint8Array
        ? data
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (!entry || entry.w !== w || entry.h !== h) {
      if (entry) this._dropTexture(entry.tex);
      const tex = gl.createTexture();
      this._keepTexture(img, tex);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        w,
        h,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bytes,
      );
      entry = { tex, w, h, swizzle, flipY: false, immutable: isNtkImage };
      this._textures.set(img, entry);
    } else if (!entry.immutable) {
      this._flush();
      gl.bindTexture(gl.TEXTURE_2D, entry.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        w,
        h,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bytes,
      );
    }
    return entry;
  }

  // ---- text -------------------------------------------------------------

  /** ntk's Render extension object, as much of it as glyph runs need. */
  get Render() {
    return RENDER;
  }

  /**
   * A solid ink for `drawGlyphs`. ntk answers an XRender `Picture` here and
   * the Cocoa backend the colour itself; this answers the same stand-in
   * `_stylePicture` builds, so the way ntk documents the call
   *
   *     ctx.drawGlyphs(ctx.Render.PictOp.Over,
   *                    ctx.createSolidPicture(r, g, b, a), runs)
   *
   * draws on every backend unchanged. Half the pair — `drawGlyphs` without
   * this — left every caller that positions its own glyphs (a terminal
   * grid, a tabular column) feature-detecting, and a feature test that came
   * back false drew a frame with no text in it rather than throwing (issue
   * #565).
   *
   * The channels are **premultiplied** 0..1, as XRender solids are, which
   * is the form this context carries colours in — so they pass through
   * `parseColor` untouched. A channel brighter than the alpha is not a
   * premultiplied colour; it is clamped down to it, which is the same
   * colour the Cocoa backend lands on for that input (it un-premultiplies
   * and clamps to 1).
   */
  createSolidPicture(r, g, b, a) {
    const alpha = clamp01(a);
    return {
      color: Object.freeze([
        Math.min(clamp01(r), alpha),
        Math.min(clamp01(g), alpha),
        Math.min(clamp01(b), alpha),
        alpha,
      ]),
    };
  }

  /**
   * ntk's glyph-drawing contract, which is how `TextLayout.draw` reaches a
   * context — and therefore how every `<text>`, `<textinput>` and
   * `<textarea>` in react-x11 gets on screen.
   *
   * The signature is XRender's: a `PictOp`, a source `Picture`, and glyph
   * runs already placed at absolute baselines. The op is always `Over` for
   * text and the source is always a solid colour, so what this does is take
   * the colour back out of the ink handed over (`_inkOf`) and draw the runs
   * through the atlas.
   *
   * @param {number} op ignored — text is always drawn `Over`
   * @param {object|string|number[]|null} src a `createSolidPicture` ink, a
   *   `_stylePicture` stand-in, a colour, or null for the fill style
   * @param {Array<{run:object, x:number, y:number}>} positioned
   */
  drawGlyphs(op, src, positioned) {
    if (!Array.isArray(positioned)) return;
    const color = this._inkOf(src);
    const runs = [];
    for (const p of positioned) {
      const run = p.run;
      if (!run?.glyphs?.length) continue;
      // ntk's shaped glyphs carry advances, not positions: the server walked
      // the run and accumulated them. There is no server, so walk it here.
      let pen = p.x;
      const glyphs = [];
      for (const g of run.glyphs) {
        glyphs.push({ id: g.id, x: pen + (g.dx ?? 0), y: p.y + (g.dy ?? 0) });
        pen += g.ax ?? 0;
      }
      runs.push({ font: run.font, size: run.size, glyphs, color });
    }
    this.drawTextRuns(runs);
  }

  /** A solid-colour stand-in for the XRender `Picture` a source would be. */
  _stylePicture(color) {
    return { color };
  }

  /**
   * The colour a `drawGlyphs` source paints with: a `createSolidPicture`
   * ink or a `_stylePicture` stand-in (both carry `.color`), a CSS colour
   * string, a premultiplied `[r, g, b, a]` — or, for anything this context
   * cannot ink glyphs with (a gradient), the fill style in force. The same
   * set the Cocoa backend takes, so a caller that skips the picture and
   * names a colour draws here too.
   */
  _inkOf(src) {
    if (typeof src === 'string' || Array.isArray(src)) return src;
    const color = src?.color;
    return typeof color === 'string' || Array.isArray(color)
      ? color
      : this.fillStyle;
  }

  get _backgroundPicture() {
    return { color: this.fillStyle };
  }

  /** The X11 context tracks dirty regions for its damage; this one does not. */
  _markDirty() {}

  /**
   * Draw positioned glyph runs through the atlas.
   *
   * Glyph origins are rounded to whole device pixels — the same rule ntk's
   * layout applies — because a glyph bitmap sampled at a fractional offset
   * under linear filtering is a blurred glyph.
   *
   * @param {Array<{font, size, glyphs:Array<{id,x,y}>, color}>} runs
   */
  drawTextRuns(runs) {
    const m = this._m;
    for (const run of runs) {
      const font = run.font;
      if (!font) continue;
      const size = run.size ?? font.size ?? 16;
      const color = this._color(run.color ?? this.fillStyle);
      if (color[3] === 0) continue;
      const table = this.atlas.table(`${fontKey(font)}|${size}`);
      const tex = this.atlas.bind();
      this._setMode(MODE_GLYPH, tex, SWIZZLE_RGBA);
      this._shared.glyphHolders.add(this);
      for (const g of run.glyphs) {
        const entry = this.atlas.glyph(table, font, g.id, size);
        if (entry.empty) continue;
        // `left`/`top` are the bitmap's offset from the glyph origin in the
        // rasteriser's **y-down** pixel space: a cap-height glyph has a
        // negative `top` (H at 32px: -24).
        const ox = Math.round(applyX(m, g.x, g.y)) + entry.left;
        const oy = Math.round(applyY(m, g.x, g.y)) + entry.top;
        // the atlas may have grown mid-run; rebind so the batch names the
        // new texture (the old quads were flushed by onBeforeGrow)
        if (this.atlas.texture !== this._texture) {
          this._setMode(MODE_GLYPH, this.atlas.bind(), SWIZZLE_RGBA);
          this._shared.glyphHolders.add(this);
        }
        this._quadRect(
          ox,
          oy,
          ox + entry.w,
          oy + entry.h,
          entry.u0,
          entry.v0,
          entry.u1,
          entry.v1,
          color,
        );
        this.shapeStats.glyphs++;
      }
      // anything rasterised in this run goes up before the batch is drawn
      if (this.atlas._dirty || this.atlas._fresh) this.atlas.bind();
    }
  }

  /** The Font for the current `font` string, or null while it is loading. */
  _resolveFont() {
    if (!this.fontManager) return null;
    if (this._fontFace && this._fontFaceFor === this._font)
      return this._fontFace;
    const spec = this._fontSpec;
    let face = null;
    try {
      face = this.fontManager.match({
        family: spec.family,
        weight: spec.weight,
        italic: spec.italic,
        size: spec.size,
      });
    } catch {
      return null;
    }
    if (face && typeof face.then === 'function') {
      // a face still opening: use it next time
      face.then(
        (f) => {
          if (this._font === spec && f) {
            this._fontFace = f;
            this._fontFaceFor = this._font;
          }
        },
        () => {},
      );
      return null;
    }
    this._fontFace = face;
    this._fontFaceFor = this._font;
    return face;
  }

  /** Shaped text for `fillText`/`measureText`, through ntk's shaping memo. */
  _shape(text) {
    const face = this._resolveFont();
    if (!face) return null;
    const spec = this._fontSpec;
    const style = {
      font: face,
      family: spec.family,
      size: spec.size,
      weight: spec.weight,
      italic: spec.italic,
    };
    const shaped = this.fontManager._shapeCachedWhole(String(text), style);
    return { shaped, style };
  }

  fillText(text, x, y) {
    text = String(text ?? '');
    if (!text) return;
    const r = this._shape(text);
    if (!r) return;
    const { shaped, style } = r;
    const metrics = style.font.metrics(style.size);
    let ax = 0;
    let align = this.textAlign;
    if (align === 'start') align = shaped.baseLevel & 1 ? 'right' : 'left';
    if (align === 'end') align = shaped.baseLevel & 1 ? 'left' : 'right';
    if (align === 'center') ax = -shaped.width / 2;
    else if (align === 'right') ax = -shaped.width;
    let ay = 0;
    switch (this.textBaseline) {
      case 'top':
        ay = metrics.ascent;
        break;
      case 'hanging':
        ay = metrics.ascent * 0.8;
        break;
      case 'middle':
        ay = (metrics.ascent - metrics.descent) / 2;
        break;
      case 'bottom':
      case 'ideographic':
        ay = -metrics.descent;
        break;
      default:
        ay = 0;
    }
    const positioned = [];
    let cursor = x + ax;
    for (const run of shaped.runs) {
      positioned.push({ run, x: cursor, y: y + ay });
      cursor += run.width;
    }
    this.drawGlyphs(3, { color: this.fillStyle }, positioned);
  }

  strokeText(text, x, y) {
    // No outline stroking of glyphs; the fill is the honest approximation.
    const saved = this.fillStyle;
    this.fillStyle = this.strokeStyle;
    this.fillText(text, x, y);
    this.fillStyle = saved;
  }

  measureText(text) {
    const r = this._shape(String(text ?? ''));
    if (!r)
      return {
        width: 0,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: 0,
        actualBoundingBoxAscent: 0,
        actualBoundingBoxDescent: 0,
      };
    const { shaped, style } = r;
    const m = style.font.metrics(style.size);
    return {
      width: shaped.width,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: shaped.width,
      actualBoundingBoxAscent: m.ascent,
      actualBoundingBoxDescent: m.descent,
      fontBoundingBoxAscent: m.ascent,
      fontBoundingBoxDescent: m.descent,
    };
  }

  // ---- batching ---------------------------------------------------------

  _color(style) {
    const c = parseColor(style);
    if (this.globalAlpha >= 1) return c;
    const a = this.globalAlpha;
    return [c[0] * a, c[1] * a, c[2] * a, c[3] * a];
  }

  _setMode(mode, texture, swizzle) {
    if (
      mode !== this._mode ||
      texture !== this._texture ||
      swizzle !== this._swizzle
    ) {
      this._flush();
      this._mode = mode;
      this._texture = texture;
      this._swizzle = swizzle;
    }
  }

  /** Two triangles from four corners, in order TL, TR, BR, BL. `params` is
   * one vec4 for every corner, or sixteen numbers, a vec4 a corner. */
  _quad(pos, uv, color, params) {
    // Buffering is taking the device, not a step before it: the quad is GL
    // work that has been decided on and not yet issued, and the handover in
    // `_take` is the only thing that can get it issued before someone reads
    // the pixels it makes. A property compare in the common case.
    this._claim();
    this._room(6);
    const v = this._verts;
    const each = params.length === 16 ? 4 : 0;
    let o = this._n * STRIDE;
    for (let k = 0; k < 6; k++) {
      const i = TRI[k];
      const p = i * each;
      v[o++] = pos[i * 2];
      v[o++] = pos[i * 2 + 1];
      v[o++] = uv[i * 2];
      v[o++] = uv[i * 2 + 1];
      v[o++] = color[0];
      v[o++] = color[1];
      v[o++] = color[2];
      v[o++] = color[3];
      v[o++] = params[p];
      v[o++] = params[p + 1];
      v[o++] = params[p + 2];
      v[o++] = params[p + 3];
    }
    this._n += 6;
    this.shapeStats.quads++;
  }

  /** One triangle, for the stencil pass. Colour and params are irrelevant. */
  _tri(x0, y0, x1, y1, x2, y2) {
    this._claim();
    this._room(3);
    const v = this._verts;
    let o = this._n * STRIDE;
    const pts = [x0, y0, x1, y1, x2, y2];
    for (let k = 0; k < 3; k++) {
      v[o++] = pts[k * 2];
      v[o++] = pts[k * 2 + 1];
      o += 10;
    }
    this._n += 3;
  }

  /**
   * An axis-aligned quad, TL-TR-BR-BL, with no params: `_quad` for a glyph,
   * written straight into the batch rather than through two arrays of
   * corners made for it — a glyph's worth of garbage a glyph.
   */
  _quadRect(x0, y0, x1, y1, u0, v0, u1, v1, color) {
    this._claim();
    this._room(6);
    const v = this._verts;
    let o = this._n * STRIDE;
    const r = color[0];
    const g = color[1];
    const b = color[2];
    const a = color[3];
    for (let k = 0; k < 6; k++) {
      const i = TRI[k];
      const right = i === 1 || i === 2;
      const bottom = i >= 2;
      v[o++] = right ? x1 : x0;
      v[o++] = bottom ? y1 : y0;
      v[o++] = right ? u1 : u0;
      v[o++] = bottom ? v1 : v0;
      v[o++] = r;
      v[o++] = g;
      v[o++] = b;
      v[o++] = a;
      v[o++] = 0;
      v[o++] = 0;
      v[o++] = 0;
      v[o++] = 0;
    }
    this._n += 6;
    this.shapeStats.quads++;
  }

  /** Room for `count` more vertices: the batch drawn where it is full, and
   *  the array grown where it is smaller than a batch can be. */
  _room(count) {
    if (this._n + count > MAX_VERTS) this._flush();
    const need = (this._n + count) * STRIDE;
    if (need <= this._verts.length) return;
    const grown = new Float32Array(
      Math.min(MAX_VERTS * STRIDE, Math.max(need, this._verts.length * 2)),
    );
    grown.set(this._verts.subarray(0, this._n * STRIDE));
    this._verts = grown;
  }

  _flush() {
    // Before the early return, not after: `clearRect` and `putImageData`
    // flush, change the blend function and flush again, and the second
    // flush must not be the one that re-takes the device and puts the
    // blending back.
    // drawn or empty, nothing of this context's is left against the atlas
    this._shared.glyphHolders.delete(this);
    this._claim();
    if (this._n === 0) return;
    const gl = this.gl;
    const { aPos, aUV, aColor, aParams } = this._loc;

    // Two contexts interleave inside one frame — a window's and the pane a
    // `<glarea>`'s children are painted on — so the target is bound here,
    // per batch, rather than trusted to still be bound from `begin()`.
    this._target?.bind();
    gl.useProgram(this._program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this._verts.subarray(0, this._n * STRIDE),
    );

    const bytes = STRIDE * 4;
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, bytes, 0);
    gl.enableVertexAttribArray(aUV);
    gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, bytes, 8);
    gl.enableVertexAttribArray(aColor);
    gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, bytes, 16);
    gl.enableVertexAttribArray(aParams);
    gl.vertexAttribPointer(aParams, 4, gl.FLOAT, false, bytes, 32);

    gl.uniform1i(this._loc.uMode, this._mode);
    gl.uniform1i(this._loc.uSwizzle, this._swizzle);
    if (this._texture) {
      // Glyphs and masks placed since their atlas was last bound live only
      // in its CPU copy. A batch can be drawn before the run that placed
      // them ends — it fills up, or the atlas grows and flushes first — and
      // then it samples texels those glyphs never reached: garbled text,
      // kept until that region is next repainted.
      if (this._texture === this.atlas.texture) this.atlas.bind();
      else if (this._masks && this._texture === this._masks.texture)
        this._masks.bind();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this._texture);
      gl.uniform1i(this._loc.uTex, 0);
    }

    if (this._clip) {
      gl.enable(gl.SCISSOR_TEST);
      // Scissor is y-up from the bottom-left; our clips are y-down. Snap
      // outward to whole pixels, as XRender's integer clip would.
      const x0 = Math.floor(this._clip.x);
      const y0 = Math.floor(this._clip.y);
      const x1 = Math.ceil(this._clip.x + this._clip.w);
      const y1 = Math.ceil(this._clip.y + this._clip.h);
      gl.scissor(
        x0,
        Math.max(0, this._height - y1),
        Math.max(0, x1 - x0),
        Math.max(0, y1 - y0),
      );
    } else {
      gl.disable(gl.SCISSOR_TEST);
    }

    if (!this._stencilling) {
      if (this._clipPath) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, CLIP_BIT, CLIP_BIT);
        gl.stencilMask(0);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      } else {
        gl.disable(gl.STENCIL_TEST);
      }
    }

    gl.drawArrays(gl.TRIANGLES, 0, this._n);
    this._n = 0;
    this._drew = true;
    this.shapeStats.batches++;
  }

  _deviceRect(x, y, w, h) {
    const m = this._m;
    const x0 = applyX(m, x, y);
    const y0 = applyY(m, x, y);
    const x1 = applyX(m, x + w, y + h);
    const y1 = applyY(m, x + w, y + h);
    return {
      x: Math.min(x0, x1),
      y: Math.min(y0, y1),
      w: Math.abs(x1 - x0),
      h: Math.abs(y1 - y0),
    };
  }

  /** A texture made for `key`: deleted when `key` is collected, or when
   *  this context is destroyed, whichever comes first. */
  _keepTexture(key, tex) {
    this._madeTextures.add(tex);
    textureReaper.register(key, {
      gl: this.gl,
      tex,
      made: this._madeTextures,
    });
  }

  /** A texture made for a key that is being given another. */
  _dropTexture(tex) {
    if (this._madeTextures.delete(tex)) this.gl.deleteTexture(tex);
  }

  destroy() {
    // Nothing of this context's is installed any more, and the device
    // record should not be the one thing still holding on to it.
    if (this._destroyed) return;
    this._destroyed = true;
    this._release();
    for (const tex of this._madeTextures) this.gl.deleteTexture(tex);
    this._madeTextures.clear();
    this._masks?.destroy();
    this._masks = null;
    const shared = this._shared;
    shared.glyphHolders.delete(this);
    if (--shared.refs === 0) {
      // the last context on the device: what it shared goes with it
      shared.atlas.destroy();
      if (shared.buffer) this.gl.deleteBuffer(shared.buffer);
      if (shared.program) this.gl.deleteProgram(shared.program);
      if (this._device.shared === shared) this._device.shared = null;
    }
    this._buffer = null;
    this._program = null;
  }
}

const UV_UNIT = Object.freeze([0, 0, 1, 0, 1, 1, 0, 1]);
const ZERO4 = Object.freeze([0, 0, 0, 0]);
const ZERO8 = Object.freeze([0, 0, 0, 0, 0, 0, 0, 0]);

// ---- geometry helpers ------------------------------------------------------------

function intersectRect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.w, b.x + b.w);
  const bt = Math.min(a.y + a.h, b.y + b.h);
  return { x, y, w: Math.max(0, r - x), h: Math.max(0, bt - y) };
}

function polysBounds(polys) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const poly of polys) {
    const p = poly.pts;
    for (let i = 0; i < p.length; i += 2) {
      if (p[i] < x0) x0 = p[i];
      if (p[i] > x1) x1 = p[i];
      if (p[i + 1] < y0) y0 = p[i + 1];
      if (p[i + 1] > y1) y1 = p[i + 1];
    }
  }
  if (!(x1 >= x0 && y1 >= y0)) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function polysContain(polys, x, y) {
  let wn = 0;
  for (const poly of polys) {
    const p = poly.pts;
    const n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const ax = p[i * 2];
      const ay = p[i * 2 + 1];
      const bx = p[((i + 1) % n) * 2];
      const by = p[((i + 1) % n) * 2 + 1];
      if (ay <= y) {
        if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) wn++;
      } else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0)
        wn--;
    }
  }
  return wn !== 0;
}

/**
 * Polygons whose non-zero union is the stroke of the given polylines: a
 * quad per segment, a join polygon per interior vertex (a small circle for
 * round joins, a bevel triangle otherwise, plus the miter tip when it is
 * within the limit), and round caps when asked. Every polygon is emitted
 * with the same orientation so that overlapping pieces add rather than
 * cancel under the non-zero rule.
 */
function strokePolys(polylines, width, join, cap, miterLimit) {
  const hw = width / 2;
  const out = [];
  const push = (pts) => {
    // consistent orientation: positive signed area
    let area = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const j = (i + 2) % pts.length;
      area += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
    }
    if (area < 0) {
      const rev = [];
      for (let i = pts.length - 2; i >= 0; i -= 2) rev.push(pts[i], pts[i + 1]);
      pts = rev;
    }
    out.push({ pts, closed: true });
  };
  const circle = (cx, cy) => {
    const n = hw < 2 ? 6 : hw < 6 ? 10 : 16;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push(cx + Math.cos(a) * hw, cy + Math.sin(a) * hw);
    }
    push(pts);
  };
  for (const line of polylines) {
    const p = line.pts;
    let n = p.length / 2;
    if (n < 2) {
      if (n === 1 && cap === 'round') circle(p[0], p[1]);
      continue;
    }
    const closed = line.closed;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const ax = p[i * 2];
      const ay = p[i * 2 + 1];
      const j = (i + 1) % n;
      const bx = p[j * 2];
      const by = p[j * 2 + 1];
      let dx = bx - ax;
      let dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (len === 0) continue;
      dx /= len;
      dy /= len;
      const nx = -dy * hw;
      const ny = dx * hw;
      let ex = 0;
      let ey = 0;
      if (!closed && cap === 'square') {
        ex = dx * hw;
        ey = dy * hw;
      }
      const sx = i === 0 ? ex : 0;
      const sy = i === 0 ? ey : 0;
      const tx = i === segs - 1 ? ex : 0;
      const ty = i === segs - 1 ? ey : 0;
      push([
        ax - sx + nx,
        ay - sy + ny,
        bx + tx + nx,
        by + ty + ny,
        bx + tx - nx,
        by + ty - ny,
        ax - sx - nx,
        ay - sy - ny,
      ]);
    }
    // joins
    const first = closed ? 0 : 1;
    const last = closed ? n - 1 : n - 2;
    for (let i = first; i <= last; i++) {
      const cx = p[i * 2];
      const cy = p[i * 2 + 1];
      if (join === 'round' || hw <= 1) {
        circle(cx, cy);
        continue;
      }
      const prev = (i - 1 + n) % n;
      const next = (i + 1) % n;
      const ux = cx - p[prev * 2];
      const uy = cy - p[prev * 2 + 1];
      const vx = p[next * 2] - cx;
      const vy = p[next * 2 + 1] - cy;
      const ul = Math.hypot(ux, uy);
      const vl = Math.hypot(vx, vy);
      if (!ul || !vl) continue;
      const n1x = (-uy / ul) * hw;
      const n1y = (ux / ul) * hw;
      const n2x = (-vy / vl) * hw;
      const n2y = (vx / vl) * hw;
      const cross = ux * vy - uy * vx;
      const s = cross > 0 ? -1 : 1; // outer side
      const o1x = cx + n1x * s;
      const o1y = cy + n1y * s;
      const o2x = cx + n2x * s;
      const o2y = cy + n2y * s;
      // bevel
      push([cx, cy, o1x, o1y, o2x, o2y]);
      if (join === 'miter') {
        const cosHalf = Math.sqrt((1 + (ux * vx + uy * vy) / (ul * vl)) / 2);
        if (cosHalf > 1e-3 && 1 / cosHalf <= miterLimit) {
          const mx = (o1x + o2x) / 2 - cx;
          const my = (o1y + o2y) / 2 - cy;
          const ml = Math.hypot(mx, my);
          if (ml > 1e-6) {
            const tipLen = hw / cosHalf;
            const tx = cx + (mx / ml) * tipLen;
            const ty = cy + (my / ml) * tipLen;
            push([o1x, o1y, tx, ty, o2x, o2y]);
          }
        }
      }
    }
    if (!closed && cap === 'round') {
      circle(p[0], p[1]);
      circle(p[(n - 1) * 2], p[(n - 1) * 2 + 1]);
    }
  }
  return out;
}

function compile(gl, type, src, what) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`${what} shader failed to compile: ${log}`);
  }
  return sh;
}
