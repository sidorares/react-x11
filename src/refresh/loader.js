// react-x11/refresh — the loader half of state-preserving hot reload.
// `registerRefresh(options)` is the seam for a tool that needs options;
// `react-x11/refresh/register` calls it with the defaults so an app adopts
// the whole thing as `node --import react-x11/refresh/register app.jsx`.
//
// Two module hook layers, both sync (module.registerHooks, Node >= 22.15):
//
//   1. a JSX + Fast Refresh loader — babel with the classic JSX transform
//      (and the TypeScript one, for .ts/.tsx/.mts) plus react-refresh/babel, which instruments every component so edits
//      update it *in place*, keeping its hook state. retainLines keeps the
//      source's line structure, which the layer above depends on. The
//      injected prelude provides the $RefreshReg$/$RefreshSig$ bindings the
//      instrumentation emits (components register under their canonical
//      module URL, the ?hmr=N cache-buster stripped, so a reloaded module
//      lands in the same component family), and the injected footer hands
//      the module's exports to the runtime, which decides whether the
//      module is a refresh boundary (see ./index.js);
//   2. hot-module-replacement's ESM hooks, registered second so they run
//      outermost and see plain JS: an acorn transform rewrites static
//      imports into live `let` bindings and wires up import.meta.hot.
//
// node_modules and react-x11's own src/ are kept out of the hot graph:
// React, the renderer and react-refresh/runtime stay singletons, so the
// X11 connection and the mounted window survive reloads — the hot boundary
// is the application's own modules.
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { fileURLToPath } from 'node:url';
import { markHotReloadSession } from '../registry.js';
import { HOT_EXTENSIONS, TS_DIALECTS } from './extensions.js';

const RUNTIME_URL = new URL('./index.js', import.meta.url).href;
const SRC_DIR = fileURLToPath(new URL('../', import.meta.url));

/**
 * The hot-reload toolchain: each specifier this loader imports, and the
 * package it comes from. Optional peer dependencies, so `react-x11 dev`
 * checks the same list before it starts (src/cli/dev.js).
 */
export const TOOLCHAIN = [
  { specifier: '@babel/core', name: '@babel/core' },
  {
    specifier: '@babel/plugin-transform-react-jsx',
    name: '@babel/plugin-transform-react-jsx',
  },
  {
    specifier: '@babel/plugin-transform-typescript',
    name: '@babel/plugin-transform-typescript',
  },
  { specifier: 'react-refresh/babel', name: 'react-refresh' },
  {
    specifier: 'hot-module-replacement/register',
    name: 'hot-module-replacement',
  },
];

async function loadToolchain() {
  const missing = [];
  const load = async (specifier, name) => {
    try {
      return await import(specifier);
    } catch {
      missing.push(name);
      return null;
    }
  };
  const babel = await load('@babel/core', '@babel/core');
  const jsxTransform = await load(
    '@babel/plugin-transform-react-jsx',
    '@babel/plugin-transform-react-jsx',
  );
  const tsTransform = await load(
    '@babel/plugin-transform-typescript',
    '@babel/plugin-transform-typescript',
  );
  const refreshTransform = await load('react-refresh/babel', 'react-refresh');
  // Resolved rather than imported: importing it registers its hooks, which
  // has to wait until ours are in. Checked here all the same, so a missing
  // one is this message and not a bare ERR_MODULE_NOT_FOUND after the
  // babel hooks already went in.
  try {
    import.meta.resolve('hot-module-replacement/register');
  } catch {
    missing.push('hot-module-replacement');
  }
  if (missing.length > 0) {
    throw new Error(
      `react-x11/refresh: the hot-reload toolchain is not installed ` +
        `(missing: ${missing.join(', ')}). It is a set of optional peer ` +
        `dependencies — an app that never hot-reloads does not carry them. ` +
        `Install them where the dev loop runs:\n\n` +
        `  npm install --save-dev ${TOOLCHAIN.map((t) => t.name).join(' ')}\n`,
    );
  }
  return {
    babel,
    jsxTransform: jsxTransform.default,
    tsTransform: tsTransform.default,
    refreshTransform: refreshTransform.default,
  };
}

