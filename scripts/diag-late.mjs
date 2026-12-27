import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-'));
const files = {
  'probe.mjs': `Error.stackTraceLimit = 100;
Error.prepareStackTrace = (_, s) => s.map((f) => (f.isAsync() ? 'async ' : '') + (f.getFunctionName() ?? '?') + ' ' + f.getFileName()).join('\\n    ');
const o = {}; Error.captureStackTrace(o); process.stdout.write('    ' + o.stack + '\\n');`,
  'static.mjs': `import './probe.mjs';`,
  'empty.mjs': ``,
  'timer.mjs': `setTimeout(() => import('./probe.mjs'), 10);`,
  'awaits.mjs': `await import('./probe.mjs');`,
  'cjs.cjs': `require('./probe.mjs');`,
};
for (const [n, s] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), s);
const at = (n) => path.join(dir, n);
const cases = {
  'preload': ['--import', at('probe.mjs'), at('empty.mjs')],
  'static entry': [at('static.mjs')],
  'static entry under --import': ['--import', at('empty.mjs'), at('static.mjs')],
  'cjs entry under --import': ['--import', at('empty.mjs'), at('cjs.cjs')],
  'timer under --import': ['--import', at('empty.mjs'), at('timer.mjs')],
  'awaited under --import': ['--import', at('empty.mjs'), at('awaits.mjs')],
  'awaited': [at('awaits.mjs')],
};
console.log(process.version);
for (const [name, args] of Object.entries(cases)) {
  console.log('== ' + name);
  console.log(execFileSync(process.execPath, args, { encoding: 'utf8' }));
}
