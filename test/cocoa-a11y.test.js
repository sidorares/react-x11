// The VoiceOver bridge's JS half (src/cocoa/a11y.js over the shared mirror,
// src/backend/a11ymirror.js), against the Cocoa fake bridge — headless, on
// any OS. What reaches `axUpdate` is the whole of what VoiceOver can know,
// so the tests replay those calls into a mirror the way accessibility.mm
// applies them and assert on that: the tree VoiceOver walks, the order a
// focus change goes out in, and what a request from VoiceOver does to the
// tree. The native half — that the mirror answers NSAccessibility the way
// these fields say — is @windowkit/appkit's test/accessibility.js.
//
//   - **the translation** — the widget gallery's roles, labels and values;
//     static text carried as a value; frames in points; a popup pushed to
//     its own window; the role table against every role an app can write
//   - **the order** — the update carrying the new focus goes before the
//     focus notification
//   - **requests** — press, increment, setValue, focus, text selection and
//     replacement, each through the route a person's input takes
//   - **text** — a field's value, its selection in UTF-16, the focused
//     field's line geometry
//   - **tables and outlines** — row and column indices, levels
//   - **the gate** — the first push always; nothing for nobody; a read
//     after a quiet spell asks for one
process.env.NO_AT_BRIDGE = '1';

import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React, { useState } from 'react';

import { KNOWN_ROLES } from '../src/a11y.js';
import { CocoaAccessibility, axRoleOf } from '../src/cocoa/a11y.js';
import { Slider } from '../src/index.js';
import { hooks as a11yHooks } from '../src/a11y.js';
import { cleanupCocoa, mountCocoa, tick } from './helpers/cocoa-bridge.js';

// An update a handler sets commits on React's scheduler, a few turns after
// the event: one setImmediate is not enough to see it.
const settle = async () => {
  for (let i = 0; i < 8; i++) await tick();
};

// the example mounts itself on import otherwise — a real window, on a Mac
process.env.REACT_X11_NO_AUTORUN = '1';
const { WidgetsPanel } = await import('../examples/widgets.jsx');

const h = React.createElement;

afterEach(cleanupCocoa);

/** A mounted window with the bridge pointed at it — `install()` when the
 *  test is about the hooks, by hand otherwise. */
async function setup(
  children,
  { install = false, size, listening = true } = {},
) {
  const m = await mountCocoa(children, size ?? { width: 400, height: 300 });
  const state = { listening, active: false };
  m.native.axListening = () => state.listening;
  m.native.axActive = () => state.active;
  m.native.axAnnounce = () => state.listening;
  const a11y = new CocoaAccessibility(m.app);
  m.app._a11y = a11y;
  if (install) {
    a11y.install();
  } else {
    a11y.toplevels.push(m.node);
  }
  const push = () => {
    a11y._dirty.add(m.node);
    a11y.flush({ force: true });
  };
  return { ...m, a11y, state, push, done: () => a11y.bury() };
}

/** Every axUpdate to one window, applied in order the way the bridge
 *  applies them: what the mirror holds now. */
function mirrorOf(native, handle) {
  const nodes = new Map();
  let root = [];
  let focused = 0;
  for (const [h0, u] of native.of('axUpdate')) {
    if (handle && h0 !== handle) continue;
    for (const id of u.removed ?? []) nodes.delete(id);
    for (const n of u.nodes ?? []) nodes.set(n.id, n);
    if (u.root) root = u.root;
    if (typeof u.focused === 'number') focused = u.focused;
  }
  return { nodes, root, focused };
}

/** The tree VoiceOver walks: ignored elements gone, their children in
 *  their place. */
function visible({ nodes, root }) {
  const out = [];
  const walk = (ids, depth) => {
    for (const id of ids) {
      const n = nodes.get(id);
      if (!n) continue;
      if (n.ignored) {
        walk(n.children, depth);
      } else {
        out.push({ ...n, depth });
        walk(n.children, depth + 1);
      }
    }
  };
  walk(root, 0);
  return out;
}

function find(node, pred) {
  if (pred(node)) return node;
  for (const kid of node.children ?? []) {
    const hit = find(kid, pred);
    if (hit) return hit;
  }
  return null;
}

const byLabel = (list, label) => list.find((n) => n.label === label);

