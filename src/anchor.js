// Popup geometry: where to put a `<popup>` that hangs off something else.
//
// Core rather than `src/components/`, because two callers need it and only
// one of them is a widget. A widget that knows its own size measures the
// rect itself and passes it as `x`/`y` (`useAnchor`, `useAnchorTracking` —
// `src/components/anchor.js`, which re-exports everything here). A `<popup>`
// that sizes itself from its content cannot: its size is settled inside
// `realize()`, between the measurement and `CreateWindow`, which is after
// the last moment React could have computed a position for it. So the
// window places *itself* from the same functions (`WindowNode._followAnchor`,
// nodes/window/anchoring.js), and the two paths agree because they are the
// same code.

import { availableArea } from './screens.js';

/**
 * The scale of the window that owns `node`: the unit a `<popup>`'s `x`/`y`
 * and size are in, and so the unit everything here answers in.
 *
 * Not `node.scale`. That is the node's **effective** scale, the display's
 * times every `scale` prop above it, and a popup is a window of its own,
 * which no enclosing `scale` reaches (docs/scale.md, "A real X window is
 * its own root"). A menu opened from a pane zoomed to 150% is drawn at the
 * app's own size and placed in the desktop's pixels; divided by the pane's
 * zoom, its position came out at two thirds of the pointer's, up and to the
 * left of it, and the monitor it was clamped into shrank by the same third.
 *
 * The window's scale is the display's — the cascade stops at a window — so
 * this is also the unit of `ev.screenX`/`screenY` (src/events.js), which a
 * pointer-anchored popup is placed at.
 */
export function windowScale(node) {
  const win = node?.isWindow ? node : node?.root;
  return win?.scale ?? node?.scale ?? 1;
}

/** The node's rect on the screen in device pixels: the owner window's
 *  position plus its laid-out box. */
function deviceScreenRect(node) {
  const origin = windowOrigin(node);
  return {
    x: origin.x + node.abs.x,
    y: origin.y + node.abs.y,
    width: node.abs.width,
    height: node.abs.height,
  };
}

/**
 * A node's laid-out rect in **screen** coordinates: the owner window's
 * position plus the node's own box.
 *
 * `_screenOrigin` is what the server says the window is at; `x`/`y` are
 * frame-relative under a reparenting window manager and are only a fallback
 * (the headless mock has no server to ask).
 *
 * Exported because a popup sometimes has to know where its *trigger* is and
 * not only where to put itself — a tooltip's arrow points at the middle of
 * the thing it annotates, which stops being the middle of the tooltip as
 * soon as a screen edge slides one of them.
 */
export function screenRect(node) {
  if (!node?.abs) return null;
  // Logical pixels, like every rect application code touches: this is a
  // public export, and the rects it is compared against — `anchorRect`'s
  // result, `anchorArea` — answer in logical too. The device-pixel sum
  // (origin + abs) divides once, here; a caller that needs the device rect
  // is placement math and multiplies back by `windowScale(node)` itself. On
  // a 1x display the two units coincide, which is how a mix survived until
  // the first 2x backend ran the tooltip arrow into the wrong half of the
  // bubble.
  //
  // The **window's** logical pixels, not the node's: a screen rect is in
  // the desktop's space, which has one scale, and is compared with popup
  // rects, which are windows of their own (`windowScale`).
  const s = windowScale(node);
  const rect = deviceScreenRect(node);
  return {
    x: rect.x / s,
    y: rect.y / s,
    width: rect.width / s,
    height: rect.height / s,
  };
}

/** Where the node's owner window is on the screen. Exported for the one
 * caller that anchors to a *point* rather than to a node's rect — the edit
 * menu opens at the pointer, whose coordinates arrive window-relative on the
 * event (`openEditMenu`, nodes/editmenupopup.js). */
export function windowOrigin(node) {
  const win = node?.root?.window;
  return win?._screenOrigin ?? { x: win?.x ?? 0, y: win?.y ?? 0 };
}

/**
 * The rect of the window that owns `node`, on the screen, in logical
 * pixels: what a dialog is centred over. From the window rather than from
 * the root's laid-out box, because a dialog that opens with its owner is
 * asked for it before that box has been laid out — the window already has
 * its size. Null with no window yet.
 */
export function windowRect(node) {
  const win = node?.root?.window;
  if (!win) return null;
  const origin = windowOrigin(node);
  const s = windowScale(node);
  return {
    x: origin.x / s,
    y: origin.y / s,
    width: win.width / s,
    height: win.height / s,
  };
}

