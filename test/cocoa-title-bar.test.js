// `<window titleBar="overlay">` on the Cocoa backend (@windowkit/appkit's
// title bar verbs): the bridge is asked for the overlay, `useTitleBar()` says
// what to keep clear of from the first paint, and the drag areas it is told
// of are the bar, less what takes presses there, plus what `windowDrag` says.
// Over the fake bridge, which answers as the real one does in pump mode.
import assert from 'node:assert';
import { afterEach, test } from 'node:test';
import React, { useState } from 'react';

import { createRoot, useTitleBar } from '../src/index.js';
import { fakeCocoaApp, fakeCocoaBridge } from './helpers/cocoa-bridge.js';

process.env.NO_AT_BRIDGE ??= '1';

const h = React.createElement;
const tick = () => new Promise((resolve) => setImmediate(resolve));

/** The fake bridge with the title bar verbs: `verbs: false` is one older. */
function bridge({ verbs = true, buttons } = {}) {
  const native = fakeCocoaBridge();
  if (!verbs) {
    // the fake answers any name: an older bridge has no such verb
    native.setWindowTitleBar = undefined;
    native.setWindowDragRegions = undefined;
    return native;
  }
  native.drag = [];
  native.bars = [];
  native.setWindowTitleBar = (handle, titleBar) => {
    native.bars.push(titleBar);
    handle.options.titleBar = titleBar;
  };
  native.setWindowDragRegions = (handle, regions) => native.drag.push(regions);
  native.getWindowFrame = (handle) => {
    const asked = handle.options.titleBar;
    const height = asked?.height ?? 28;
    const y = Math.floor((height - 16) / 2);
    const { x = 0, y: top = 0, width, height: tall } = handle.options;
    return {
      x,
      y: top,
      width,
      height: tall,
      titleBar: asked
        ? {
            height,
            buttons: buttons ?? { x: y + 1, y, width: 54, height: 16 },
          }
        : null,
    };
  };
  return native;
}

const roots = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await root.unmount();
});

async function mount(children, { native = bridge(), ...props } = {}) {
  const { app } = fakeCocoaApp({}, { native });
  const root = await createRoot({ app });
  roots.push(root);
  const render = async (next = {}, kids = children) => {
    root.render(
      h('window', { width: 400, height: 300, ...props, ...next }, kids),
    );
    await tick();
    app._tickFrames();
    await tick();
  };
  await render();
  const wnd = [...app._windows.values()][0];
  return { native, app, root, wnd, render };
}

/** What a component in the window read from `useTitleBar()`, render by render. */
function probe(children) {
  const seen = [];
  function Probe() {
    seen.push(useTitleBar());
    return children ?? null;
  }
  return { seen, last: () => seen.at(-1), element: h(Probe) };
}

const overlay = { titleBar: 'overlay', titleBarHeight: 40 };

test('the bridge is asked for the overlay, and the hook says what to keep clear of', async () => {
  const bar = probe();
  const { wnd, native } = await mount(bar.element, overlay);
  assert.deepEqual(wnd._h.options.titleBar, { overlay: true, height: 40 });
  assert.deepEqual(bar.last(), {
    overlay: true,
    height: 40,
    insetLeft: 13 + 54 + 13,
    insetRight: 0,
  });
  assert.equal(native.bars.length, 0, 'asked at creation, not after');
});

test('no overlay: nothing to keep clear of, and the bridge is not asked', async () => {
  const bar = probe();
  const { wnd, native } = await mount(bar.element);
  assert.equal('titleBar' in wnd._h.options, false);
  assert.equal(bar.last().overlay, false);
  assert.equal(bar.last().height, 0);
  assert.deepEqual(native.drag, []);
});

test('a bridge without the verbs keeps the system title bar', async () => {
  const bar = probe();
  const { wnd } = await mount(bar.element, {
    ...overlay,
    native: bridge({ verbs: false }),
  });
  assert.equal('titleBar' in wnd._h.options, false);
  assert.equal(bar.last().overlay, false);
});

test('a right-to-left bar keeps its buttons clear on the right', async () => {
  const bar = probe();
  await mount(bar.element, {
    ...overlay,
    native: bridge({ buttons: { x: 333, y: 12, width: 54, height: 16 } }),
  });
  assert.equal(bar.last().insetLeft, 0);
  assert.equal(bar.last().insetRight, 13 + 54 + 13);
});

test('window-titlebar takes the buttons away in full screen and brings them back', async () => {
  const bar = probe();
  const { app, wnd } = await mount(bar.element, overlay);
  const told = async (buttons) => {
    app._route({
      type: 'window-titlebar',
      windowNumber: wnd.windowNumber,
      titleBar: { height: 40, buttons },
    });
    await tick();
  };
  await told(null);
  assert.deepEqual(bar.last(), {
    overlay: true,
    height: 40,
    insetLeft: 0,
    insetRight: 0,
  });
  await told({ x: 13, y: 12, width: 54, height: 16 });
  assert.equal(bar.last().insetLeft, 80);
});