describe('cocoa a11y: the translation', () => {
  it('reads the widget gallery the way VoiceOver should hear it', async () => {
    const t = await setup(h(WidgetsPanel), {
      size: { width: 640, height: 720 },
    });
    try {
      t.push();
      const tree = visible(mirrorOf(t.native, t.wnd._h));
      const press = byLabel(tree, 'Press me');
      assert.equal(press?.role, 'AXButton');
      assert.ok(press.actions & 1, 'a button presses');
      const disabled = byLabel(tree, 'Disabled');
      assert.equal(disabled?.enabled, false);

      const agree = byLabel(tree, 'I agree to nothing in particular');
      assert.deepEqual([agree?.role, agree?.value], ['AXCheckBox', 1]);
      const vanilla = byLabel(tree, 'Vanilla');
      assert.deepEqual([vanilla?.role, vanilla?.value], ['AXRadioButton', 1]);
      assert.equal(byLabel(tree, 'Chocolate')?.value, 0);
      const notify = byLabel(tree, 'Notifications');
      assert.deepEqual(
        [notify?.role, notify?.subrole, notify?.value],
        ['AXCheckBox', 'AXSwitch', 0],
      );
      const volume = byLabel(tree, 'Volume');
      assert.deepEqual(
        [volume?.role, volume?.value, volume?.min, volume?.max],
        ['AXSlider', 40, 0, 100],
      );
      assert.ok(volume.actions & 2 && volume.actions & 4, 'it steps');
      assert.equal(byLabel(tree, 'Download')?.role, 'AXProgressIndicator');

      // §7.2: a label's text is its value, and its label is empty
      const title = tree.find((n) => n.value === 'Widget gallery');
      assert.deepEqual([title?.role, title?.label], ['AXStaticText', '']);

      // a combobox reads its choice as its value
      const select = tree.find((n) => n.role === 'AXPopUpButton');
      assert.ok(select, 'the Select is a pop-up button');
      assert.ok(select.value, 'with its choice as the value');

      // layout boxes say nothing: no unlabelled AXGroup survives
      assert.deepEqual(
        tree.filter((n) => n.role === 'AXGroup' && !n.subrole && !n.label),
        [],
      );
    } finally {
      t.done();
    }
  });

  it('shows a control with no children, as AppKit does', async () => {
    const t = await setup(h(WidgetsPanel), {
      size: { width: 640, height: 720 },
    });
    try {
      t.push();
      const tree = visible(mirrorOf(t.native, t.wnd._h));
      // a button's label and a slider's drawing are what the pointer found
      // under it: VoiceOver's cursor landed on "Press me, text"
      for (const label of ['Press me', 'Vanilla', 'Volume', 'Notifications']) {
        const n = byLabel(tree, label);
        assert.deepEqual(n?.children, [], `${label} is a leaf`);
      }
      assert.deepEqual(
        tree.filter((n) => n.role === 'AXPopUpButton')[0]?.children,
        [],
      );
      assert.equal(
        tree.filter((n) => n.value === 'Press me').length,
        0,
        'the label is the name, not a child',
      );
      // a field named by its placeholder carries it once, as the placeholder
      const field = tree.find((n) => n.role === 'AXTextField');
      assert.deepEqual([field?.label, field?.placeholder], ['', 'Type here…']);
    } finally {
      t.done();
    }
  });

  it('still finds a popup inside a control it shows as a leaf', async () => {
    const t = await setup(
      h(
        'box',
        { role: 'button', 'aria-label': 'Menu', onClick() {} },
        h('text', null, 'Menu'),
        // a level down, where a Select keeps its menu
        h(
          'box',
          { 'aria-label': 'Inside' },
          h(
            'popup',
            { x: 40, y: 40, width: 100, height: 60 },
            h('box', { role: 'menu', 'aria-label': 'Choices' }),
          ),
        ),
      ),
    );
    try {
      t.frame();
      t.push();
      assert.deepEqual(
        byLabel(visible(mirrorOf(t.native, t.wnd._h)), 'Menu')?.children,
        [],
      );
      const popup = [...t.app._windows.values()].find((w) => w !== t.wnd);
      assert.equal(
        visible(mirrorOf(t.native, popup?._h))[0]?.role,
        'AXMenu',
        'the menu is pushed to its own window',
      );
    } finally {
      t.done();
    }
  });

  it('takes the float noise off a value', async () => {
    const t = await setup(
      h('box', {
        role: 'progressbar',
        'aria-label': 'Load',
        'aria-valuenow': 0.1 + 0.2,
        'aria-valuemin': 0,
        'aria-valuemax': 1,
      }),
    );
    try {
      t.push();
      assert.equal(
        byLabel(visible(mirrorOf(t.native, t.wnd._h)), 'Load')?.value,
        0.3,
      );
    } finally {
      t.done();
    }
  });

  it('pushes frames in points, relative to the window content', async () => {
    const t = await setup(
      h('box', {
        role: 'button',
        'aria-label': 'Go',
        onClick: () => {},
        style: {
          position: 'absolute',
          left: 30,
          top: 20,
          width: 50,
          height: 10,
        },
      }),
    );
    try {
      t.push();
      const go = byLabel(visible(mirrorOf(t.native, t.wnd._h)), 'Go');
      // the window is at scale 2: abs is device pixels, the push is points
      assert.deepEqual([go.x, go.y, go.width, go.height], [30, 20, 50, 10]);
    } finally {
      t.done();
    }
  });

  it('pushes a popup to its own window, and leaves it out of its owner', async () => {
    const t = await setup(
      h(
        'box',
        null,
        h('box', { role: 'button', 'aria-label': 'Owner', onClick() {} }),
        h(
          'popup',
          { x: 40, y: 40, width: 100, height: 60 },
          h(
            'box',
            { role: 'menu', 'aria-label': 'Actions' },
            h('box', { role: 'menuitem', 'aria-label': 'Open', onClick() {} }),
          ),
        ),
      ),
    );
    try {
      t.frame();
      t.push();
      const popup = [...t.app._windows.values()].find((w) => w !== t.wnd);
      assert.ok(popup?._h, 'the popup has a window');
      const owner = visible(mirrorOf(t.native, t.wnd._h));
      assert.ok(byLabel(owner, 'Owner'));
      assert.equal(byLabel(owner, 'Open'), undefined, 'not in the owner');
      const own = visible(mirrorOf(t.native, popup._h));
      assert.equal(own[0]?.role, 'AXMenu', 'the popup holds the menu');
      assert.equal(byLabel(own, 'Open')?.role, 'AXMenuItem');
    } finally {
      t.done();
    }
  });

  it('gives every role an app can write the AXRole macOS means by it', async () => {
    const t = await setup(
      h(
        'box',
        null,
        ...KNOWN_ROLES.filter((r) => r !== 'none' && r !== 'presentation').map(
          (role) => h('box', { key: role, role, 'aria-label': role }),
        ),
      ),
    );
    try {
      // the roles that are layout or a plain group on every platform
      const groups = new Set(['group', 'window', 'generic']);
      const box = t.node.children[0];
      const bare = [];
      for (const kid of box.children) {
        const [role, subrole] = axRoleOf(kid);
        assert.match(role, /^AX[A-Z]/, `${kid.props.role} has an AXRole`);
        if (role === 'AXGroup' && !subrole && !groups.has(kid.props.role)) {
          bare.push(kid.props.role);
        }
      }
      // the ones left a bare group, by decision: ARIA roles with no macOS
      // counterpart, as Chromium maps them
      assert.deepEqual(bare.sort(), ['blockquote', 'listitem', 'term']);
    } finally {
      t.done();
    }
  });
});

