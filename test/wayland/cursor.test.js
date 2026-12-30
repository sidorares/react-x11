// A picture as the pointer, against the in-process compositor: drawn into a
// surface of its own from shared memory, shown with `set_cursor` at its hot
// spot, and given up for a named shape again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';

import { WaylandConnection } from '../../src/wayland/connection.js';
import { WaylandSeat, showCursor } from '../../src/wayland/seat.js';
import { openSharedMemory } from '../../src/wayland/shm.js';
import {
  MockCompositor,
  until,
  waylandClientAvailable,
} from './mock-compositor.js';

const require = createRequire(import.meta.url);

// The pool's descriptor goes to the compositor, which takes x11-dri's socket.
function nativeSocketAvailable() {
  if (typeof Bun !== 'undefined') return false;
  try {
    return typeof require('x11-dri').UnixSocket === 'function';
  } catch {
    return false;
  }
}

// A memfd or /dev/shm, which are Linux's.
function sharedMemoryAvailable() {
  try {
    const mem = openSharedMemory(4);
    fs.closeSync(mem.fd);
    fs.closeSync(mem.wire);
    return true;
  } catch {
    return false;
  }
}

const SKIP = !waylandClientAvailable
  ? '@windowkit/wayland is not installed'
  : !nativeSocketAvailable()
    ? 'x11-dri UnixSocket not available on this runtime'
    : !sharedMemoryAvailable() && 'no shared memory on this platform';

let mock;
let conn;
let seat;

before(async () => {
  if (SKIP) return;
  mock = new MockCompositor({ width: 640, height: 480 });
  const client = mock.pair();
  assert.ok(client, 'a socketpair transport');
  conn = await WaylandConnection.open({
    socket: client,
    protocols: ['cursor-shape-v1', 'viewporter'],
  });
  seat = await WaylandSeat.bind(conn);
  await until(() => mock.pointer, { what: 'the seat to hand out a pointer' });
  seat.useCursorPictures({
    compositor: await conn.require('wl_compositor'),
    shm: await conn.bind('wl_shm'),
    viewporter: await conn.bind('wp_viewporter'),
  });
  // the pointer is over a surface, so a cursor is set at once
  seat.pointerSurface = 1;
});

after(() => {
  conn?.destroy();
  mock?.close();
});

const picture = {
  width: 64,
  height: 64,
  data: new Uint8Array(64 * 64 * 4).fill(255),
  hotX: 32,
  hotY: 16,
  fallback: 'crosshair',
};

test(
  'a picture is attached to a cursor surface at its hot spot',
  { skip: SKIP },
  async () => {
    const before = mock.sent('wl_pointer', 'set_cursor').length;
    assert.equal(showCursor(seat, { picture, scale: 2 }), true);
    await conn.roundtrip();
    const set = mock.sent('wl_pointer', 'set_cursor').slice(before);
    assert.equal(set.length, 1);
    const [, surface, hotX, hotY] = set[0].args;
    assert.ok(surface, 'a surface');
    // surface units are logical: a 64px picture at 2x shows 32 units wide
    assert.deepEqual([hotX, hotY], [16, 8]);
    assert.deepEqual(
      mock.sent('wp_viewport', 'set_destination').at(-1).args,
      [32, 32],
    );
    const made = mock.sent('wl_shm_pool', 'create_buffer').at(-1).args;
    assert.deepEqual(made.slice(2, 4), [64, 64]);
    // the same picture again allocates nothing
    showCursor(seat, 'default');
    showCursor(seat, { picture, scale: 2 });
    await conn.roundtrip();
    assert.equal(mock.sent('wl_shm_pool', 'create_buffer').length, 1);
  },
);

test('a name takes the picture away again', { skip: SKIP }, async () => {
  showCursor(seat, { picture, scale: 2 });
  const before = mock.sent('wp_cursor_shape_device_v1', 'set_shape').length;
  showCursor(seat, 'text');
  await conn.roundtrip();
  assert.equal(
    mock.sent('wp_cursor_shape_device_v1', 'set_shape').length,
    before + 1,
  );
});

test(
  'without cursor shapes a picture is refused, as there is no way back',
  { skip: SKIP },
  () => {
    const device = seat._cursorDevice;
    seat._cursorDevice = null;
    try {
      assert.equal(showCursor(seat, { picture, scale: 1 }), false);
      assert.equal(seat._cursor, 'crosshair');
    } finally {
      seat._cursorDevice = device;
    }
  },
);