test('the height changes on a live window', async () => {
  const bar = probe();
  const { native, render } = await mount(bar.element, overlay);
  await render({ titleBarHeight: 52 });
  assert.deepEqual(native.bars.at(-1), { overlay: true, height: 52 });
  assert.equal(bar.last().height, 52);
  assert.equal(bar.last().insetLeft, 19 + 54 + 19);
  await render({ titleBar: 'system' });
  assert.equal(native.bars.at(-1), null);
  assert.equal(bar.last().overlay, false);
});

/** The last areas the bridge was told of, `[x, y, width, height, drag]`. */
const areas = (native) =>
  native.drag.at(-1).map((r) => [r.x, r.y, r.width, r.height, r.drag]);

test('the bar drags, less what takes presses in it', async () => {
  const noop = () => {};
  const tree = h(
    'box',
    // a container of the whole bar: its handler is no control in it
    { style: { flexGrow: 1 }, onContextMenu: noop },
    h(
      'box',
      { style: { flexDirection: 'row', height: 40 } },
      h('box', { style: { width: 80 } }),
      h('box', { style: { width: 100, height: 40 }, onClick: noop }),
      h('text', { style: { width: 40 } }, 'title'),
      h('box', { style: { width: 30, height: 40 }, focusable: true }),
      h('box', { style: { width: 50, height: 40 }, onMouseEnter: noop }),
    ),
    // below the bar: pressed, and no part of it
    h('box', { style: { height: 100 }, onClick: noop }),
  );
  const { native } = await mount(tree, overlay);
  assert.deepEqual(areas(native), [
    [0, 0, 400, 40, true],
    [80, 0, 100, 40, false], // the tab
    [220, 0, 30, 40, false], // the focusable one
  ]);
});

test('windowDrag adds an area and takes one away', async () => {
  const noop = () => {};
  const tree = h(
    'box',
    { style: { flexGrow: 1, flexDirection: 'column' } },
    h('box', { style: { height: 40, width: 60, windowDrag: 'no-drag' } }),
    h(
      'box',
      { style: { height: 100, width: 120, windowDrag: 'drag' } },
      h('box', { style: { height: 20 }, onClick: noop }),
    ),
  );
  const { native } = await mount(tree, overlay);
  assert.deepEqual(areas(native), [
    [0, 0, 400, 40, true],
    [0, 0, 60, 40, false],
    [0, 40, 120, 100, true],
    [0, 40, 120, 20, false], // a button in the footer of the drag area
  ]);
});

test('what is scrolled away, hidden or transparent to the pointer keeps nothing', async () => {
  const noop = () => {};
  const control = (style) =>
    h('box', { style: { width: 20, height: 40, ...style }, onClick: noop });
  const tree = h(
    'box',
    { style: { flexDirection: 'row', height: 40 } },
    control({ display: 'none' }),
    control({ visibility: 'hidden' }),
    control({ pointerEvents: 'none' }),
    h(
      'box',
      { style: { width: 20, height: 40, overflow: 'hidden' } },
      control({ marginLeft: 40, flexShrink: 0 }),
    ),
  );
  const { native } = await mount(tree, overlay);
  assert.deepEqual(areas(native), [[0, 0, 400, 40, true]]);
});

test('a handler that comes and goes is told of with no layout', async () => {
  let toggle;
  function Toggled() {
    const [on, setOn] = useState(false);
    toggle = setOn;
    return h('box', {
      style: { width: 100, height: 40 },
      onClick: on ? () => {} : undefined,
    });
  }
  const { native, app } = await mount(h(Toggled), overlay);
  assert.deepEqual(areas(native), [[0, 0, 400, 40, true]]);
  const told = native.drag.length;
  toggle(true);
  await tick();
  app._tickFrames();
  await tick();
  assert.deepEqual(areas(native), [
    [0, 0, 400, 40, true],
    [0, 0, 100, 40, false],
  ]);
  assert.equal(native.drag.length, told + 1, 'once for one change');
});

test('a press on a drag area closes a menu that holds the grab, and presses nothing', async () => {
  const dismissed = [];
  const pressed = [];
  const tree = h(
    'box',
    { style: { flexGrow: 1 }, onMouseDown: () => pressed.push('window') },
    h(
      'popup',
      {
        width: 100,
        height: 60,
        x: 100,
        y: 100,
        grab: true,
        onDismiss: (ev) => dismissed.push(ev.reason),
      },
      h('box', { style: { flexGrow: 1 } }),
    ),
  );
  const { app, wnd } = await mount(tree, overlay);
  app._tickFrames();
  await tick();
  app._route({
    type: 'window-drag-press',
    windowNumber: wnd.windowNumber,
    x: 200,
    y: 10,
    gx: 200,
    gy: 10,
    button: 1,
    time: performance.now(),
  });
  await tick();
  assert.deepEqual(dismissed, ['press']);
  assert.deepEqual(pressed, []);
});

test('the first layout already keeps clear of the buttons', async () => {
  const widths = [];
  function Gap() {
    const bar = useTitleBar();
    return h('box', {
      style: { width: bar.insetLeft, height: 10 },
      onLayout: (rect) => widths.push(rect.width),
    });
  }
  await mount(h('box', { style: { flexDirection: 'row' } }, h(Gap)), overlay);
  assert.equal(widths[0], 80, `laid out as ${widths}`);
});