/**
 * The rect within a node that a popup is anchored to, in the node's own
 * coordinates — a caret, a table cell, a chart datapoint, the span under a
 * text-range tooltip. `width`/`height` default to 0, so `{x, y}` alone is a
 * point.
 *
 * Node-relative rather than screen-relative because the caller measures it
 * against its own content, and because it then survives everything that
 * moves the node: the window being dragged, an ancestor scrolling, the
 * node's own layout shifting. That is what lets `useAnchorTracking` follow a
 * caret with no extra work — it re-reads the options and the node, and the
 * offset between them is still true.
 */
export function subRect(node, at) {
  if (!node?.abs) return null;
  if (!at) return node.abs;
  return {
    x: node.abs.x + (at.x ?? 0),
    y: node.abs.y + (at.y ?? 0),
    width: at.width ?? 0,
    height: at.height ?? 0,
  };
}

/** `at` in logical pixels (it comes off an `anchor` prop) → the same rect in
 *  the device pixels `node.abs` and everything downstream are in. */
function deviceAt(at, s) {
  if (!at || s === 1) return at;
  return {
    ...at,
    ...(typeof at.x === 'number' && { x: at.x * s }),
    ...(typeof at.y === 'number' && { y: at.y * s }),
    ...(typeof at.width === 'number' && { width: at.width * s }),
    ...(typeof at.height === 'number' && { height: at.height * s }),
  };
}

/**
 * Has the thing this popup points at scrolled out of view? The check paint
 * culling uses (`Node._offscreen`), without the pixel paint allows for ink
 * past a box, and asked about the sub-rect rather than about the node: an
 * editor scrolls its own text, so the caret leaves the viewport a long time
 * before the editor does.
 *
 * A degenerate rect counts as its own thinnest visible version — a caret is
 * a line with no width and a `{x, y}` anchor is a point with neither, and
 * having no area is not the same as being off screen.
 */
export function anchorOffscreen(node, at) {
  const rect = subRect(node, deviceAt(at, node?.scale ?? 1));
  if (!rect || typeof node._offscreen !== 'function') return false;
  return node._offscreen({
    x: rect.x,
    y: rect.y,
    width: Math.max(rect.width, 1),
    height: Math.max(rect.height, 1),
  });
}

/**
 * The area a popup anchored to this node may be placed in: the usable part
 * of the monitor the node is on.
 *
 * The same answer `<window width="auto">` is capped by (`src/screens.js`) —
 * per-monitor, minus the panels — rather than `screen.pixel_width`, which is
 * the whole virtual desktop. On a two-head setup that difference is the
 * difference between a menu flipping at the edge of the monitor it is on and
 * a menu that only flips at the far edge of the *other* monitor, having
 * opened halfway across the seam. `null` where there is nothing to ask,
 * which is the headless mock and a server with no Xinerama and no screen:
 * placement then neither flips nor clamps.
 */
export function anchorArea(node) {
  const area = deviceAnchorArea(node);
  const s = windowScale(node);
  if (!area || s === 1) return area;
  // Public callers size popups from this — `maxHeight` styles, widths —
  // and those are logical like every style, so the answer is too: in the
  // popup's logical pixels, which are the window's (`windowScale`).
  return {
    x: area.x / s,
    y: area.y / s,
    width: area.width / s,
    height: area.height / s,
  };
}

/** The same area in device pixels, for placement math that runs against
 *  `abs` rects and window origins — here and in the edit menu's. */
export function deviceAnchorArea(node) {
  const app = node?.app;
  if (!app) return null;
  // The whole rect, not its corner: a window straddling two monitors has
  // nodes on each, and the monitor a node is on is the one it covers most of
  // (`monitorAt`, src/screens.js).
  return availableArea(app, node.abs ? deviceScreenRect(node) : null);
}

