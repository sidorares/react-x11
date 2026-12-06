// A caller's `onFocus`/`onBlur` on the controls: they run with the event,
// after `useControl`'s own, which keeps drawing the focused border and the
// ring. Core's focus events do not bubble, so a handler on the control is
// the only way an app hears the focus move onto one — `<Html>` in
// @react-x11/components reports it to the page from there.
//
// `<Checkbox>` used to spread its own props over the hook's, so an `onFocus`
// there replaced the hook's and the ring stopped following the focus;
// `<Radio>` took no handler at all.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';

import {
  Button,
  Checkbox,
  Radio,
  RadioGroup,
  Switch,
  ThemeProvider,
  createRoot,
} from '../src/index.js';
import { createMockApp } from './helpers/mock-app.js';

const h = React.createElement;
const tick = () => new Promise((resolve) => setImmediate(resolve));
const XK_TAB = 0xff09;

async function flush(fn) {
  const previous = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await React.act(async () => {
      await fn?.();
    });
  } finally {
    globalThis.IS_REACT_ACT_ENVIRONMENT = previous;
  }
  await tick();
}

/** a mock app with a bezel store, so the controls take the native branch */
function bezelledApp() {
  const app = createMockApp();
  app.nativeBezels = {
    natural: () => ({ width: 16, height: 16 }),
    shadow: () => ({ top: 0, bottom: 0 }),
    get: () => ({ surface: {}, sx: 0, sy: 0, sw: 1, sh: 1 }),
  };
  return app;
}

const all = (node, out = []) => {
  out.push(node);
  for (const child of node.children) if (!child.isWindow) all(child, out);
  return out;
};
const byRole = (tree, role) => all(tree).filter((n) => n.props.role === role);

function press(app, wnd, keysym) {
  const keycode = (keysym % 248) + 8;
  app.X.keycode2keysyms[keycode] = [keysym];
  wnd.emit('keydown', { keycode, buttons: 0 });
  wnd.emit('keyup', { keycode, buttons: 0 });
}

function click(wnd, node) {
  const at = {
    x: node.abs.x + node.abs.width / 2,
    y: node.abs.y + node.abs.height / 2,
  };
  wnd.emit('mousedown', { ...at, keycode: 1 });
  wnd.emit('mouseup', { ...at, keycode: 1 });
}

/** a log the handlers write to, with the node each event was aimed at */
function recorder() {
  const log = [];
  const on = (who) => ({
    onFocus: (ev) => log.push(`${who}:focus`, ev.target),
    onBlur: (ev) => log.push(`${who}:blur`, ev.target),
  });
  return { log, on, names: () => log.filter((e) => typeof e === 'string') };
}

async function mountControls(app, on, controls) {
  const root = await createRoot({ app });
  await flush(() =>
    root.render(
      h(
        'window',
        { width: 400, height: 300 },
        h(
          ThemeProvider,
          { value: { controls } },
          h(Checkbox, { ...on('checkbox') }, 'Agree'),
          h(
            RadioGroup,
            { value: 'a', onChange: () => {} },
            h(Radio, { value: 'a', ...on('radio') }, 'A'),
          ),
          h(Switch, { ...on('switch') }),
          h(Button, { ...on('button') }, 'Save'),
        ),
      ),
    ),
  );
  const wnd = app.windows[0];
  const tree = wnd._reactX11Node;
  return {
    root,
    wnd,
    checkbox: byRole(tree, 'checkbox')[0],
    radio: byRole(tree, 'radio')[0],
    toggle: byRole(tree, 'switch')[0],
    button: byRole(tree, 'button')[0],
  };
}

test('drawn: each control hears its focus and blur, and its focused look stays', async () => {
  const app = createMockApp();
  const { log, on, names } = recorder();
  const { root, wnd, checkbox, radio, toggle, button } = await mountControls(
    app,
    on,
    'drawn',
  );
  const well = (node) => node.children[0];
  const resting = well(checkbox).style.borderColor;

  // by press
  await flush(() => click(wnd, checkbox));
  assert.deepEqual(names(), ['checkbox:focus']);
  assert.equal(log[1], checkbox, 'the event is aimed at the control');
  assert.notEqual(
    well(checkbox).style.borderColor,
    resting,
    "useControl's own onFocus still runs: the well takes the focus colour",
  );

  // by script, onto the radio: the checkbox blurs and the radio focuses
  await flush(() => radio.focus());
  assert.deepEqual(names(), ['checkbox:focus', 'checkbox:blur', 'radio:focus']);
  assert.equal(well(checkbox).style.borderColor, resting, 'the blur clears it');
  // the selected radio's focus shows as the ring round its filled well
  assert.ok(well(radio).style.outlineWidth > 0, 'the radio shows its ring');

  // by Tab, onward through the switch and the button
  await flush(() => press(app, wnd, XK_TAB));
  await flush(() => press(app, wnd, XK_TAB));
  assert.deepEqual(names().slice(3), [
    'radio:blur',
    'switch:focus',
    'switch:blur',
    'button:focus',
  ]);
  assert.ok(!well(radio).style.outlineWidth, 'and the radio ring goes');
  assert.equal(toggle.focused, false);
  assert.equal(button.focused, true);

  await root.unmount();
});

test('native: the bezel branch passes the handlers on and keeps its ring', async () => {
  const app = bezelledApp();
  const { on, names } = recorder();
  const { root, checkbox, radio } = await mountControls(app, on, 'native');
  const bezel = (node) => node.children[0];
  assert.equal(bezel(checkbox).kind, 'canvas', 'the native well is drawn');

  // script focus is not a pointer, so the ring shows
  await flush(() => checkbox.focus());
  assert.ok(bezel(checkbox).style.outlineWidth > 0, 'the checkbox ring');
  await flush(() => radio.focus());
  assert.ok(!bezel(checkbox).style.outlineWidth, 'gone with the focus');
  assert.ok(bezel(radio).style.outlineWidth > 0, 'the radio ring');
  await flush(() => checkbox.focus());

  assert.deepEqual(names(), [
    'checkbox:focus',
    'checkbox:blur',
    'radio:focus',
    'radio:blur',
    'checkbox:focus',
  ]);
  await root.unmount();
});
