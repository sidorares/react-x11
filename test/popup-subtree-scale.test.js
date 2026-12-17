// Popups opened from a subtree zoomed with the `scale` prop come up where
// they belong.
//
// A `<popup>` is a window of its own, so its `x`/`y` are in the window's
// logical pixels — the display scale's — whatever `scale` props sit above
// the element that opened it (docs/scale.md, "A real X window is its own
// root"). The popup geometry used to be computed in the node's *effective*
// scale instead, the display's times the zoom: a `<ContextMenu>` inside a
// pane zoomed to 150% opened at two thirds of the pointer's screen position,
// up and to the left of it — the further from the screen's corner the click,
// the further off — and was clamped into a screen a third smaller than the
// real one. An anchored `<popup>` was off by the same factor.
//
// Each case runs at display scale 1 and 2, so a fix that divides by the
// wrong one of the two factors fails one of them. The safe polygon a
// submenu holds open is the display-scale half of the same mistake: the
// pointer in device pixels against a submenu rect in logical ones.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';

import {
  act,
  cleanup,
  renderX11,
  screen,
  screenPointOf,
  settle,
  userEvent,
  waitFor,
} from '../src/testing/index.js';
import {
  ContextMenu,
  Select,
  anchorArea,
  anchorRect,
  centerRect,
  screenRect,
} from '../src/index.js';

const require = createRequire(import.meta.url);
const FONTS = {
  'sans-serif': path.join(
    path.dirname(require.resolve('katex/package.json')),
    'dist',
    'fonts',
    'KaTeX_Main-Regular.ttf',
  ),
};
// logical, like the `<window>` the harness wraps the tree in
const WINDOW = { width: 400, height: 300 };
const ZOOM = 1.5;

const h = React.createElement;

afterEach(cleanup);

const ITEMS = [{ label: 'Cut' }, { label: 'Copy' }, { label: 'Paste' }];

/** By default the screen is the window's size, in device pixels, so the
 *  window's edges are the screen's and the clamp has an edge to be tested
 *  against. */
const render = (element, scale, logicalScreen = WINDOW) =>
  renderX11(element, {
    ...WINDOW,
    scale,
    screen: {
      width: logicalScreen.width * scale,
      height: logicalScreen.height * scale,
    },
    fonts: FONTS,
  });

/** Where the server put a window, in device pixels of the screen. */
async function serverGeometry(app, win) {
  await settle(app);
  const g = await new Promise((resolve, reject) =>
    app.X.GetGeometry(win.id, (err, geometry) =>
      err ? reject(err) : resolve(geometry),
    ),
  );
  return { x: g.xPos, y: g.yPos, width: g.width, height: g.height };
}

/** The open menu's popup, or null. */
function menuPopup() {
  const [list] = screen.queryAllByRole('menu');
  let node = list;
  while (node && node.props?.windowType !== 'popup_menu') node = node.parent;
  return node ?? null;
}

/**
 * The menu inside the zoomed box — the shape an app zooming a pane has: the
 * pane is zoomed, and the pane's content is what offers the menu. A filler
 * pushes the target away from the window's corner, since a click at the
 * corner is where every wrong factor still gives the right answer.
 */
const menuInZoom = () =>
  h(
    'box',
    { scale: ZOOM, style: { flexGrow: 1 } },
    h(
      ContextMenu,
      { items: ITEMS, style: { flexGrow: 1, padding: 40 } },
      h(
        'box',
        { style: { alignSelf: 'flex-start', padding: 4 } },
        h('text', null, 'target'),
      ),
    ),
  );

/** The zoom inside the menu: the target is zoomed, the menu's box is not. */
const zoomInMenu = () =>
  h(
    ContextMenu,
    { items: ITEMS, style: { flexGrow: 1, padding: 60 } },
    h(
      'box',
      { scale: ZOOM, style: { alignSelf: 'flex-start', padding: 4 } },
      h('text', null, 'target'),
    ),
  );

/**
 * Right-click the target and check that the menu came up where the pointer
 * is: its popup's props in the window's logical pixels, and the window the
 * server made from them in device pixels.
 */
