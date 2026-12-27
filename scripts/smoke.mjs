// What the oldest Node the package supports is held to in CI, in place of the
// suite: the entry points import, and a window renders to the in-process X
// server. No display needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { cleanup, renderX11 } from 'react-x11/test';

const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);

// Entry points that refuse to be imported, whatever the Node:
// `refresh/register` needs 22.15, `cocoa-main` an app to start, and
// `frame/child` is what a <Frame> forks.
const skip = new Set(['./refresh/register', './cocoa-main', './frame/child']);
const entries = Object.keys(pkg.exports).filter((key) => !skip.has(key));
for (const key of entries) await import(pkg.name + key.slice(1));

const view = await renderX11(
  React.createElement(
    'window',
    { width: 200, height: 100 },
    React.createElement('text', null, 'smoke'),
  ),
);
assert.ok(view);
await cleanup();

console.log(`smoke: ${entries.length} entry points on ${process.version}`);
