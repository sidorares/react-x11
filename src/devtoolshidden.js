// A root React DevTools never hears of: `react-x11 dev`'s own windows — the
// error window, the empty one — which are tooling about the app, not part of
// it, and which listed beside the app's components put `ErrorWindow` and its
// `ExcerptLine`s in the developer's Components tree (src/cli/dev.js).
//
// React tells DevTools about a root through the global hook, one call per
// root per commit — `onScheduleFiberRoot`, `onCommitFiberRoot`,
// `onPostCommitFiberRoot` — and the hook's own `onCommitFiberRoot` is what
// adds a root to the set the backend walks when a DevTools frontend attaches
// later. So a root those three calls never name is a root DevTools never
// has: not in the tree, not in the set, not in the inspector. The hook is
// wrapped once, where the calls arrive, and passes every other root through
// untouched; react-refresh's wrapper sits under it, which only means dev's
// own components (not hot modules) are not tracked for a refresh either.
//
// The calls are looked up on the hook each time the renderer makes one, so a
// wrapper installed after the renderer injected itself still sees them. What
// it needs is the hook to be there already: under `react-x11 dev` it always
// is — DevTools' backend installs it, or React Refresh's stub where there is
// no backend — and where there is none, there is nothing to hide from.
const hidden = new WeakSet();
const wrapped = new WeakSet();
const PER_ROOT = [
  'onScheduleFiberRoot',
  'onCommitFiberRoot',
  'onPostCommitFiberRoot',
];

/** Keep `fiberRoot` — a container the reconciler made — out of DevTools. */
export function hideFiberRoot(fiberRoot) {
  hidden.add(fiberRoot);
  const hook = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook || typeof hook !== 'object' || wrapped.has(hook)) return;
  wrapped.add(hook);
  for (const name of PER_ROOT) {
    const original = hook[name];
    if (typeof original !== 'function') continue;
    hook[name] = function (rendererID, root, ...rest) {
      if (hidden.has(root)) return undefined;
      return original.call(this, rendererID, root, ...rest);
    };
  }
}
