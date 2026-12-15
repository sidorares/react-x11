// The legacy WM_NAME: a title outside Latin-1 is COMPOUND_TEXT, not the low
// bytes of its UTF-16 units. ntk wrote WM_NAME as STRING whatever the title
// held until 8.30.5 (sidorares/ntk#589), so "Counter.tsx — error" read back
// as "Counter.tsx \024 error" and `xdotool search --name` could not find the
// window by the title on its title bar. The floor in package.json is that
// release; this fails on a downgrade.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { createClient, StaticFontSource } from 'ntk';
import React from 'react';
import xserver from 'x11/lib/xserver/index.js';

import { createRoot } from '../src/index.js';

const bytes = (...parts) =>
  Buffer.concat(
    parts.map((part) =>
      typeof part === 'string' ? Buffer.from(part, 'utf8') : Buffer.from(part),
    ),
  );
const INTO_UTF8 = [0x1b, 0x25, 0x47];
const OUT_OF_UTF8 = [0x1b, 0x25, 0x40];

describe('<window title>: WM_NAME', () => {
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
      // from the creation attribute
      const wnd = await new Promise((resolve) =>
        root.render(el('Counter.tsx — error'), resolve),
      );
      await roundTrip();
      await roundTrip();
      assert.deepEqual(await wmName(wnd.id), {
        type: 'COMPOUND_TEXT',
        data: bytes('Counter.tsx ', INTO_UTF8, '—', OUT_OF_UTF8, ' error'),
      });

      // a Latin-1 title is STRING, byte for byte
      root.render(el('Café'));
      await roundTrip();
      assert.deepEqual(await wmName(wnd.id), {
        type: 'STRING',
        data: Buffer.from('Café', 'latin1'),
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