describe('cocoa a11y: the order', () => {
  it('sends the update carrying the new focus before the focus notification', async () => {
    const t = await setup(
      h(
        'box',
        null,
        h('box', {
          role: 'button',
          'aria-label': 'A',
          focusable: true,
          onClick() {},
        }),
        h('box', {
          role: 'button',
          'aria-label': 'B',
          focusable: true,
          onClick() {},
        }),
      ),
      { install: true },
    );
    try {
      t.push();
      const b = find(t.node, (n) => n.props?.['aria-label'] === 'B');
      t.native.calls.length = 0;
      t.node.events.focus(b, 'keyboard');
      const names = t.native.calls
        .map((c) => c.name)
        .filter((n) => n === 'axUpdate' || n === 'axFocusChanged');
      assert.deepEqual(names, ['axUpdate', 'axFocusChanged']);
      const [, update] = t.native.of('axUpdate').at(-1);
      const id = t.a11y.idOf(b);
      assert.equal(update.focused, id, 'the update names the focus');
      assert.equal(update.nodes.find((n) => n.id === id)?.focused, true);
      assert.deepEqual(t.native.of('axFocusChanged').at(-1), [t.wnd._h, id]);
    } finally {
      t.done();
    }
  });

  it('announces through the bridge, and says false with nobody listening', async () => {
    const t = await setup(h('box'), { install: true });
    try {
      const { announce } = await import('../src/a11y.js');
      assert.equal(announce('Saved'), true);
      assert.deepEqual(t.native.of('axAnnounce').at(-1), [
        t.wnd._h,
        'Saved',
        false,
      ]);
      announce('Lost', { assertive: true });
      assert.deepEqual(t.native.of('axAnnounce').at(-1), [
        t.wnd._h,
        'Lost',
        true,
      ]);
      t.state.listening = false;
      assert.equal(announce('Nobody'), false);
    } finally {
      t.done();
    }
  });
});