async function opensAtPointer(tree, scale) {
  const view = await render(tree, scale);
  const target = screen.getByText('target');
  // device pixels of the screen, which is what injection takes
  const at = screenPointOf(target);
  await userEvent.click(target, { button: 3 });
  const popup = menuPopup();
  assert.ok(popup, 'the menu opened');
  assert.deepEqual(
    [popup.props.x, popup.props.y],
    [at.x / scale, at.y / scale],
    `at the pointer, in the window's logical pixels (scale ${scale})`,
  );
  assert.equal(popup.scale, scale, 'and drawn at the window’s scale');
  const placed = await serverGeometry(view.app, popup.window);
  assert.deepEqual(
    [placed.x, placed.y],
    [at.x, at.y],
    `the server's window is at the pointer, in device pixels (scale ${scale})`,
  );
}

for (const scale of [1, 2]) {
  test(`a menu inside a zoomed box opens at the pointer (display scale ${scale})`, async () => {
    await opensAtPointer(menuInZoom(), scale);
  });

  test(`a menu around a zoomed box opens at the pointer (display scale ${scale})`, async () => {
    await opensAtPointer(zoomInMenu(), scale);
  });

  test(`a menu inside a zoomed box is clamped to the screen's edges (display scale ${scale})`, async () => {
    const view = await render(
      h(
        'box',
        { scale: ZOOM, style: { flexGrow: 1 } },
        h(
          ContextMenu,
          { items: ITEMS, style: { flexGrow: 1 } },
          h('box', { style: { flexGrow: 1 } }),
          h(
            'box',
            { style: { alignSelf: 'flex-end', padding: 4 } },
            h('text', null, 'corner'),
          ),
        ),
      ),
      scale,
    );
    await userEvent.click(screen.getByText('corner'), { button: 3 });
    const popup = menuPopup();
    assert.ok(popup, 'the menu opened');
    const { x, y, width, height } = popup.props;
    // the screen is the window's size, so its right and bottom edges are
    // the window's: logical, in the window's unit, not the zoomed box's
    assert.equal(x + width, WINDOW.width, 'against the right edge');
    assert.equal(y + height, WINDOW.height, 'against the bottom edge');
    await settle(view.app);
  });
}

const NESTED = [
  { label: 'New' },
  {
    label: 'Export',
    items: [{ label: 'PNG' }, { label: 'SVG' }, { label: 'PDF' }],
  },
  { label: 'Quit' },
];

const menus = () => screen.queryAllByRole('menu').length;
const row = (name) => screen.getByRole('menuitem', { name });

