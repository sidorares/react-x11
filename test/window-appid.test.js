// `<window appId>`: the one name for the identity every desktop calls
// something else.
//
// It was `wmClass`, which is ICCCM's word, and the prop was therefore read by
// exactly one backend. Wayland's backend window had been reading
// `attributes.appId` all along and never saw it; the rename is what connects
// them. X11 keeps its instance/class pair, because that is genuinely what the
// protocol carries; everything else takes the class, which is the half that
// names the application rather than the window.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { createClient, StaticFontSource } from 'ntk';
import React from 'react';
import xserver from 'x11/lib/xserver/index.js';

import {
  _resetApplicationState,
  registerApplication,
} from '../src/application.js';
import { createRoot } from '../src/index.js';
import { windowAttributes, wmClassPair } from '../src/nodes/window/hints.js';
import { createMockApp } from '../src/testing/mock-app.js';
import { transportAvailable, withBus } from './helpers/with-bus.js';

const needsBroker = (await transportAvailable())
  ? {}
  : { skip: 'dbus-native is not installed (expected on Node < 22.12)' };

describe('<window appId>: one name, every desktop', () => {
  it('passes a plain id through as itself', () => {
    const attrs = windowAttributes({ appId: 'com.example.App' });
    assert.equal(attrs.appId, 'com.example.App');
  });

  it('gives a single-id backend the class out of X11 pair', () => {
    // The instance names this window, the class names the application. A
    // backend with one string wants the application's.
    assert.equal(
      windowAttributes({ appId: ['timer', 'Timer'] }).appId,
      'Timer',
    );
    assert.equal(
      windowAttributes({ appId: { instance: 'timer', class: 'Timer' } }).appId,
      'Timer',
    );
    // ...and an instance with no class is all there is to go on.
    assert.equal(
      windowAttributes({ appId: { instance: 'timer' } }).appId,
      'timer',
    );
  });

  it('accepts the old name and normalises it the same way', () => {
    const attrs = windowAttributes({ wmClass: ['timer', 'Timer'] });
    assert.equal(attrs.appId, 'Timer', 'the old name reached no backend');
    assert.deepEqual(
      attrs.wmClass,
      ['timer', 'Timer'],
      'and is still passed through, so an X11 backend reading it still works',
    );
  });

  it('prefers the new name when an app writes both', () => {
    const attrs = windowAttributes({
      appId: 'com.example.New',
      wmClass: 'Old',
    });
    assert.equal(attrs.appId, 'com.example.New');
  });

  it('adds nothing when an app names no identity', () => {
    assert.equal('appId' in windowAttributes({ title: 'hi' }), false);
  });
});

