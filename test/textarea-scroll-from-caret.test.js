// A focused `<textarea>` can be scrolled away from its caret. The view used to
// be brought back to the caret at every paint, and a scroll is a paint, so a
// wheel, the bar and `scrollBy` all did nothing in the field being edited. It
// goes to the caret when the caret or the text moves, or the box they are
// shown in changes, and otherwise stays where the reader left it.
import assert from 'node:assert';
import { afterEach, test } from 'node:test';
import React from 'react';

import { act, cleanup, fireEvent, renderX11 } from '../src/testing/index.js';

const h = React.createElement;
const LINES = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n');
const KEY = { up: 0xff52, down: 0xff54 };

afterEach(cleanup);

const painted = () => act(() => new Promise((go) => setTimeout(go, 40)));

/** Twenty lines, three or so in view, the caret at the start. */
async function mount({ focus = true, style, ...props } = {}) {
  const ref = React.createRef();
  const view = (more) =>
    h(
      'window',
      { width: 260, height: 160 },
      h('textarea', {
        ref,
        defaultValue: LINES,
        ...props,
        style: { width: 160, height: 54, ...style, ...more },
      }),
    );
  const result = await renderX11(view());
  const area = ref.current;
  if (focus) await act(() => area.focus());
  await act(() => area.setSelectionRange(0, 0));
  await painted();
  assert.strictEqual(area._scrollY, 0, 'the premise: at the top');
  return { area, result, view };
}

/** Whether the caret's line is inside the box. */
function caretShown(area) {
  const box = area.contentBox();
  const caret = area.textCaretRect(area._caret);
  return (
    caret.y >= box.y - 0.01 &&
    caret.y + caret.height <= box.y + box.height + 0.01
  );
}

for (const focus of [false, true]) {
  const which = focus ? 'a focused' : 'an unfocused';

  test(`a wheel over ${which} textarea scrolls it, and it stays`, async () => {
    const { area } = await mount({ focus });
    await act(() => fireEvent.wheel(area, { deltaY: 1 }));
    const to = area._scrollY;
    assert.ok(to > 0, 'the wheel scrolled');
    await painted();
    assert.strictEqual(area._scrollY, to);
  });

  test(`scrollBy on ${which} textarea stays once painted`, async () => {
    const { area } = await mount({ focus });
    await act(() => area.scrollBy({ y: 60 }));
    await painted();
    assert.strictEqual(area._scrollY, 60 * area.scale);
  });
}

test('typing after a scroll shows the caret again', async () => {
  const { area } = await mount();
  await act(() => area.scrollBy({ y: 100 }));
  await painted();
  assert.ok(!caretShown(area), 'the premise: scrolled away');
  await act(() => fireEvent.char('a'));
  await painted();
  assert.ok(area.value.startsWith('aline 1'), 'typed');
  assert.ok(caretShown(area));
});

test('an arrow key after a scroll shows the caret, moved or not', async () => {
  const { area } = await mount();
  for (const [keysym, at] of [
    [KEY.down, 7],
    [KEY.up, 0],
    // already on the first line: the caret stays, and is shown
    [KEY.up, 0],
  ]) {
    await act(() => area.scrollBy({ y: 100 }));
    await painted();
    assert.ok(!caretShown(area), 'the premise: scrolled away');
    await act(() => fireEvent.key(keysym));
    await painted();
    assert.strictEqual(area._caret, at);
    assert.ok(caretShown(area));
  }
});

test('a scroll in the same turn as a caret move is from the caret', async () => {
  const { area } = await mount();
  await act(() => {
    area.setSelectionRange(LINES.length, LINES.length);
    area.scrollBy({ y: -30 });
  });
  await painted();
  assert.strictEqual(area._scrollY, area._maxScrollY() - 30 * area.scale);
});

test('a box that changes size shows the caret', async () => {
  const { area, result, view } = await mount();
  await act(() => area.scrollBy({ y: 100 }));
  await painted();
  assert.ok(!caretShown(area), 'the premise: scrolled away');
  await act(() => result.rerender(view({ height: 70 })));
  await painted();
  assert.ok(caretShown(area));
});

test('focus shows the caret of a field scrolled away from it', async () => {
  const { area } = await mount({ focus: false });
  await act(() => area.scrollBy({ y: 100 }));
  await painted();
  await act(() => area.focus());
  await painted();
  assert.ok(caretShown(area));
});

test('a press on the bar of an unfocused field scrolls from where it is', async () => {
  const { area } = await mount({ focus: false });
  // its caret at the end, where the press must not take the view
  await act(() => area.setSelectionRange(LINES.length, LINES.length));
  await painted();
  assert.strictEqual(area._scrollY, 0);
  const bar = area._scrollbar();
  const box = area.contentBox();
  const { x, y, width, height } = area.abs;
  await act(() =>
    fireEvent.mouseDown(area, {
      dx: bar.x + 2 - (x + width / 2),
      dy: box.y + box.height - 4 - (y + height / 2),
    }),
  );
  await painted();
  assert.strictEqual(area._scrollY, box.height, 'a page down');
});

test('across, a field that does not wrap stays where it is scrolled', async () => {
  const { area } = await mount({
    defaultValue: `${'wide '.repeat(60)}\n${LINES}`,
    style: { textWrap: 'nowrap' },
  });
  await act(() => area.scrollBy({ x: 80 }));
  await painted();
  assert.strictEqual(area._scrollX, 80 * area.scale);
  await act(() => fireEvent.key(KEY.down));
  await painted();
  assert.strictEqual(area._scrollX, 0, 'back with the caret');
});
