// The legacy WM_NAME: a title outside Latin-1 is COMPOUND_TEXT, not the low
// bytes of its UTF-16 units. ntk writes WM_NAME as STRING whatever the title
// holds, so "Counter.tsx — error" read back as "Counter.tsx \024 error" and
// `xdotool search --name` could not find the window by the title on its title
// bar (src/x11text.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { createClient, StaticFontSource } from 'ntk';
import React from 'react';
import xserver from 'x11/lib/xserver/index.js';

import { createRoot } from '../src/index.js';
import { createMockApp } from '../src/testing/mock-app.js';
import { isLatin1, textProperty } from '../src/x11text.js';

const bytes = (...parts) =>
  Buffer.concat(
    parts.map((part) =>
      typeof part === 'string' ? Buffer.from(part, 'utf8') : Buffer.from(part),
    ),
  );
const INTO_UTF8 = [0x1b, 0x25, 0x47];
const OUT_OF_UTF8 = [0x1b, 0x25, 0x40];

describe('textProperty: a title as a legacy X text property', () => {
  it('keeps a Latin-1 title a STRING, byte for byte', () => {
    assert.deepEqual(textProperty('Counter.tsx - error'), {
      type: 'STRING',
      data: Buffer.from('Counter.tsx - error', 'latin1'),
    });
    // Latin-1's upper half is STRING too, one byte a character
    assert.deepEqual(textProperty('café'), {
      type: 'STRING',
      data: Buffer.from([0x63, 0x61, 0x66, 0xe9]),
    });
    assert.equal(textProperty('').type, 'STRING');
    assert.equal(textProperty('').data.length, 0);
  });

  it('writes what Latin-1 cannot hold in a UTF-8 segment of compound text', () => {
    const { type, data } = textProperty('Counter.tsx — error');
    assert.equal(type, 'COMPOUND_TEXT');
    assert.deepEqual(
      data,
      bytes('Counter.tsx ', INTO_UTF8, '—', OUT_OF_UTF8, ' error'),
    );
    // never the low byte the bug wrote
    assert.equal(data.includes(0x14), false);
  });

  it('switches per run, keeping Latin-1 in its own one-byte state', () => {
    const { data } = textProperty('é—€ñ日本');
    assert.deepEqual(
      data,
      bytes(
        [0xe9],
        INTO_UTF8,
        '—€',
        OUT_OF_UTF8,
        [0xf1],
        INTO_UTF8,
        '日本',
        OUT_OF_UTF8,
      ),
    );
  });

  it('keeps a character past the BMP whole, and replaces what is not text', () => {
    assert.deepEqual(
      textProperty('a😀').data,
      bytes('a', INTO_UTF8, '😀', OUT_OF_UTF8),
    );
    // a lone surrogate is U+FFFD; a control other than tab and newline is '?'
    assert.deepEqual(
      textProperty('\ud800x').data,
      bytes(INTO_UTF8, '�', OUT_OF_UTF8, 'x'),
    );
    assert.deepEqual(textProperty('a\tb\nc\x07\x85').data, bytes('a\tb\nc??'));
  });

  it('says which titles fit STRING', () => {
    assert.equal(isLatin1('ÿ'), true);
    assert.equal(isLatin1('Ā'), false);
  });
});

describe('<window title>: WM_NAME', () => {
  const wmNameWrites = (wnd) =>
    wnd.calls
      .filter(([name, prop]) => name === 'setProperty' && prop === 'WM_NAME')
      .map(([, , data, options]) => [options.type, data.toString('latin1')]);

  it('writes a title outside Latin-1 again, before the map (mock app)', async () => {
    const app = createMockApp();
    const root = await createRoot({ app, desktop: false });
    const el = (title) =>
      React.createElement('window', { width: 200, height: 100, title });
    root.render(el('Counter.tsx — error'));
    const [wnd] = app.windows;
    assert.equal(wnd.attributes.title, 'Counter.tsx — error');
    const writeAt = wnd.calls.findIndex(
      ([name, prop]) => name === 'setProperty' && prop === 'WM_NAME',
    );
    const mapAt = wnd.calls.findIndex(([name]) => name === 'map');
    assert.ok(writeAt !== -1 && writeAt < mapAt, 'written before the map');
    assert.deepEqual(wmNameWrites(wnd), [
      [
        'COMPOUND_TEXT',
        bytes('Counter.tsx ', INTO_UTF8, '—', OUT_OF_UTF8, ' error').toString(
          'latin1',
        ),
      ],
    ]);

    // after one, a Latin-1 title goes the same way, so the two land in order
    wnd.calls.length = 0;
    root.render(el('Counter.tsx - ok'));
    assert.deepEqual(wmNameWrites(wnd), [['STRING', 'Counter.tsx - ok']]);
    await root.unmount();
  });

  it('leaves a Latin-1 title to ntk alone', async () => {
    const app = createMockApp();
    const root = await createRoot({ app, desktop: false });
    const el = (title) =>
      React.createElement('window', { width: 200, height: 100, title });
    root.render(el('Café'));
    root.render(el('Café 2'));
    const [wnd] = app.windows;
    assert.deepEqual(wmNameWrites(wnd), []);
    assert.deepEqual(
      wnd.calls.filter(([name]) => name === 'setTitle'),
      [['setTitle', 'Café 2']],
    );
    await root.unmount();
  });

  it('reads back as compound text on a real server, and in order', async () => {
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
    const atomName = (atom) =>
      new Promise((resolve, reject) =>
        X.GetAtomName(atom, (err, name) => (err ? reject(err) : resolve(name))),
      );
    const wmName = async (id) => {
      const prop = await new Promise((resolve, reject) =>
        X.GetProperty(0, id, X.atoms.WM_NAME, 0, 0, 1024, (err, p) =>
          err ? reject(err) : resolve(p),
        ),
      );
      return { type: await atomName(prop.type), data: prop.data };
    };
    try {
      const root = await createRoot({ app, desktop: false });
      const el = (title) =>
        React.createElement('window', { width: 200, height: 100, title });
      const wnd = await new Promise((resolve) =>
        root.render(el('Counter.tsx — error'), resolve),
      );
      await roundTrip();
      assert.deepEqual(await wmName(wnd.id), {
        type: 'COMPOUND_TEXT',
        data: bytes('Counter.tsx ', INTO_UTF8, '—', OUT_OF_UTF8, ' error'),
      });

      // two titles in one turn: the second is what stays
      root.render(el('Counter.tsx — error 2'));
      root.render(el('plain'));
      await roundTrip();
      await roundTrip();
      assert.deepEqual(await wmName(wnd.id), {
        type: 'STRING',
        data: Buffer.from('plain'),
      });
      await root.unmount();
      await roundTrip();
    } finally {
      await app.close();
    }
  });
});