/**
 * Where to put a `<popup>` anchored to a drawn node, in **screen**
 * coordinates: the owner window's position plus the node's laid-out rect.
 *
 * `placement` is a preference, not a promise — a menu near the bottom of
 * the screen flips above its trigger rather than opening off-screen, and
 * the result is clamped into the screen either way. The chosen side comes
 * back as `placement` so the caller can style accordingly.
 *
 * `at` anchors to a rect **inside** the node instead of to the node itself
 * (see `subRect`): the caret in an editor, a cell in a table, a point on a
 * chart. Everything else then reads that rect — the side it flips on, the
 * edge it aligns to, the gap `offset` leaves — so a popup anchored to a
 * caret behaves exactly like one anchored to a small widget that happens to
 * be there.
 *
 * `alignTo` takes the two axes from **different** nodes: the placement edge
 * from `node`, the alignment from `alignTo`. A submenu is the case that
 * needs it — it belongs against the outer edge of the menu it comes out of,
 * but lined up with the row that spawned it, and that row is inset by the
 * menu's border and padding. Anchoring both to the row opens the submenu
 * *over* its parent by exactly that inset. Both nodes must be in the same
 * window, which is what lets one origin serve both.
 *
 * `alignOffset` shifts the result along the *alignment* axis, where `offset`
 * moves it along the placement one — and it is applied before the clamp, so
 * a popup nudged towards a screen edge is still brought back from it. What
 * needs it is the difference between lining up a **surface** and lining up
 * what is drawn **in** it: a submenu whose top edge is level with the row
 * that opened it has its first item a border and a padding lower down, and
 * the eye lines up the items, not the boxes.
 *
 * ## Which side is which
 *
 * `placement: 'center'` is no side at all: the popup goes **over** the
 * anchor, the middle of one on the middle of the other, and is only clamped
 * — a dialog over its owner window (`centerRect`, and `Dialog` through a
 * `<popup anchor>`).
 *
 * `placement: 'start'` and `'end'` are the **logical** sides, and they are
 * what a submenu wants: a menu opens away from the edge its rows begin at, so
 * it goes out to the right in an LTR menu and out to the left in an RTL one.
 * `'left'`/`'right'` stay available and stay physical, for the rare placement
 * that really is about the screen. `align: 'start'`/`'end'` mirror the same
 * way — but only when the popup is above or below its trigger, since with a
 * popup beside it the alignment axis is vertical and nothing about a vertical
 * axis mirrors.
 *
 * The direction comes from the anchoring node, so a menu inside a mirrored
 * panel opens the mirrored way without its widget being told.
 */
export function anchorRect(node, options = {}) {
  if (!node?.abs) return null;
  // Options are logical pixels — they come from application code, like
  // every length — and so is the returned rect, which is headed for a
  // popup's `x`/`y` props. The math between runs in device pixels, because
  // `abs`, the window origin and the monitor area are (src/scale.js).
  //
  // Two logical units, when a `scale` prop is above the node. `at` is a
  // rect **inside** the node, measured the way its own events and styles
  // are, so it is in the node's (`node.scale`); the popup's size, the
  // offsets and the result are the popup's, which are the window's
  // (`windowScale`). Without a `scale` prop the two are the same number.
  const s = windowScale(node);
  // The anchor is the sub-rect where there is one, all the way through:
  // the side that flips, the edge that aligns, and — since a popup with no
  // size of its own is as wide as the thing it hangs off — the default
  // width.
  const anchor = subRect(node, deviceAt(options.at, node.scale ?? 1));
  // the rect the *alignment* reads, which is the anchor's own unless the
  // caller split the two axes — one origin serves both, since both nodes are
  // in the same window
  const cross = options.alignTo ? (subRect(options.alignTo) ?? anchor) : anchor;
  const origin = windowOrigin(node);
  const onScreen = (r) => ({
    x: origin.x + r.x,
    y: origin.y + r.y,
    width: r.width,
    height: r.height,
  });
  return placeAgainst(
    onScreen(anchor),
    onScreen(cross),
    deviceAnchorArea(node),
    s,
    { ...options, direction: options.direction ?? node.direction },
  );
}

/**
 * The same placement against a rect **on the screen**, with no node behind
 * it: the frame of the tray item a click reports, or a point where the
 * pointer was. `rect` is logical screen pixels, the unit a popup's `x`/`y`
 * are in, and `{ x, y }` alone is a point; the result is logical too.
 *
 * `scale` is the display's, since there is no node to ask, and `direction`
 * decides what `'start'` and `'end'` mean — a node's anchor takes both from
 * the node. The popup is kept on the monitor the rect is on.
 */
export function anchorScreenRect(app, rect, options = {}) {
  if (typeof rect?.x !== 'number' || typeof rect?.y !== 'number') return null;
  const s = options.scale ?? 1;
  const anchor = {
    x: rect.x * s,
    y: rect.y * s,
    width: (rect.width ?? 0) * s,
    height: (rect.height ?? 0) * s,
  };
  // The monitor is picked from the whole rect rather than its top-left
  // corner, because a tray item's frame is not inside its own display: a
  // menu-bar button reports a rect that starts a few points above the top
  // edge, and the corner alone lands on whichever display happens to reach
  // up past it — a different one, on a desk with a taller head (#618).
  const area = app ? availableArea(app, anchor) : null;
  return placeAgainst(anchor, anchor, area, s, options);
}

/**
 * The placement both anchors share, in device pixels: `anchor` is the rect
 * the popup hangs off, `cross` the one it aligns to, both on the screen, and
 * `area` what it is kept inside — null where there is nothing to ask, and it
 * then neither flips nor clamps.
 */
