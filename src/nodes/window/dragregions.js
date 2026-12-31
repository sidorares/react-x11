// Where a press moves a window that draws in its title bar (`<window
// titleBar="overlay">`): the bar, and whatever says `windowDrag: 'drag'`, less
// what says `'no-drag'` and less what takes presses of its own.
//
// The backend is told in rectangles, ahead of the press. It answers the press
// where the live event is, on the UI thread, where nothing here can be asked
// (@windowkit/appkit `setWindowDragRegions`).

import { isFocusable } from '../../a11y.js';
import { isInvisible } from '../../visibility.js';

// What makes a node one that is pressed. `onDoubleClick` is not here because
// there is no such prop: a double click is `onClick` with a `detail` of 2.
const PRESS_PROPS = [
  'onClick',
  'onClickCapture',
  'onMouseDown',
  'onMouseDownCapture',
  'onMouseUp',
  'onMouseUpCapture',
  'onContextMenu',
  'onContextMenuCapture',
  'onDragStart',
];

const takesPresses = (node) =>
  Boolean(node.props.draggable) ||
  PRESS_PROPS.some((name) => node.props[name] != null) ||
  isFocusable(node);

function intersect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

const holds = (outer, inner) =>
  outer.x <= inner.x &&
  outer.y <= inner.y &&
  outer.x + outer.width >= inner.x + inner.width &&
  outer.y + outer.height >= inner.y + inner.height;

/**
 * The rectangles, device pixels from the window's corner, in the order they
 * answer: the last one holding a point says whether a press there moves the
 * window. That is paint order, so what is drawn over a drag area is what
 * decides under it, as it is for a hit test.
 *
 * A node that takes presses keeps them, without saying anything: a tab, a
 * button, a field in the bar. One that holds a whole drag area is the area's
 * container rather than a control in it — a root with an `onContextMenu`, a
 * map drawn under the bar — and keeps nothing, or the window could not be
 * moved at all.
 *
 * @param {object} root the window node, laid out
 * @param {number} barHeight the title bar's, in device pixels
 */
export function dragRegions(root, barHeight) {
  const window = { x: 0, y: 0, width: root.abs.width, height: root.abs.height };
  const bar = { x: 0, y: 0, width: window.width, height: barHeight };
  const regions = [{ ...bar, drag: true }];
  const areas = [bar];

  const visit = (node, clip) => {
    if (
      node.isWindow ||
      node.hidden ||
      node.style.display === 'none' ||
      node.style.pointerEvents === 'none' ||
      isInvisible(node)
    ) {
      return;
    }
    const rect = intersect(node.abs, clip);
    if (rect) {
      const drag = node.style.windowDrag;
      if (drag === 'drag') {
        regions.push({ ...rect, drag: true });
        areas.push(rect);
      } else if (drag === 'no-drag') {
        regions.push({ ...rect, drag: false });
      } else if (
        node.style.pointerEvents !== 'box-none' &&
        areas.some((area) => intersect(area, rect)) &&
        !areas.some((area) => holds(rect, area)) &&
        takesPresses(node)
      ) {
        regions.push({ ...rect, drag: false });
      }
    }
    const inner = node.clipsChildren() ? rect : clip;
    if (!inner) return;
    for (const child of node.paintOrder()) visit(child, inner);
  };

  for (const child of root.paintOrder()) visit(child, window);
  return regions;
}

// Windows whose backend can be told, for the commits that lay nothing out.
const watched = new Set();

/** After a commit: a handler may have come or gone with no frame owed. */
export function syncDragRegionsAfterCommit() {
  for (const node of watched) node._syncDragRegions();
}

/** Window-only methods, installed onto `WindowNode.prototype` by window.js. */
export class WindowDragRegions {
  _watchDragRegions() {
    if (typeof this.window?.setDragRegions === 'function') watched.add(this);
  }

  _unwatchDragRegions() {
    watched.delete(this);
  }

  /** Tell the backend where a press moves the window, if that has changed. */
  _syncDragRegions() {
    const bar = this.window?.titleBarBand?.();
    // a tree not laid out yet is read after the layout that places it
    if (bar == null || this.destroyed || this.needsLayout) return;
    const regions = dragRegions(this, bar);
    const key = regions
      .map((r) => `${r.x},${r.y},${r.width},${r.height},${Number(r.drag)}`)
      .join(';');
    if (key === this._dragRegionsKey) return;
    this._dragRegionsKey = key;
    this.window.setDragRegions(regions);
  }
}