function validateOptions(babel, options) {
  const {
    extensions = HOT_EXTENSIONS,
    jsxRuntime = 'classic',
    prelude = [],
    ignore,
  } = options;

  if (jsxRuntime !== 'classic') {
    throw new Error(
      `react-x11/refresh: jsxRuntime must be 'classic', got ` +
        `${JSON.stringify(jsxRuntime)}. The automatic runtime appends its ` +
        `react/jsx-runtime import to the last existing import's line, and ` +
        `hot-module-replacement's line-oriented import rewrite then breaks ` +
        `the statement — and the injected import would itself become a ` +
        `named-import binding that is undefined at module scope. The ` +
        `classic runtime compiles to React.createElement, which reaches ` +
        `React through the default import and has neither problem.`,
    );
  }

  if (
    !Array.isArray(extensions) ||
    extensions.length === 0 ||
    extensions.some((ext) => typeof ext !== 'string' || !ext.startsWith('.'))
  ) {
    throw new Error(
      `react-x11/refresh: extensions must be a non-empty array of ` +
        `'.ext' strings, got ${JSON.stringify(extensions)}.`,
    );
  }

  if (ignore !== undefined && typeof ignore !== 'function') {
    throw new Error(
      `react-x11/refresh: ignore must be a function (path) => boolean, ` +
        `got ${typeof ignore}.`,
    );
  }

  if (!Array.isArray(prelude)) {
    throw new Error(
      `react-x11/refresh: prelude must be an array of statements, got ` +
        `${typeof prelude}.`,
    );
  }
  prelude.forEach((statement, i) => {
    const reject = (what) => {
      throw new Error(
        `react-x11/refresh: prelude[${i}] ${what}. Injected prelude lines ` +
          `are joined one statement per line: hot-module-replacement's ` +
          `import rewrite replaces a whole import statement's span, so a ` +
          `second statement sharing its line is silently swallowed or ` +
          `becomes a syntax error. Split it into one array entry per ` +
          `statement.\n  prelude[${i}]: ${JSON.stringify(statement)}`,
      );
    };
    if (typeof statement !== 'string' || statement.trim() === '') {
      throw new Error(
        `react-x11/refresh: prelude[${i}] must be a non-empty statement ` +
          `string, got ${JSON.stringify(statement)}.`,
      );
    }
    if (statement.includes('\n')) reject('contains a newline');
    let ast;
    try {
      ast = babel.parseSync(statement, {
        babelrc: false,
        configFile: false,
        sourceType: 'module',
      });
    } catch (err) {
      throw new Error(
        `react-x11/refresh: prelude[${i}] does not parse as a statement: ` +
          `${err.message}\n  prelude[${i}]: ${JSON.stringify(statement)}`,
      );
    }
    if (ast.program.body.length !== 1) {
      reject(`holds ${ast.program.body.length} statements`);
    }
  });

  return { extensions, prelude, ignore };
}

/**
 * What a module's default export carries, where the loader knows: the names
 * a top-level call may go through the default import for. React's default is
 * the whole API; react-x11's is `{ createRoot }` alone (src/index.js), so
 * `ReactX11.registerApplication` is undefined and advice to write it would
 * send the developer from one error to the next. Any other module's default
 * is unknown here, and the advice is the namespace import, which works for
 * every module.
 */
export const KNOWN_DEFAULTS = new Map([
  ['react', null], // null: every named export
  ['react-x11', new Set(['createRoot'])],
]);

function defaultCarries(source, imported) {
  if (!KNOWN_DEFAULTS.has(source)) return false;
  const names = KNOWN_DEFAULTS.get(source);
  return names === null || names.has(imported);
}

/** `react-x11` → `ReactX11`, `./store.js` → `Store`: a name for a
 * namespace import of `source` the message can write out. */
export function namespaceNameFor(source) {
  const last = source.replace(/\/+$/, '').split('/').pop() || 'Module';
  const base = last.replace(/\.[cm]?[jt]sx?$/, '');
  const name = base
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
  return /^[A-Za-z]/.test(name) ? name : `Module${name}`;
}

/**
 * The error for a named import called at module top level, with a fix that
 * works for the module it comes from: through the default import where its
 * default is known to carry the name, else through a namespace import
 * (which hot-module-replacement binds synchronously, as it does a default),
 * using the local name of one the file already has.
 */