describe('cocoa a11y: requests', () => {
  const emit = (t, id, action, extra = {}) =>
    t.native.emit({
      type: 'ax-action',
      windowNumber: t.wnd.windowNumber,
      id,
      action,
      ...extra,
    });

  it('presses a button through the same click a pointer makes', async () => {
    let presses = 0;
    const t = await setup(
      h('box', {
        role: 'button',
        'aria-label': 'Go',
        onClick: () => presses++,
        style: { width: 40, height: 20 },
      }),
    );
    try {
      t.push();
      const go = find(t.node, (n) => n.props?.['aria-label'] === 'Go');
      emit(t, t.a11y.idOf(go), 'press');
      await tick();
      assert.equal(presses, 1);
      emit(t, 999999, 'press');
      assert.equal(presses, 1, 'a stale id is ignored');
    } finally {
      t.done();
    }
  });

  it('steps a Slider, sets its value and focuses it', async () => {
    let seen = null;
    function Volume() {
      const [value, setValue] = useState(40);
      seen = value;
      return h(Slider, {
        'aria-label': 'Volume',
        value,
        min: 0,
        max: 100,
        step: 5,
        onChange: (ev) => setValue(ev.value),
        style: { width: 200 },
      });
    }
    const t = await setup(h(Volume));
    try {
      t.push();
      const node = find(t.node, (n) => n.props?.role === 'slider');
      const id = t.a11y.idOf(node);
      emit(t, id, 'increment');
      await settle();
      assert.equal(seen, 45, 'one step up');
      emit(t, id, 'decrement');
      await settle();
      emit(t, id, 'decrement');
      await settle();
      assert.equal(seen, 35, 'two down');
      emit(t, id, 'setValue', { value: 72 });
      await settle();
      assert.equal(seen, 70, 'set, and quantized to the step');
      emit(t, id, 'focus');
      assert.equal(t.node.events.focusManager.focused, node);
    } finally {
      t.done();
    }
  });

  it('selects and replaces text in a field, in UTF-16 offsets', async () => {
    let value = 'a😀bc';
    function Field() {
      const [v, setV] = useState(value);
      value = v;
      return h('textinput', {
        value: v,
        onChange: (ev) => setV(ev.value),
        style: { width: 200, height: 24 },
      });
    }
    const t = await setup(h(Field));
    try {
      const field = find(t.node, (n) => n.kind === 'textinput');
      t.node.events.focus(field, 'script');
      t.frame();
      t.push();
      const id = t.a11y.idOf(field);
      let snap = mirrorOf(t.native, t.wnd._h).nodes.get(id);
      assert.equal(snap.role, 'AXTextField');
      assert.equal(snap.value, 'a😀bc');
      assert.ok(snap.text.editable);

      // UTF-16 [3, 4) is "b": after the surrogate pair
      emit(t, id, 'setSelection', { start: 3, length: 1 });
      t.push();
      snap = mirrorOf(t.native, t.wnd._h).nodes.get(id);
      assert.deepEqual(
        [snap.text.selectionStart, snap.text.selectionEnd],
        [3, 4],
        'the selection comes back in UTF-16',
      );
      assert.deepEqual(field._selection(), [2, 3], 'and is code points inside');

      emit(t, id, 'replaceText', { start: 3, length: 1, value: 'B' });
      await settle();
      assert.equal(value, 'a😀Bc');
      emit(t, id, 'setValue', { value: 'new' });
      await settle();
      assert.equal(value, 'new');
    } finally {
      t.done();
    }
  });
});