describe('WM_CLASS on X11: written before the first map', () => {
  afterEach(() => _resetApplicationState());

  // The bug: ntk's Window constructor writes `WM_CLASS` from `wmClass`, and
  // only the old prop name reached that key. A window born with `appId` had
  // none — `xprop` said "not found", GNOME named the app "Unknown" and gave
  // it a generic icon — until a later render changed the prop.
  it('hands ntk the pair for every spelling of the identity', () => {
    const pairOf = (identity) => windowAttributes({ appId: identity }).wmClass;
    assert.deepEqual(pairOf('com.example.Coffees'), [
      'com.example.Coffees',
      'com.example.Coffees',
    ]);
    assert.deepEqual(pairOf(['coffees', 'Coffees']), ['coffees', 'Coffees']);
    assert.deepEqual(pairOf({ instance: 'coffees', class: 'Coffees' }), [
      'coffees',
      'Coffees',
    ]);
    // a half left out is the other half, never the string "undefined"
    assert.deepEqual(pairOf({ class: 'Coffees' }), ['Coffees', 'Coffees']);
    assert.deepEqual(pairOf({ instance: 'coffees' }), ['coffees', 'coffees']);
    assert.deepEqual(pairOf(['coffees']), ['coffees', 'coffees']);
    assert.equal(wmClassPair(''), undefined);
    assert.equal(wmClassPair(null), undefined);
    assert.equal('wmClass' in windowAttributes({ appId: '' }), false);
  });

  it('a window born with appId carries the class at creation (mock app)', async () => {
    const app = createMockApp();
    const root = await createRoot({ app });
    root.render(
      React.createElement('window', {
        width: 200,
        height: 100,
        appId: 'com.example.Coffees',
      }),
    );
    const [wnd] = app.windows;
    // What the mock's createWindow was handed is what ntk's constructor
    // reads, and it writes WM_CLASS from it before `realize()` maps.
    assert.deepEqual(wnd.attributes.wmClass, [
      'com.example.Coffees',
      'com.example.Coffees',
    ]);
    const mapAt = wnd.calls.findIndex(([name]) => name === 'map');
    assert.ok(mapAt !== -1, 'the window mapped');

    // a change of mind later is a setClass with the whole pair
    wnd.calls.length = 0;
    root.render(
      React.createElement('window', {
        width: 200,
        height: 100,
        appId: { class: 'Tea' },
      }),
    );
    assert.deepEqual(
      wnd.calls.filter(([name]) => name === 'setClass'),
      [['setClass', 'Tea', 'Tea']],
    );

    // and an unchanged one is not re-sent
    wnd.calls.length = 0;
    root.render(
      React.createElement('window', {
        width: 200,
        height: 100,
        appId: { class: 'Tea' },
      }),
    );
    assert.deepEqual(
      wnd.calls.filter(([name]) => name === 'setClass'),
      [],
    );
    await root.unmount();
  });

  it('a window born with appId has WM_CLASS on a real server', async () => {
    const require = createRequire(import.meta.url);
    const fontDir = join(
      dirname(require.resolve('katex/package.json')),
      'dist',
      'fonts',
    );
    const server = xserver.createServer({ width: 640, height: 480 });
    const [serverEnd, clientEnd] = xserver.createStreamPair();
    server.addClientStream(serverEnd);
    const fontSource = new StaticFontSource();
    fontSource.add(readFileSync(join(fontDir, 'KaTeX_Main-Regular.ttf')), {
      family: 'Test Main',
    });
    fontSource.alias('sans-serif', 'Test Main');
    const app = await createClient({ stream: clientEnd, fontSource });
    const X = app.X;
    const roundTrip = () =>
      new Promise((resolve, reject) =>
        X.GetInputFocus((err) => (err ? reject(err) : resolve())),
      );
    try {
      const root = await createRoot({ app, desktop: false });
      const wnd = await new Promise((resolve) =>
        root.render(
          React.createElement('window', {
            width: 200,
            height: 100,
            appId: 'com.example.Coffees',
          }),
          resolve,
        ),
      );
      await roundTrip();
      const cls = await new Promise((resolve, reject) =>
        X.GetProperty(0, wnd.id, X.atoms.WM_CLASS, 0, 0, 1024, (err, p) =>
          err ? reject(err) : resolve(p),
        ),
      );
      assert.equal(
        cls.data.toString('latin1'),
        'com.example.Coffees\0com.example.Coffees\0',
      );
      await root.unmount();
      await roundTrip();
    } finally {
      await app.close();
    }
  });

  it(
    'a window that names none is the registered application',
    needsBroker,
    async () => {
      await withBus(async () => {
        const reg = await registerApplication({ appId: 'com.example.Coffees' });
        assert.equal(reg?.role, 'primary');
        try {
          const app = createMockApp();
          const root = await createRoot({ app, desktop: false });
          const el = (props) =>
            React.createElement('window', {
              width: 200,
              height: 100,
              ...props,
            });
          root.render(
            React.createElement(
              React.Fragment,
              null,
              el({ key: 'a' }),
              el({ key: 'b', appId: 'com.example.Other' }),
            ),
          );
          const [first, second] = app.windows;
          assert.deepEqual(first.attributes.wmClass, [
            'com.example.Coffees',
            'com.example.Coffees',
          ]);
          assert.deepEqual(
            second.attributes.wmClass,
            ['com.example.Other', 'com.example.Other'],
            'a window that names its own keeps it',
          );

          // dropping the prop goes back to the registered id
          second.calls.length = 0;
          root.render(
            React.createElement(
              React.Fragment,
              null,
              el({ key: 'a' }),
              el({ key: 'b' }),
            ),
          );
          assert.deepEqual(
            second.calls.filter(([name]) => name === 'setClass'),
            [['setClass', 'com.example.Coffees', 'com.example.Coffees']],
          );
          await root.unmount();
        } finally {
          await reg.release();
        }
      });
    },
  );

  it('without a registration, a window that names none gets no class', async () => {
    const app = createMockApp();
    const root = await createRoot({ app });
    root.render(React.createElement('window', { width: 200, height: 100 }));
    assert.equal('wmClass' in app.windows[0].attributes, false);
    await root.unmount();
  });
});