function topLevelCallMessage(program, specifier, local) {
  const source = specifier.parent.source.value;
  const { imported } = specifier.node;
  const name = imported.type === 'Identifier' ? imported.name : imported.value;
  const existing = (type) => {
    for (const node of program.node.body) {
      if (node.type !== 'ImportDeclaration' || node.source.value !== source) {
        continue;
      }
      const spec = node.specifiers.find((s) => s.type === type);
      if (spec) return spec.local.name;
    }
    return null;
  };
  let route;
  if (defaultCarries(source, name)) {
    const ns =
      existing('ImportDefaultSpecifier') ??
      existing('ImportNamespaceSpecifier') ??
      namespaceNameFor(source);
    route =
      `Call it through the default import instead ` +
      `(\`${ns}.${name}(...)\`, not \`${local}(...)\`)`;
  } else {
    const ns = existing('ImportNamespaceSpecifier');
    route = ns
      ? `Call it through the namespace import instead ` +
        `(\`${ns}.${name}(...)\`, not \`${local}(...)\`)`
      : `Call it through a namespace import instead (\`import * as ` +
        `${namespaceNameFor(source)} from '${source}'\`, then ` +
        `\`${namespaceNameFor(source)}.${name}(...)\`)`;
  }
  return (
    `react-x11/refresh: \`${local}\` is a named import called at ` +
    `module top level inside a hot module. Named imports here ` +
    `become live bindings that hot-module-replacement ` +
    `initializes in a microtask, so \`${local}\` is still ` +
    `undefined when this line runs. ${route}, or move the call ` +
    `inside a component, an effect or a function — and keep identity ` +
    `that must survive a reload (contexts, stores) in a module outside ` +
    `the hot graph.`
  );
}

// The two per-module analyses, one babel pass:
//
//  - the enforced constraint: a *named* import called at module top level.
//    hot-module-replacement rewrites named imports into `let` bindings it
//    initializes in a microtask, so at module scope the value is still
//    undefined — the call throws a bare "x is not a function" at runtime,
//    four frames from anything the developer wrote. Caught here instead,
//    at transform time, with the module and line;
//  - export collection for the boundary decision. Any export the footer
//    cannot name as a local value — a re-export, `export *`, an anonymous
//    default — makes the module opaque: never a boundary, so an edit to it
//    propagates to the nearest boundary above, which is correct just wider.
function makeGuardPlugin(onModuleInfo) {
  return ({ types: t }) => ({
    name: 'react-x11-refresh-guards',
    visitor: {
      Program: {
        exit(path) {
          for (const binding of Object.values(path.scope.bindings)) {
            if (binding.kind !== 'module') continue;
            if (!t.isImportSpecifier(binding.path.node)) continue;
            for (const ref of binding.referencePaths) {
              if (ref.getFunctionParent()) continue;
              // A class field initializer runs at instantiation, not at
              // module evaluation — a static block does run now, though.
              const classBody = ref.findParent(
                (p) => p.isClassBody() || p.isStaticBlock(),
              );
              if (classBody && classBody.isClassBody()) continue;
              const parent = ref.parentPath;
              const called =
                ((t.isCallExpression(parent.node) ||
                  t.isNewExpression(parent.node)) &&
                  parent.node.callee === ref.node) ||
                (t.isTaggedTemplateExpression(parent.node) &&
                  parent.node.tag === ref.node);
              if (!called) continue;
              const err = ref.buildCodeFrameError(
                topLevelCallMessage(path, binding.path, ref.node.name),
              );
              // Where, as a parse error says it: babel's frame is in the
              // message, coloured for a terminal, and `react-x11 dev`'s
              // window draws its own excerpt from this instead.
              const { start } = ref.node.loc ?? {};
              if (start) err.loc = { line: start.line, column: start.column };
              throw err;
            }
          }

          let opaque = false;
          const names = [];
          for (const node of path.node.body) {
            if (node.type === 'ExportAllDeclaration') {
              opaque = true;
            } else if (node.type === 'ExportDefaultDeclaration') {
              const d = node.declaration;
              if (
                (d.type === 'FunctionDeclaration' ||
                  d.type === 'ClassDeclaration') &&
                d.id
              ) {
                names.push(d.id.name);
              } else if (d.type === 'Identifier') {
                names.push(d.name);
              } else {
                opaque = true;
              }
            } else if (node.type === 'ExportNamedDeclaration') {
              if (node.source) {
                opaque = true;
                continue;
              }
              const d = node.declaration;
              if (d && d.type === 'VariableDeclaration') {
                for (const declarator of d.declarations) {
                  if (declarator.id.type === 'Identifier') {
                    names.push(declarator.id.name);
                  } else {
                    opaque = true;
                  }
                }
              } else if (d && d.id) {
                names.push(d.id.name);
              } else if (d) {
                opaque = true;
              }
              for (const spec of node.specifiers) {
                if (spec.type === 'ExportSpecifier') {
                  names.push(spec.local.name);
                } else {
                  opaque = true;
                }
              }
            }
          }
          onModuleInfo({ opaque, names });
        },
      },
    },
  });
}