describe('cocoa a11y: text', () => {
  it('carries the focused field’s lines, and only the focused one’s', async () => {
    const t = await setup(
      h(
        'box',
        null,
        h('textarea', { value: 'one\ntwo', style: { width: 200, height: 60 } }),
        h('textinput', { value: 'other', style: { width: 200, height: 24 } }),
      ),
    );
    try {
      const area = find(t.node, (n) => n.kind === 'textarea');
      const other = find(t.node, (n) => n.kind === 'textinput');
      t.node.events.focus(area, 'script');
      t.frame();
      t.push();
      const { nodes } = mirrorOf(t.native, t.wnd._h);
      const snap = nodes.get(t.a11y.idOf(area));
      assert.equal(snap.role, 'AXTextArea');
      assert.equal(snap.text.multiline, true);
      const lines = snap.text.lines;
      assert.ok(Array.isArray(lines) && lines.length >= 2, 'two lines');
      assert.deepEqual(
        lines.map((l) => [l.start, l.length]),
        [
          [0, 4],
          [4, 3],
        ],
      );
      assert.ok(lines[1].y > lines[0].y, 'the second below the first');
      assert.equal(lines[0].stops.length, 5, 'a stop per boundary');
      assert.equal(nodes.get(t.a11y.idOf(other)).text.lines, undefined);
    } finally {
      t.done();
    }
  });

  it('pushes a caret move, at once, for the focused field', async () => {
    const t = await setup(
      h('textinput', { value: 'hello', style: { width: 200, height: 24 } }),
      {
        install: true,
      },
    );
    try {
      const field = find(t.node, (n) => n.kind === 'textinput');
      t.node.events.focus(field, 'script');
      t.frame();
      const before = t.native.of('axUpdate').length;
      field._anchor = 1;
      field._caret = 1;
      field._repaint();
      // the hooks fire on the commit; a caret move with no React commit is
      // pushed by the next flush, urgent because it is the focused element
      t.a11y._commitFlush();
      assert.ok(t.native.of('axUpdate').length > before, 'pushed');
      const snap = mirrorOf(t.native, t.wnd._h).nodes.get(t.a11y.idOf(field));
      assert.deepEqual(
        [snap.text.selectionStart, snap.text.selectionEnd],
        [1, 1],
      );
    } finally {
      t.done();
    }
  });
});

describe('cocoa a11y: tables and outlines', () => {
  it('numbers rows and cells, and levels tree items', async () => {
    const cell = (label) => h('box', { role: 'cell', 'aria-label': label });
    const t = await setup(
      h(
        'box',
        null,
        h(
          'box',
          { role: 'table', 'aria-label': 'People' },
          h(
            'box',
            { role: 'row' },
            h('box', { role: 'columnheader', 'aria-label': 'Name' }),
            h('box', { role: 'columnheader', 'aria-label': 'Age' }),
          ),
          h('box', { role: 'row' }, cell('Ada'), cell('36')),
        ),
        h(
          'box',
          { role: 'tree', 'aria-label': 'Files' },
          h(
            'box',
            { role: 'treeitem', 'aria-label': 'src', 'aria-expanded': true },
            h(
              'box',
              { role: 'group' },
              h('box', { role: 'treeitem', 'aria-label': 'index.js' }),
            ),
          ),
        ),
      ),
    );
    try {
      t.push();
      const tree = visible(mirrorOf(t.native, t.wnd._h));
      assert.equal(byLabel(tree, 'People').role, 'AXTable');
      const rows = tree.filter(
        (n) => n.role === 'AXRow' && n.subrole !== 'AXOutlineRow',
      );
      assert.deepEqual(
        rows.map((r) => r.rowIndex),
        [0, 1],
      );
      assert.deepEqual(
        [byLabel(tree, 'Name').header, byLabel(tree, 'Age').columnIndex],
        [true, 1],
      );
      assert.equal(byLabel(tree, '36').columnIndex, 1);
      assert.equal(byLabel(tree, 'Files').role, 'AXOutline');
      const src = byLabel(tree, 'src');
      assert.deepEqual(
        [src.subrole, src.level, src.expanded],
        ['AXOutlineRow', 0, true],
      );
      assert.equal(byLabel(tree, 'index.js').level, 1);
    } finally {
      t.done();
    }
  });
});