function placeAgainst(anchor, cross, area, s, options) {
  const {
    placement = 'bottom',
    align = 'start',
    alignOffset: logicalAlignOffset = 0,
    offset: logicalOffset = 2,
    // A popup that covers its own anchor — a native popup button's menu,
    // which opens with the chosen row over the control — has no other side
    // to flip to: it is clamped into the screen instead, as AppKit clamps.
    flip = true,
    direction,
  } = options;
  const alignOffset = logicalAlignOffset * s;
  const offset = logicalOffset * s;
  const rtl = direction === 'rtl';

  const width = options.width !== undefined ? options.width * s : anchor.width;
  const height = options.height !== undefined ? options.height * s : 0;

  const ax = anchor.x;
  const ay = anchor.y;
  const aw = anchor.width;
  const ah = anchor.height;
  const cx = cross.x;
  const cy = cross.y;

  const left = area?.x ?? 0;
  const top = area?.y ?? 0;
  const right = area ? area.x + area.width : null;
  const bottom = area ? area.y + area.height : null;

  // `mirrored` is only ever true on the horizontal axis: `alignAlong` serves
  // both, and a vertically-aligned popup's `start` is the top in every
  // direction there is.
  const alignAlong = (start, size, extent, mirrored) => {
    const edge =
      align === 'center'
        ? 'center'
        : (align === 'end') !== mirrored
          ? 'end'
          : 'start';
    return (
      alignOffset +
      (edge === 'center'
        ? start + (size - extent) / 2
        : edge === 'end'
          ? start + size - extent
          : start)
    );
  };

  let side =
    placement === 'start'
      ? rtl
        ? 'right'
        : 'left'
      : placement === 'end'
        ? rtl
          ? 'left'
          : 'right'
        : placement;
  let x;
  let y;

  if (side === 'center') {
    // Over the anchor rather than beside it: the middle of the one on the
    // middle of the other, on both axes. Nothing to flip to, and nothing
    // for `align` or an `offset` to mean — the clamp below is the whole of
    // what keeps it on the screen.
    x = ax + (aw - width) / 2;
    y = ay + (ah - height) / 2;
  } else if (side === 'bottom' || side === 'top') {
    const below = ay + ah + offset;
    const above = ay - height - offset;
    if (
      flip &&
      side === 'bottom' &&
      bottom != null &&
      below + height > bottom &&
      above >= top
    ) {
      side = 'top';
    } else if (
      flip &&
      side === 'top' &&
      above < top &&
      (bottom == null || below + height <= bottom)
    ) {
      side = 'bottom';
    }
    y = side === 'bottom' ? below : above;
    x = alignAlong(cx, cross.width, width, rtl);
  } else {
    const after = ax + aw + offset;
    const before = ax - width - offset;
    if (
      side === 'right' &&
      right != null &&
      after + width > right &&
      before >= left
    ) {
      side = 'left';
    } else if (
      side === 'left' &&
      before < left &&
      (right == null || after + width <= right)
    ) {
      side = 'right';
    }
    x = side === 'right' ? after : before;
    y = alignAlong(cy, cross.height, height, false);
  }

  if (right != null) x = Math.max(left, Math.min(x, right - width));
  if (bottom != null && height) y = Math.max(top, Math.min(y, bottom - height));

  // Back to logical on the way out. Rounded in *device* pixels first, so
  // the placement still lands on the device grid it was computed on.
  return {
    x: Math.round(x) / s,
    y: Math.round(y) / s,
    width: width / s,
    height: height / s,
    placement: side,
  };
}

/**
 * Where to put a `<popup>` of this size **centred over the owner window**,
 * in screen coordinates, clamped into the screen. A dialog is anchored to
 * the window rather than to a widget — `placement: 'center'` against the
 * window's rect, which is what this is.
 */
export function centerRect(node, { width, height }) {
  if (!node) return null;
  // Logical in, logical out, device in between — anchorRect's contract,
  // for the same caller: the result becomes a popup's `x`/`y` props, in the
  // window's logical pixels however the node is zoomed.
  const s = windowScale(node);
  const win = node.root?.window;
  // `_screenOrigin` for the same reason `anchorRect` uses it: `x`/`y` come
  // from ConfigureNotify, and under a reparenting window manager those can be
  // relative to the *frame* rather than the root — which would centre the
  // dialog off by the size of the decoration. The server's own answer is
  // right whatever the WM did. (quartz-wm happens to report root-relative
  // coordinates, so the two agree there; that is not something to rely on.)
  // The raw coordinates stay as the fallback, since the headless mock has no
  // server to ask.
  const origin = windowOrigin(node);
  const over = {
    x: origin.x,
    y: origin.y,
    width: win?.width ?? width * s,
    height: win?.height ?? height * s,
  };
  const at = placeAgainst(over, over, deviceAnchorArea(node), s, {
    placement: 'center',
    width,
    height,
  });
  return { x: at.x, y: at.y, width: at.width, height: at.height };
}