/**
 * The transform alone, for a tool that hosts its own hooks (and for the
 * tests). `matches(pathname)` says whether a file is a hot module;
 * `transform(source, filename)` returns `{ code }` with the refresh
 * prelude, the instrumented body, and the boundary footer.
 */
export async function createTransformer(options = {}) {
  const toolchain = await loadToolchain();
  return buildTransformer(toolchain, validateOptions(toolchain.babel, options));
}

function buildTransformer(
  { babel, jsxTransform, tsTransform, refreshTransform },
  options,
) {
  const { extensions, prelude } = options;

  // One statement per line, `;`-joined — see the prelude constraint in
  // validateOptions. Everything reaches the runtime through its default
  // export because only default bindings initialize synchronously in a
  // hot module (the runtime says the same from its side).
  const preludeLines = [
    `import __ReactX11Refresh from ${JSON.stringify(RUNTIME_URL)}`,
    `const __refreshUrl = import.meta.url.replace(/\\?hmr=\\d+$/, '')`,
    `const $RefreshReg$ = (type, id) => __ReactX11Refresh.register(type, __refreshUrl + ' ' + id)`,
    `const $RefreshSig$ = __ReactX11Refresh.createSignatureFunctionForTransform`,
    ...prelude,
  ];
  // One statement a line, above the module's own first line: the source map
  // below starts that many lines down to match.
  const preludeSource = preludeLines.join(';\n') + ';';

  let lastModuleInfo = null;
  const guardPlugin = makeGuardPlugin((info) => {
    lastModuleInfo = info;
  });

  return {
    preludeLineCount: preludeLines.length,
    matches(pathname) {
      return extensions.some((ext) => pathname.endsWith(ext));
    },
    transform(source, filename) {
      lastModuleInfo = null;
      const { code, map } = babel.transformSync(source, {
        filename,
        babelrc: false,
        configFile: false,
        plugins: [
          // first: JSX and TypeScript become JavaScript
          ...languageFor(filename, { jsxTransform, tsTransform }),
          [refreshTransform, { skipEnvCheck: true }],
          guardPlugin,
        ],
        retainLines: true,
        sourceMaps: true,
      });
      const { opaque, names } = lastModuleInfo;
      const exportsArg =
        opaque || names.length === 0
          ? 'null'
          : `{ ${names.map((n) => `${JSON.stringify(n)}: ${n}`).join(', ')} }`;
      const footer = `\n;import.meta.hot && __ReactX11Refresh.moduleReady(import.meta.hot, import.meta.url, ${exportsArg});`;
      return {
        code:
          `${preludeSource}\n${code}${footer}\n` +
          inlineSourceMap(map, preludeLines.length),
      };
    },
  };
}

/**
 * The passes that turn a file's dialect into JavaScript, by its extension the
 * way tsc decides it: JSX for everything but `.ts`/`.mts`, which parse
 * without it (the JSX syntax plugin would read `<T>value` as an element),
 * and TypeScript stripped first, so that what the passes after it see is
 * JavaScript — a type-only export left in would be named in the boundary
 * footer and throw a ReferenceError there.
 */
function languageFor(filename, { jsxTransform, tsTransform }) {
  const dialect = TS_DIALECTS.get(filename.slice(filename.lastIndexOf('.')));
  // classic runtime only — see validateOptions for why
  const jsx = [jsxTransform, { runtime: 'classic' }];
  if (!dialect) return [jsx];
  // Imports are elided by use, as tsc and esbuild elide them: a named import
  // used only as a type goes, so `import { Props } from './types.ts'` does
  // not ask the module for an export it never had at run time. A bare
  // `import './x.ts'` is kept, side effects and all.
  const ts = [tsTransform, dialect];
  return dialect.isTSX ? [ts, jsx] : [ts];
}

const transformListeners = new Set();

/**
 * Called for every hot module this loader compiles, with `{ filename, error }`
 * — `error` null when it compiled. The seam a host needs for a save that does
 * not compile: hot-module-replacement catches the error of a reload and only
 * prints it, and the app keeps running the module's last version, so nothing
 * else tells the host. `react-x11 dev` shows it in a window. Returns an
 * unsubscribe.
 */
export function onTransform(listener) {
  transformListeners.add(listener);
  return () => transformListeners.delete(listener);
}

