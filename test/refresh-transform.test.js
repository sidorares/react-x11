// The loader half of react-x11/refresh: the transform and its enforced
// constraints. These used to be folklore in the example's comments; now
// they are errors, and this file pins the error and the seam both.
import { test, describe } from 'node:test';
import assert from 'node:assert';
import * as nodeModule from 'node:module';
import {
  createTransformer,
  hotIgnoreFor,
  KNOWN_DEFAULTS,
  namespaceNameFor,
  registerRefresh,
} from '../src/refresh/loader.js';

// The Node floor check sits in front of option validation, so these
// registerRefresh assertions only hold where the floor is met.
const hooksSupported = typeof nodeModule.registerHooks === 'function';

const COMPONENT = `
import React from 'react';
export default function App() {
  const [n, setN] = React.useState(0);
  return <box style={{ width: n }} />;
}
`;

describe('the transform', () => {
  test('instruments components and injects the refresh prelude + footer', async () => {
    const t = await createTransformer();
    const { code } = t.transform(COMPONENT, '/tmp/app.jsx');
    assert.match(
      code,
      /import __ReactX11Refresh from "file:.*refresh.index\.js"/,
    );
    assert.match(code, /\$RefreshReg\$/, 'components should be registered');
    assert.match(code, /React\.createElement/, 'classic JSX runtime');
    assert.match(
      code,
      /moduleReady\(import\.meta\.hot, import\.meta\.url, \{ "App": App \}\)/,
      'the footer hands the exports to the runtime',
    );
  });

  test('matches only the configured extensions', async () => {
    const t = await createTransformer();
    assert.ok(t.matches('/a/app.jsx'));
    assert.ok(!t.matches('/a/store.js'));
    assert.ok(!t.matches('/a/types.d.cts'));
    const custom = await createTransformer({ extensions: ['.jsx', '.hot.js'] });
    assert.ok(custom.matches('/a/store.hot.js'));
  });

  test('TypeScript: .tsx and .ts are hot, types are stripped, and a type export is not a value', async () => {
    const t = await createTransformer();
    for (const file of ['/a/app.tsx', '/a/util.ts', '/a/util.mts']) {
      assert.ok(t.matches(file), file);
    }
    const { code } = t.transform(
      `import React from 'react';
import { Props, helper } from './types.ts';
import type { Other } from './other.ts';
export type Size = 'small' | 'large';
export interface Thing { x: number }
export type { Other };
export default function App({ size }: { size: Size }): React.ReactNode {
  const [n] = React.useState<number>(0);
  const p: Props = helper(n as number);
  return <box style={{ width: n }} />;
}
`,
      '/a/app.tsx',
    );
    assert.match(code, /React\.createElement\("box"/);
    assert.doesNotMatch(code, /: Size|<number>|as number|interface/);
    // used only as a type: elided, so ./types.ts is not asked for it
    assert.match(code, /import \{ helper \} from '\.\/types\.ts'/);
    assert.doesNotMatch(code, /other\.ts/);
    // the footer names values only — Size, Thing, Other would throw there
    assert.match(
      code,
      /moduleReady\(import\.meta\.hot, import\.meta\.url, \{ "App": App \}\)/,
    );

    // .ts parses without JSX, as tsc does: this is a cast, not an element
    const ts = t.transform(
      'const a = <number>1;\nexport const B = a;\n',
      '/a/b.ts',
    );
    assert.match(ts.code, /const a = 1;/);
    // and a .tsx line stays the line it was, for stacks and click-to-component
    const lines = code.split('\n');
    const at = lines.findIndex((l) => l.includes('createElement'));
    assert.strictEqual(
      at - t.preludeLineCount + 1,
      10,
      'the return is line 10',
    );
  });

  test('a user prelude is injected, one statement per line', async () => {
    const t = await createTransformer({
      prelude: [`globalThis.__WORKBENCH__ = true`],
    });
    const { code } = t.transform(COMPONENT, '/tmp/app.jsx');
    const preludeEnd = code.indexOf('import React');
    assert.ok(
      code.slice(0, preludeEnd).includes('globalThis.__WORKBENCH__ = true;'),
      'user prelude should sit above the module body',
    );
  });

  // Read the way a stack trace is: through Node's own SourceMap, from the
  // comment the module carries. The prelude goes in above babel's output, so
  // a map left where babel made it reads every line that many lines off — a
  // user prelude entry included.
  for (const prelude of [[], [`globalThis.__WORKBENCH__ = true`]]) {
    test(`its source map counts the prelude (${4 + prelude.length} lines)`, async () => {
      const t = await createTransformer({ prelude });
      const source = `import React from 'react';\n\nexport function fail() {\n  throw new Error('line 4');\n}\n\nexport default function App() {\n  return <box />;\n}\n`;
      const { code } = t.transform(source, '/tmp/app.jsx');
      const comments = code.match(
        /\/\/# sourceMappingURL=data:[^;]+;charset=utf-8;base64,(\S+)/g,
      );
      assert.strictEqual(
        comments?.length,
        1,
        'one map, and it is the last thing in the module',
      );
      const payload = comments[0].slice(comments[0].indexOf('base64,') + 7);
      const map = new nodeModule.SourceMap(
        JSON.parse(Buffer.from(payload, 'base64').toString('utf8')),
      );
      const where = (needle) => {
        const before = code.slice(0, code.indexOf(needle)).split('\n');
        const entry = map.findEntry(before.length - 1, before.at(-1).length);
        return entry.originalLine + 1;
      };
      assert.strictEqual(where('throw'), 4);
      assert.strictEqual(where('React.createElement'), 8);
    });
  }
});

describe('the boundary decision (footer exports)', () => {
  const footerArg = (code) =>
    code.match(/moduleReady\(import\.meta\.hot, import\.meta\.url, (.*)\);/)[1];

  test('no exports (an entry) is never a boundary', async () => {
    const t = await createTransformer();
    const { code } = t.transform(`const x = 1;`, '/tmp/entry.jsx');
    assert.strictEqual(footerArg(code), 'null');
  });

  test('named and default exports are handed over by name', async () => {
    const t = await createTransformer();
    const { code } = t.transform(
      `export const A = () => <box />;\nfunction B() { return null; }\nexport default B;`,
      '/tmp/two.jsx',
    );
    assert.strictEqual(footerArg(code), '{ "A": A, "B": B }');
  });

  test('re-exports, export * and an anonymous default are opaque', async () => {
    const t = await createTransformer();
    for (const source of [
      `export * from './other.jsx';`,
      `export { A } from './other.jsx';`,
      `export default () => <box />;`,
    ]) {
      const { code } = t.transform(source, '/tmp/opaque.jsx');
      assert.strictEqual(footerArg(code), 'null', source);
    }
  });
});

describe('enforced constraint: no named-import calls at module top level', () => {
  test('a top-level named-import call is a transform error naming the fix', async () => {
    const t = await createTransformer();
    assert.throws(
      () =>
        t.transform(
          `import { createContext } from 'react';\nexport const Ctx = createContext(null);`,
          '/tmp/ctx.jsx',
        ),
      (err) => {
        assert.match(
          err.message,
          /`createContext` is a named import called at module top level/,
        );
        assert.match(
          err.message,
          /React\.createContext/,
          'the fix is in the message',
        );
        assert.match(err.message, /ctx\.jsx/, 'the module is named');
        return true;
      },
    );
  });

  // The fix the message offers has to work for the module the import is
  // from: react-x11's default export is `{ createRoot }`, so the advice to
  // call `ReactX11.registerApplication` through it sent the developer from
  // this error to an undefined one.
  const adviceFor = async (source) => {
    const t = await createTransformer();
    try {
      t.transform(source, '/tmp/advice.tsx');
    } catch (err) {
      return err;
    }
    assert.fail('the transform should have refused the call');
  };

  test('react-x11: a name its default lacks is advised through a namespace import', async () => {
    const err = await adviceFor(
      `import { registerApplication } from 'react-x11';\nawait registerApplication({ appId: 'com.example.X' });`,
    );
    assert.match(
      err.message,
      /through a namespace import instead \(`import \* as ReactX11 from 'react-x11'`, then `ReactX11\.registerApplication\(\.\.\.\)`\)/,
    );
    assert.doesNotMatch(err.message, /default import/);
    assert.match(err.message, /inside a component, an effect or a function/);
    assert.deepStrictEqual(
      err.loc,
      { line: 2, column: 6 },
      'where the call is, for a host to draw its own excerpt',
    );
  });

  test('react-x11: createRoot, which its default has, keeps the default-import route', async () => {
    const err = await adviceFor(
      `import ReactX11, { createRoot } from 'react-x11';\nawait createRoot();`,
    );
    assert.match(
      err.message,
      /through the default import instead \(`ReactX11\.createRoot\(\.\.\.\)`, not `createRoot\(\.\.\.\)`\)/,
    );
  });

  test('a module whose default is unknown is advised through its namespace import, by the name the file gives it', async () => {
    const fresh = await adviceFor(
      `import { createStore } from './stores/app-store.js';\nexport const store = createStore();`,
    );
    assert.match(
      fresh.message,
      /`import \* as AppStore from '\.\/stores\/app-store\.js'`, then `AppStore\.createStore\(\.\.\.\)`/,
    );
    assert.doesNotMatch(fresh.message, /default import/);

    const named = await adviceFor(
      `import * as S from 'zustand';\nimport { create as make } from 'zustand';\nexport const later = () => S.create();\nexport const s = make();`,
    );
    assert.match(
      named.message,
      /`make` is a named import.*through the namespace import instead \(`S\.create\(\.\.\.\)`, not `make\(\.\.\.\)`\)/s,
    );
  });

  test('namespace names: a specifier becomes an identifier', () => {
    assert.strictEqual(namespaceNameFor('react-x11'), 'ReactX11');
    assert.strictEqual(namespaceNameFor('@react-x11/components'), 'Components');
    assert.strictEqual(namespaceNameFor('./store.js'), 'Store');
    assert.strictEqual(namespaceNameFor('../lib/'), 'Lib');
    assert.strictEqual(namespaceNameFor('./3d.mjs'), 'Module3d');
  });

  test("the loader's idea of react-x11's default is the default src/index.js exports", async () => {
    const { default: ReactX11 } = await import('../src/index.js');
    assert.deepStrictEqual(
      [...KNOWN_DEFAULTS.get('react-x11')].sort(),
      Object.keys(ReactX11).sort(),
    );
  });

  test('a call through a namespace import is fine', async () => {
    const t = await createTransformer();
    t.transform(
      `import * as ReactX11 from 'react-x11';\nawait ReactX11.registerApplication({ appId: 'com.example.X' });`,
      '/tmp/ns.jsx',
    );
  });

  test('the same call inside a component, or via the default import, is fine', async () => {
    const t = await createTransformer();
    t.transform(
      `import React from 'react';\nexport const Ctx = React.createContext(null);`,
      '/tmp/ok1.jsx',
    );
    t.transform(
      `import { useState } from 'react';\nexport function App() { const [n] = useState(0); return null; }`,
      '/tmp/ok2.jsx',
    );
  });
});

describe('enforced constraint: classic JSX runtime', () => {
  test("jsxRuntime: 'automatic' is rejected with the reason", async () => {
    await assert.rejects(
      createTransformer({ jsxRuntime: 'automatic' }),
      /jsxRuntime must be 'classic'.*react\/jsx-runtime/s,
    );
  });
});

describe('enforced constraint: one statement per prelude line', () => {
  test('two statements in one entry are rejected', async () => {
    await assert.rejects(
      createTransformer({ prelude: ['const a = 1; const b = 2'] }),
      /prelude\[0\] holds 2 statements/,
    );
  });

  test('a newline inside an entry is rejected', async () => {
    await assert.rejects(
      createTransformer({ prelude: ['const a = 1\nconst b = 2'] }),
      /prelude\[0\] contains a newline/,
    );
  });

  test('an unparsable entry is rejected', async () => {
    await assert.rejects(
      createTransformer({ prelude: ['const ='] }),
      /prelude\[0\] does not parse/,
    );
  });
});

describe('registerRefresh guards', () => {
  test('refuses to run under NODE_ENV=production', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await assert.rejects(registerRefresh(), /no production hot path/);
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });

  test('rejects a non-function ignore before touching the hooks', async () => {
    await assert.rejects(
      registerRefresh({ ignore: '/stores/' }),
      hooksSupported
        ? /ignore must be a function/
        : /needs module\.registerHooks/,
    );
  });
});

test('node_modules and react-x11 itself stay out of the hot graph, whichever separators a path has', () => {
  // On Windows a file path's separators are backslashes, and a
  // forward-slash test let every package into the hot graph, where the HMR
  // layer's rewrite could leave a package reading an import before it was
  // bound: htmlparser2's entities threw and the app never rendered.
  const hotIgnore = hotIgnoreFor(
    null,
    'C:\\app\\node_modules\\react-x11\\src\\',
  );
  for (const path of [
    'C:\\app\\node_modules\\entities\\dist\\generated\\decode-data-html.js',
    '/home/me/app/node_modules/entities/dist/esm/decode.js',
    'C:\\app\\node_modules\\react-x11\\src\\index.js',
  ]) {
    assert.strictEqual(hotIgnore(path), true, path);
  }
  for (const path of ['C:\\app\\src\\App.jsx', '/home/me/app/src/App.jsx']) {
    assert.strictEqual(hotIgnore(path), false, path);
  }
  const custom = hotIgnoreFor((path) => path.endsWith('.generated.jsx'), '/x/');
  assert.strictEqual(custom('/app/src/table.generated.jsx'), true);
  assert.strictEqual(custom('/app/src/Table.jsx'), false);
});
