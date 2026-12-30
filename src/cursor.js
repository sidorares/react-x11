// A cursor as core hands it to a window: a CSS name, or a picture.
//
// A picture is `{ width, height, data }`, straight-alpha RGBA, with its hot
// spot (`hotX`, `hotY`, in the picture's pixels), the pixels it has to a
// logical pixel (`scale`, 1 where it says nothing) and the name shown where a
// picture cannot be (`fallback`). Whoever hands one over keeps the object for
// as long as the picture is the same: the object is what the backends cache a
// native cursor by, so writing into `data` changes nothing.

/** The largest side a cursor is shown at, in device pixels: what ntk takes. */
export const CURSOR_PIXELS_MAX = 256;

export function isCursorImage(cursor) {
  return cursor !== null && typeof cursor === 'object';
}

/** Why a picture cannot be a cursor, or null where it can. */
function fault({ width, height, data }) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1
  ) {
    return `its size is ${width}x${height}`;
  }
  if (data?.length !== width * height * 4) {
    return `${width}x${height} RGBA is ${width * height * 4} bytes, and its data is ${data?.length}`;
  }
  return null;
}

const sized = new WeakMap(); // picture -> Map('WxH' -> device picture)

/**
 * `image` in the pixels of a display at `displayScale`, for a backend whose
 * cursor is one screen pixel to a picture pixel. The same object for the
 * same picture and size, so a backend's cache finds it again.
 */
export function devicePicture(image, displayScale = 1) {
  let factor = displayScale / (image.scale ?? 1);
  if (!(factor > 0) || !Number.isFinite(factor)) factor = 1;
  factor = Math.min(
    factor,
    CURSOR_PIXELS_MAX / image.width,
    CURSOR_PIXELS_MAX / image.height,
  );
  const width = Math.max(1, Math.round(image.width * factor));
  const height = Math.max(1, Math.round(image.height * factor));
  if (width === image.width && height === image.height) return image;
  let bySize = sized.get(image);
  if (!bySize) sized.set(image, (bySize = new Map()));
  const key = `${width}x${height}`;
  let out = bySize.get(key);
  if (!out) {
    const hot = (v, from, to) =>
      Math.min(to - 1, Math.round((v ?? 0) * (to / from)));
    out = {
      width,
      height,
      data: resample(image, width, height),
      hotX: hot(image.hotX, image.width, width),
      hotY: hot(image.hotY, image.height, height),
      scale: displayScale,
      fallback: image.fallback,
    };
    bySize.set(key, out);
  }
  return out;
}

/**
 * The pixels at another size. A whole multiple repeats each pixel, which
 * keeps pixel art sharp; anything else is bilinear over premultiplied
 * samples, so a clear pixel's colour does not fringe the edge beside it.
 */
function resample({ width: w, height: h, data }, width, height) {
  const out = new Uint8Array(width * height * 4);
  const whole = width % w === 0 && height % h === 0 && width / w === height / h;
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, Math.min(h - 1, ((y + 0.5) * h) / height - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const d = (y * width + x) * 4;
      if (whole) {
        const s =
          (Math.floor((y * h) / height) * w + Math.floor((x * w) / width)) * 4;
        out[d] = data[s];
        out[d + 1] = data[s + 1];
        out[d + 2] = data[s + 2];
        out[d + 3] = data[s + 3];
        continue;
      }
      const sx = Math.max(0, Math.min(w - 1, ((x + 0.5) * w) / width - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(w - 1, x0 + 1);
      const fx = sx - x0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const [px, py, weight] of [
        [x0, y0, (1 - fx) * (1 - fy)],
        [x1, y0, fx * (1 - fy)],
        [x0, y1, (1 - fx) * fy],
        [x1, y1, fx * fy],
      ]) {
        const s = (py * w + px) * 4;
        const alpha = data[s + 3] * weight;
        r += data[s] * alpha;
        g += data[s + 1] * alpha;
        b += data[s + 2] * alpha;
        a += alpha;
      }
      if (a > 0) {
        out[d] = Math.round(r / a);
        out[d + 1] = Math.round(g / a);
        out[d + 2] = Math.round(b / a);
        out[d + 3] = Math.round(a);
      }
    }
  }
  return out;
}

const warned = new Set();

function warnOnce(key, message) {
  if (process.env.NODE_ENV === 'production' || warned.has(key)) return;
  warned.add(key);
  console.warn(`react-x11: ${message}`);
}

/**
 * Show `cursor` on a window of any backend: a name, a picture or null. A
 * cursor is set from inside the motion that found it, so nothing here throws:
 * a name the backend does not know, or a picture it cannot show, is warned of
 * once and the fallback shown.
 *
 * A picture goes to `setCursorImage(image, displayScale)` where the window
 * has one, and to ntk's `setCursor`, in device pixels, where ntk takes
 * pictures.
 */
export function applyCursor(wnd, cursor, displayScale = 1) {
  if (isCursorImage(cursor)) {
    const wrong = fault(cursor);
    try {
      if (wrong) throw new Error(wrong);
      if (typeof wnd.setCursorImage === 'function') {
        if (wnd.setCursorImage(cursor, displayScale) !== false) return;
      } else if (typeof wnd.app?.cursors?.image === 'function') {
        wnd.setCursor(devicePicture(cursor, displayScale));
        return;
      }
    } catch (err) {
      warnOnce(
        `image:${err.message}`,
        `a cursor picture was not shown: ${err.message}`,
      );
    }
    cursor = cursor.fallback ?? 'default';
  }
  try {
    wnd.setCursor(cursor);
  } catch (err) {
    warnOnce(
      `name:${cursor}`,
      `cursor '${cursor}' was not set: ${err.message}`,
    );
    wnd.setCursor('default');
  }
}