function reportTransform(event) {
  for (const listener of [...transformListeners]) {
    try {
      listener(event);
    } catch (err) {
      console.error('react-x11/refresh: an onTransform listener threw', err);
    }
  }
}

let registered = false;

/**
 * Babel's map for a module, as the comment that carries it, moved `lines`
 * down: babel describes its own output, and the prelude goes in above that.
 * An empty line in a map's mappings is a `;`, so the shift is that many of
 * them. hot-module-replacement, the layer above, composes this map into its
 * own — which is what a stack trace through a hot module is read through.
 */
export function inlineSourceMap(map, lines) {
  const shifted = { ...map, mappings: ';'.repeat(lines) + map.mappings };
  const payload = Buffer.from(JSON.stringify(shifted)).toString('base64');
  return `//# sourceMappingURL=data:application/json;charset=utf-8;base64,${payload}\n`;
}

/**
 * Which files stay out of the hot graph: every package in node_modules,
 * react-x11's own src/, and whatever the app's `ignore` names.
 *
 * Compared with forward slashes, whichever the path arrives with: on
 * Windows a file path's separators are backslashes, and a forward-slash
 * test let every package in node_modules into the hot graph — where the
 * HMR layer's rewrite of a package's modules could leave one reading an
 * import before it was bound (entities, under htmlparser2).
 */
export function hotIgnoreFor(ignore, srcDir = SRC_DIR) {
  const src = srcDir.replaceAll('\\', '/');
  return (path) => {
    const slashed = path.replaceAll('\\', '/');
    return (
      slashed.includes('/node_modules/') ||
      slashed.startsWith(src) ||
      (ignore ? ignore(path) === true : false)
    );
  };
}

/**
 * Register the hot-reload loader. `react-x11/refresh/register` calls this
 * with no options; a tool that needs the seams writes its own two-line
 * `--import` module and passes them here.
 */
export async function registerRefresh(options = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `react-x11/refresh: NODE_ENV is 'production'. Hot reload is a ` +
        `development tool — react-refresh ships a no-op production build, ` +
        `so nothing would reload. Unset NODE_ENV (or set it to ` +
        `'development') for the dev loop, and drop the --import for ` +
        `production runs; there is no production hot path, by design.`,
    );
  }
  if (typeof nodeModule.registerHooks !== 'function') {
    throw new Error(
      `react-x11/refresh needs module.registerHooks, which landed in ` +
        `Node.js 22.15 — this is Node ${process.versions.node}. Upgrade ` +
        `Node to use hot reload; the renderer itself runs on Node >= 20.19.`,
    );
  }
  if (registered) {
    throw new Error(
      `react-x11/refresh: registerRefresh was already called in this ` +
        `process. Register it once — from the app's --import module or ` +
        `from the tool hosting it, not both.`,
    );
  }

  const toolchain = await loadToolchain();
  const validated = validateOptions(toolchain.babel, options);
  const transformer = buildTransformer(toolchain, validated);
  const { ignore } = validated;
  registered = true;

  const hotIgnore = hotIgnoreFor(ignore);

  nodeModule.registerHooks({
    load(url, context, nextLoad) {
      if (!url.startsWith('file:')) {
        return nextLoad(url, context);
      }
      // A ?hmr=N request is a hot re-import about to re-run a module
      // scope. Told to the registry *before* the module evaluates — the
      // first reloaded module may itself call registerElement at top
      // level — and checked on every extension, because a chain reload
      // re-imports plain .js modules this hook does not transform.
      if (/[?&]hmr=\d+/.test(url)) markHotReloadSession();
      const fileUrl = new URL(url);
      fileUrl.search = ''; // hot-module-replacement cache-busts with ?hmr=N
      if (!transformer.matches(fileUrl.pathname)) {
        return nextLoad(url, context);
      }
      const filename = fileURLToPath(fileUrl);
      if (hotIgnore(filename)) {
        return nextLoad(url, context);
      }
      let code;
      try {
        ({ code } = transformer.transform(
          readFileSync(filename, 'utf8'),
          filename,
        ));
      } catch (error) {
        reportTransform({ filename, error });
        throw error;
      }
      reportTransform({ filename, error: null });
      return { format: 'module', source: code, shortCircuit: true };
    },
  });

  // Registered second so its hooks run outermost and see plain JS.
  globalThis.__HMR_OPTIONS__ = { ignore: hotIgnore };
  await import('hot-module-replacement/register');
}
