import { describe, test } from 'node:test';
import assert from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { detectEditor, stackFrames } from '../src/editor.js';

const app = '/home/dev/app/w.tsx';
const self = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'cli',
  'index.js',
);

test('an `async` frame keeps the prefix out of the file and the name', () => {
  const frames = stackFrames(
    [
      'Error: boom',
      `    at App (${pathToFileURL(app)}:7:12)`,
      `    at async Loader (${pathToFileURL(app)}:20:3)`,
      // a module's top level resumed from an await: no name, no parentheses
      `    at async ${pathToFileURL(self)}:111:16`,
    ].join('\n'),
  );
  assert.deepStrictEqual(
    frames.map((f) => [f.functionName, f.file, f.line, f.column, f.internal]),
    [
      ['App', app, 7, 12, false],
      ['Loader', app, 20, 3, false],
      [null, self, 111, 16, true],
    ],
  );
});

describe('detectEditor', () => {
  const none = () => false;
  const at =
    (...paths) =>
    (p) =>
      paths.includes(p);

  test('the editor whose terminal this runs in wins', () => {
    assert.strictEqual(
      detectEditor({
        env: { __CFBundleIdentifier: 'com.todesktop.230313mzl4w4u92' },
        platform: 'darwin',
        exists: none,
      }),
      'cursor',
    );
    assert.strictEqual(
      detectEditor({
        env: {
          TERM_PROGRAM: 'vscode',
          VSCODE_GIT_ASKPASS_NODE:
            '/opt/windsurf/resources/app/extensions/git/dist/askpass.sh',
          EDITOR: 'vim',
        },
        platform: 'linux',
        exists: none,
      }),
      'windsurf',
    );
    assert.strictEqual(
      detectEditor({
        env: { TERM_PROGRAM: 'vscode' },
        platform: 'linux',
        exists: none,
      }),
      'code',
    );
  });

  test('$VISUAL then $EDITOR, by program name, when it is one we open', () => {
    assert.strictEqual(
      detectEditor({
        env: { VISUAL: 'nano', EDITOR: '/usr/local/bin/code --wait' },
        platform: 'linux',
        exists: none,
      }),
      'code',
    );
    assert.strictEqual(
      detectEditor({
        env: { VISUAL: 'nvim', EDITOR: 'code' },
        platform: 'linux',
        exists: none,
      }),
      'nvim',
    );
  });

  test('an installed editor: the app bundle on macOS, the CLI on PATH', () => {
    // VS Code installed with no shell command — what made `cursor` the
    // wrong default: the bundle alone has to count
    assert.strictEqual(
      detectEditor({
        env: { PATH: '/usr/bin' },
        platform: 'darwin',
        home: '/Users/dev',
        exists: at('/Applications/Visual Studio Code.app'),
      }),
      'code',
    );
    assert.strictEqual(
      detectEditor({
        env: { PATH: '/usr/bin:/snap/bin' },
        platform: 'linux',
        exists: at('/snap/bin/code', '/usr/bin/cursor'),
      }),
      'cursor',
    );
  });

  test('nothing found is null, not a default nothing opens', () => {
    assert.strictEqual(
      detectEditor({
        env: { PATH: '/usr/bin', EDITOR: 'emacs' },
        platform: 'darwin',
        home: '/Users/dev',
        exists: none,
      }),
      null,
    );
  });
});
