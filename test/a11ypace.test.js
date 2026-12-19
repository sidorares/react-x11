// How often an accessibility bridge pushes (src/a11ypace.js): at once after a
// quiet spell, once per interval through a stream, and what
// REACT_X11_A11Y_INTERVAL says the interval is.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  A11yPacer,
  DEFAULT_A11Y_INTERVAL,
  URGENT_A11Y_INTERVAL,
  a11yInterval,
} from '../src/a11ypace.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('the interval is 500 ms, and the variable sets it in ms', () => {
  assert.equal(DEFAULT_A11Y_INTERVAL, 500);
  assert.equal(a11yInterval({}), 500);
  assert.equal(a11yInterval({ REACT_X11_A11Y_INTERVAL: '' }), 500);
  assert.equal(a11yInterval({ REACT_X11_A11Y_INTERVAL: '100' }), 100);
  assert.equal(
    a11yInterval({ REACT_X11_A11Y_INTERVAL: '0' }),
    0,
    'every change',
  );
  // nothing it could mean: the default, rather than no pacing at all
  assert.equal(a11yInterval({ REACT_X11_A11Y_INTERVAL: 'fast' }), 500);
  assert.equal(a11yInterval({ REACT_X11_A11Y_INTERVAL: '-5' }), 500);
});

test('a change after a quiet spell may go at once', () => {
  const pacer = new A11yPacer(1000);
  assert.equal(
    pacer.ready(() => assert.fail('nothing is owed')),
    true,
  );
});

test('a stream is held to one push per interval, and the last catches up', async () => {
  const pacer = new A11yPacer(60);
  let later = 0;
  pacer.pushed();
  // six changes inside the interval ask for one push between them
  for (let i = 0; i < 6; i++) {
    assert.equal(
      pacer.ready(() => later++),
      false,
    );
  }
  assert.equal(later, 0, 'held');
  await sleep(90);
  assert.equal(later, 1, 'and pushed once, when the interval was up');
});

test('an urgent push takes what the stream was owed', async () => {
  const pacer = new A11yPacer(40);
  let later = 0;
  pacer.pushed();
  assert.equal(
    pacer.ready(() => later++),
    false,
  );
  // the bridge pushes now, for a focus change, and says so
  pacer.cancel();
  pacer.pushed();
  await sleep(70);
  assert.equal(later, 0, 'the held push is not also made');
});

test('an interval of 0 is a push per change', () => {
  const pacer = new A11yPacer(0);
  for (let i = 0; i < 3; i++) {
    assert.equal(
      pacer.ready(() => assert.fail('never deferred')),
      true,
    );
    pacer.pushed();
  }
});

test('the focused element rewriting itself is floored at ten pushes a second', async () => {
  assert.equal(URGENT_A11Y_INTERVAL, 100);
  const pacer = new A11yPacer(1000);
  // after a quiet spell, at once: a keystroke is heard as it lands
  assert.equal(
    pacer.urgentReady(() => assert.fail('nothing is owed')),
    true,
  );
  pacer.pushed();
  // a stream of them inside the floor asks for one push between them, at
  // the floor and not at the slower interval
  let later = 0;
  for (let i = 0; i < 10; i++) {
    assert.equal(
      pacer.urgentReady(() => later++),
      false,
    );
  }
  await sleep(140);
  assert.equal(later, 1, 'one push, when the floor was up');
});

test('the floor brings forward a push the slower interval was holding', async () => {
  const pacer = new A11yPacer(1000);
  let slow = 0;
  let fast = 0;
  pacer.pushed();
  assert.equal(
    pacer.ready(() => slow++),
    false,
  );
  assert.equal(
    pacer.urgentReady(() => fast++),
    false,
  );
  await sleep(140);
  assert.deepEqual([slow, fast], [0, 1], 'the urgent timer replaced it');
  pacer.cancel();
});

test('an interval of 0 floors nothing', () => {
  const pacer = new A11yPacer(0);
  pacer.pushed();
  assert.equal(
    pacer.urgentReady(() => assert.fail('nothing is owed')),
    true,
  );
});
