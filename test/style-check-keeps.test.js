// The check development makes of a style as it is written remembers the
// values the layout took, so each is asked of yoga once. It must remember
// none that is an object: a `position` with options may hold anything an app
// put in them, and what is kept there is kept for the life of the process.
import { test } from 'node:test';
import assert from 'node:assert';
import v8 from 'node:v8';
import vm from 'node:vm';
import { loadLayout } from '../src/yoga.js';
import { validateStyle } from '../src/styles.js';
import { registerPosition } from '../src/layouts.js';

await loadLayout();

test('a style check keeps no object it was handed', async () => {
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc');
  registerPosition('keeps-nothing', {
    options: { of: { type: 'any' } },
    place: () => null,
  });
  let of = {};
  const held = new WeakRef(of);
  validateStyle({ position: { name: 'keeps-nothing', of } }, 'style');
  of = null;
  // a WeakRef holds its target until the turn it was made in is over
  await new Promise(setImmediate);
  gc();
  assert.equal(held.deref(), undefined);
});