for (const scale of [1, 2]) {
  test(`a diagonal toward an open submenu keeps it open (display scale ${scale})`, async () => {
    // a screen with room for the submenu at the menu's end, so it does not
    // flip back over the menu
    await render(
      h(
        ContextMenu,
        { items: NESTED, style: { flexGrow: 1, padding: 20 } },
        h(
          'box',
          { style: { alignSelf: 'flex-start', padding: 4 } },
          h('text', null, 'target'),
        ),
      ),
      scale,
      { width: 800, height: 600 },
    );
    await userEvent.click(screen.getByText('target'), { button: 3 });
    assert.equal(menus(), 1, 'the menu opened');

    // over Export, left of its middle: the submenu opens
    const exportRow = row('Export');
    await userEvent.hover(exportRow, { dx: -20 * scale });
    await waitFor(() => assert.equal(menus(), 2, 'the submenu opened'));
    // a second move over the row the submenu belongs to is where the
    // triangle's apex is taken from
    await userEvent.hover(exportRow, { dx: -10 * scale });

    // the diagonal: down onto Quit, near its end, heading for the submenu —
    // a real pointer path, so the event's window point and its screen point
    // agree, and the screen point is the one the triangle is built from
    const quitRow = row('Quit');
    await userEvent.hover(quitRow, {
      dx: quitRow.abs.width / 2 - 4 * scale,
    });
    // a while, but well inside the hold (SAFE_HOVER_DELAY, 320ms), so a
    // switch that landed a tick late is still seen
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    assert.equal(menus(), 2, 'the submenu is held open on the way to it');

    // away from the submenu, the switch is immediate: the hold above was the
    // triangle's, not a delay every move pays
    await userEvent.hover(quitRow, { dx: -quitRow.abs.width / 2 + 4 * scale });
    await waitFor(() => assert.equal(menus(), 1, 'the submenu closed'));
  });

  test(`a popup anchored to a node in a zoomed box opens against it (display scale ${scale})`, async () => {
    const target = React.createRef();
    const view = await render(
      h(
        'box',
        { scale: ZOOM, style: { flexGrow: 1, padding: 30 } },
        h('box', {
          ref: target,
          style: { width: 40, height: 20, alignSelf: 'flex-start' },
        }),
        h(
          'popup',
          { anchor: { to: target, placement: 'bottom', offset: 0 } },
          h('box', { style: { width: 50, height: 10 } }),
        ),
      ),
      scale,
      { width: 800, height: 600 },
    );
    const node = target.current;
    const popup = node.parent.children.find((n) => n.isWindow);
    assert.ok(popup?.window, 'the popup is up');
    const origin = view.window._screenOrigin ?? { x: 0, y: 0 };
    const placed = await serverGeometry(view.app, popup.window);
    assert.deepEqual(
      placed,
      {
        x: origin.x + node.abs.x,
        y: origin.y + node.abs.y + node.abs.height,
        // the popup is not zoomed: its content is drawn at the app's size
        width: 50 * scale,
        height: 10 * scale,
      },
      'under the node it hangs off, in device pixels',
    );

    // and the public functions behind it answer in the popup's unit — the
    // window's — whatever zoom the node is under
    const screenAt = screenRect(node);
    assert.deepEqual(screenAt, {
      x: (origin.x + node.abs.x) / scale,
      y: (origin.y + node.abs.y) / scale,
      width: node.abs.width / scale,
      height: node.abs.height / scale,
    });
    assert.deepEqual(anchorArea(node), {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    });
    const rect = anchorRect(node, { width: 50, height: 10, offset: 0 });
    assert.deepEqual(
      [rect.x, rect.y, rect.width, rect.height],
      [screenAt.x, screenAt.y + screenAt.height, 50, 10],
    );
    // `at` is inside the node, in the node's own unit — the zoomed one —
    // the way its events and its styles are
    const at = anchorRect(node, {
      at: { x: 10, y: 10 },
      width: 50,
      height: 10,
      offset: 0,
    });
    assert.deepEqual(
      [at.x, at.y],
      [screenAt.x + 10 * ZOOM, screenAt.y + 10 * ZOOM],
    );
    // a dialog's centring: over the window, in the window's unit
    const centred = centerRect(node, { width: 100, height: 50 });
    assert.deepEqual(
      [centred.x, centred.y],
      [
        origin.x / scale + (WINDOW.width - 100) / 2,
        origin.y / scale + (WINDOW.height - 50) / 2,
      ],
    );
  });

  test(`a Select in a zoomed box drops its list under the trigger, as wide as it (display scale ${scale})`, async () => {
    await render(
      h(
        'box',
        { scale: ZOOM, style: { flexGrow: 1, padding: 20 } },
        h(Select, {
          options: ['a', 'b'],
          value: 'a',
          open: true,
          onChange() {},
          // wider than its labels, so the list takes the trigger's width
          style: { width: 160, alignSelf: 'flex-start' },
        }),
      ),
      scale,
      { width: 800, height: 600 },
    );
    const trigger = screen.getByRole('combobox');
    const list = await waitFor(() => screen.getByRole('listbox'));
    let popup = list;
    while (popup && !popup.isWindow) popup = popup.parent;
    const on = screenRect(trigger);
    assert.equal(popup.props.x, on.x, 'level with the trigger');
    assert.ok(
      popup.props.y >= on.y + on.height,
      `below it: ${popup.props.y} against ${on.y + on.height}`,
    );
    assert.equal(
      popup.props.width,
      on.width,
      'as wide as the trigger is on the screen, which is its zoomed width',
    );
  });
}