describe('cocoa a11y: the gate', () => {
  it('pushes once regardless, then only for a reader, and at once when one comes back', async () => {
    const t = await setup(
      h('box', { role: 'button', 'aria-label': 'One', onClick() {} }),
      {
        listening: false,
      },
    );
    try {
      t.a11y._dirty.add(t.node);
      t.a11y.flush();
      assert.equal(
        t.native.of('axUpdate').length,
        1,
        'the first push, whatever',
      );

      t.node.children[0].abs = { x: 2, y: 0, width: 10, height: 10 };
      t.a11y._dirty.add(t.node);
      t.a11y.flush();
      assert.equal(t.native.of('axUpdate').length, 1, 'nobody: nothing walked');

      // a read after a quiet spell
      t.native.emit({ type: 'ax-wanted', windowNumber: t.wnd.windowNumber });
      assert.equal(t.native.of('axUpdate').length, 2, 'wanted: pushed at once');

      t.state.active = true;
      t.node.children[0].abs = { x: 3, y: 0, width: 10, height: 10 };
      t.a11y._dirty.add(t.node);
      t.a11y.flush();
      assert.equal(
        t.native.of('axUpdate').length,
        3,
        'a reader of this window is told',
      );
    } finally {
      t.done();
    }
  });

  it('removes what unmounted', async () => {
    const t = await setup(
      h(
        'box',
        null,
        h('box', { role: 'button', 'aria-label': 'Stay', onClick() {} }),
        h('box', { role: 'button', 'aria-label': 'Go', onClick() {} }),
      ),
    );
    try {
      t.push();
      const go = find(t.node, (n) => n.props?.['aria-label'] === 'Go');
      const id = t.a11y.idOf(go);
      await t.render(
        h(
          'box',
          null,
          h('box', { role: 'button', 'aria-label': 'Stay', onClick() {} }),
        ),
      );
      t.push();
      const [, last] = t.native.of('axUpdate').at(-1);
      assert.ok(last.removed.includes(id));
      assert.equal(
        byLabel(visible(mirrorOf(t.native, t.wnd._h)), 'Go'),
        undefined,
      );
    } finally {
      t.done();
    }
  });
});

describe('cocoa a11y: with nobody listening', () => {
  it('takes its per-node hooks off once every window is pushed, and a commit touches nothing', async () => {
    let set = null;
    function Ticker() {
      const [v, setV] = useState(0);
      set = setV;
      return h('text', { 'aria-label': 'Ticker' }, `tick ${v}`);
    }
    const t = await setup(h(Ticker), { install: true, listening: false });
    try {
      t.push();
      // the next commit's flush finds nobody to tell
      t.a11y._dirty.add(t.node);
      t.a11y.flush();
      assert.equal(t.a11y.dormant, true, 'dormant');
      assert.equal(a11yHooks.propsChanged, null, 'no hook on the render path');
      let touches = 0;
      const touch = t.a11y._touch.bind(t.a11y);
      t.a11y._touch = (...a) => {
        touches++;
        return touch(...a);
      };
      for (let i = 1; i <= 20; i++) {
        set(i);
        await settle();
      }
      assert.equal(touches, 0, 'twenty commits, no node touched');
    } finally {
      t.done();
    }
  });

  it('wakes on the first read, with every change made while asleep', async () => {
    let set = null;
    function Ticker() {
      const [v, setV] = useState(0);
      set = setV;
      return h('box', {
        role: 'slider',
        'aria-label': 'Level',
        'aria-valuenow': v,
        'aria-valuemin': 0,
        'aria-valuemax': 100,
      });
    }
    const t = await setup(h(Ticker), { install: true, listening: false });
    try {
      t.push();
      // the next commit's flush finds nobody to tell
      t.a11y._dirty.add(t.node);
      t.a11y.flush();
      assert.equal(t.a11y.dormant, true);
      set(42);
      await settle();
      const level = () =>
        byLabel(visible(mirrorOf(t.native, t.wnd._h)), 'Level')?.value;
      assert.equal(level(), 0, 'the mirror still has what it was told');
      // a client reads after a quiet spell: the bridge asks for a push
      t.native.emit({
        type: 'ax-wanted',
        windowNumber: t.wnd.windowNumber,
      });
      await settle();
      assert.equal(t.a11y.dormant, false, 'awake');
      assert.equal(level(), 42, 'and the push has what changed meanwhile');
      assert.equal(typeof a11yHooks.propsChanged, 'function');
    } finally {
      t.done();
    }
  });

  it('never sleeps while VoiceOver is on', async () => {
    const t = await setup(h('text', null, 'hi'), {
      install: true,
      listening: true,
    });
    try {
      t.push();
      t.a11y._dirty.add(t.node);
      t.a11y.flush();
      assert.equal(t.a11y.dormant, false);
    } finally {
      t.done();
    }
  });
});
