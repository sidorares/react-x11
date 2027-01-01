// The react-reconciler host config plus the public render entry points.
// Host instances are the retained nodes from src/nodes/; only <window> and
// <popup> map to real X11 windows (see NEXT_STEPS.md), and those windows
// are created top-down in the commit phase (WindowNode.realize) so every
// CreateWindow names its actual parent from the start — createInstance
// performs no X11 calls, since the render phase is discardable (issue #4).
import { createRequire } from 'node:module';
import React from 'react';
import ReactReconciler from 'react-reconciler';

import {
  ConcurrentRoot,
  getCurrentUpdatePriority,
  setCurrentUpdatePriority,
  resolveUpdatePriority,
  setSyncFlush,
} from './priority.js';
import {
  WindowNode,
  beginWindowMaps,
  flushWindowMaps,
  flushWindowRestacks,
} from './nodes/window/window.js';
import { syncDragRegionsAfterCommit } from './nodes/window/dragregions.js';
import { loadNtk } from './ntkroot.js';
import { PopupNode } from './nodes/window/popup.js';
import { BoxNode } from './nodes/box.js';
import { THEME_SCOPE } from './nodes/kinds.js';
import {
  ThemeBoxNode,
  ThemeScopeNode,
  attachTopLevel,
  detachTopLevel,
} from './nodes/scope.js';
import { TextNode, TextChunkNode, setTextStripBelow } from './nodes/text.js';
import { ImageNode } from './nodes/image.js';
import { VideoNode } from './nodes/video.js';
import { AudioElementNode } from './nodes/audio.js';
import { CanvasNode } from './nodes/canvas.js';
import { TextInputNode } from './nodes/textinput.js';
import { TextAreaNode } from './nodes/textarea.js';
import { appearanceChanged } from './nodes/cascade.js';
import { windowAttributes } from './nodes/window/hints.js';
import { setFrameRateDefault } from './pacing.js';
import { hasDropProps } from './dnd.js';
import { AppProvider } from './appcontext.js';
import {
  defaultRootHandlers,
  NOT_IN_WINDOW,
  setErrorHandler,
  STRICT_TOKENS,
} from './errors.js';
import {
  registerApp,
  unregisterApp,
  hooks as traceHooks,
} from './trace-registry.js';
import { hooks as a11yHooks, startA11y } from './a11y.js';
import { beginStartup } from './startup.js';
import { beginCompose } from './compose.js';
import { beginFocus } from './events.js';
import { beginKeyboard } from './keyboard.js';
import { beginCompositing, endCompositing } from './compositing.js';
import { beginScreens, endScreens } from './screens.js';
import { beginScale, scaleOf } from './scale.js';
import { beginDesktopSettings, endDesktopSettings } from './desktopsettings.js';
import { endIdle } from './idle.js';
import { endKeyboardState } from './keyboardstate.js';
import { endXSettings } from './xsettings.js';
import { watchAppearance } from './appearance.js';
import { setDesktopIntegration } from './desktopintegration.js';
import { ForeignNode } from './foreignnodes.js';
import { GlAreaNode } from './glnodes.js';
import { beginGlOverlay } from './gloverlay.js';
import {
  createRegisteredNode,
  elementDefinition,
  registeredElements,
} from './registry.js';
import { SvgNode, SvgChildNode } from './svgnodes.js';
import { loadLayout } from './yoga.js';
import { warmWidgetFaces } from './faces.js';
import { hideFiberRoot } from './devtoolshidden.js';

// Where a render-phase throw of ours came from, for a tool that wants to
// point at it: the component that rendered the node we refused. Its own
// frame is usually not on the stack — a component that returns a bare
// string has returned before React makes the text, so the stack is React's
// alone — and `react-x11 dev`'s error window links the component's
// declaration instead (src/cli/errorwindow.js). The owner when React keeps
// one (development), else the nearest function component above. Set as a
// non-enumerable symbol, so nothing that prints or compares the error sees
// it. Fiber fields are React's internals; a shape this does not know is no
// tag, never a second error.
const RENDERED_BY = Symbol.for('react-x11.renderedBy');

function renderedBy(error, fiber) {
  try {
    let type = componentFunction(fiber?._debugOwner?.type);
    for (let f = fiber?.return ?? null; f && !type; f = f.return) {
      type = componentFunction(f.type);
    }
    if (type) {
      Object.defineProperty(error, RENDERED_BY, {
        value: type,
        configurable: true,
      });
    }
  } catch {
    // a tag is a nicety
  }
  return error;
}

// A function component's function through React's wrappers: memo keeps it
// in `type`, forwardRef in `render`.
function componentFunction(type) {
  for (let t = type, depth = 0; t && depth < 4; depth++) {
    if (typeof t === 'function') return t;
    t = t.render ?? t.type;
  }
  return null;
}

// The renderer name and version DevTools shows. Read from package.json so
// they cannot drift — but **guarded**, because a single-file bundle has no
// package.json beside it to read: `import.meta.url` is then the bundle's,
// `'../package.json'` resolves to something else or to nothing, and an
// unguarded require takes the whole app down at import time with
// `Cannot find module '../package.json'`. Losing the version string in a
// bundle costs a line in the DevTools panel; throwing costs the app. See
// docs/packaging.md.
const PACKAGE_NAME = 'react-x11';
let PACKAGE_VERSION = '0.0.0-bundled';
try {
  PACKAGE_VERSION = createRequire(import.meta.url)('../package.json').version;
} catch {
  // bundled, or installed somewhere without the manifest beside us
}

// The vocabulary, in the order the unknown-element error lists it. Exported
// so a test can sweep every element rather than a list of them that was
// true once (test/element-props.test.js).
export const HOST_TYPES = [
  'window',
  'popup',
  'box',
  'text',
  'image',
  'video',
  'audio',
  'canvas',
  'textinput',
  'textarea',
  'svg',
  'glarea',
  'foreign',
];

// The host context of the root's own children. `atRoot` is what lets
// `createInstance` see that an element has no window above it — there is no
// other moment to know it: a node is built bottom-up, before it has a parent
// to ask, and appended to the container only in the commit.
const ROOT_CONTEXT = Object.freeze({
  isInsideText: false,
  isInsideSvg: false,
  atRoot: true,
  // Nothing is above the root, so a window written straight into it waits for
  // no palette — unlike one under a `<ThemeProvider>` there.
  underRootScope: false,
  inWindow: false,
});

// What the root of the tree can hold: the elements that are windows of their
// own, and the provider's node, which holds more of them. Everything else
// draws into a window, so it has to be inside one.
const ROOT_TYPES = new Set(['window', 'popup', THEME_SCOPE]);

/**
 * A drawn element with no window above it. Without this it reached
 * `appendChildToContainer` and failed there as `child.realize is not a
 * function` — or, under a `<ThemeProvider>`, as a `<window>` nested in a
 * `<box>` the app never wrote (#584).
 */
function notAtRoot(type) {
  const err = new Error(
    `react-x11: <${type}> must be inside a <window> — it is at the root of ` +
      'the tree, which holds only <window> and <popup> elements. Render it ' +
      `inside one: <window><${type} …/></window>.`,
  );
  err.code = NOT_IN_WINDOW;
  return err;
}

/** The React root container a host fiber belongs to, for per-root error handlers. */
function rootContainerOf(fiber) {
  let current = fiber;
  while (current?.return) current = current.return;
  return current?.stateNode ?? null;
}

const HostConfig = {
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  supportsResources: false,
  supportsSingletons: false,
  // Queries live in `react-x11/test` and walk the retained node tree
  // directly, which keeps the failure messages ours and keeps them off
  // react-reconciler's internal host-config contract. React's own selectors
  // would need eight more functions to answer the same questions.
  supportsTestSelectors: false,
  supportsMicrotasks: true,
  isPrimaryRenderer: true,
  // (`warnsIfNotActing` used to sit here. react-reconciler 0.33 reads it as
  // a bare expression statement and discards it — the act warning is gated
  // on `globalThis.IS_REACT_ACT_ENVIRONMENT`, which `react-x11/test`'s `act`
  // sets. A flag that does nothing is worse than no flag.)

  // What DevTools shows for this renderer. These are the whole story in
  // react-reconciler 0.33: `injectIntoDevTools()` takes no arguments and
  // reads them from here.
  rendererVersion: PACKAGE_VERSION,
  rendererPackageName: PACKAGE_NAME,
  // Surfaces as `internals.rendererConfig`, which is where a renderer puts
  // things only its own DevTools integration understands — React Native's
  // `getInspectorDataForViewTag` is the archetype. Nothing in the standalone
  // DevTools reads it for a renderer like this one, so there is nothing
  // honest to put here. In particular `findFiberByHostInstance` does not
  // belong here: 0.33 dropped it, and DevTools 7 only ever tested it for
  // *presence*, to tell a fiber renderer from the pre-fiber kind.
  extraDevToolsConfig: null,

  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  noTimeout: -1,
  scheduleMicrotask: queueMicrotask,

  getRootHostContext() {
    return ROOT_CONTEXT;
  },

  getChildHostContext(parentHostContext, type) {
    // A `<glarea>`'s children are drawn nodes like any box's — 2D content
    // above the surface (src/gloverlay.js) — so it opens no context of its
    // own. A scene graph over the surface is `@react-x11/components/three`,
    // with a reconciler of its own.
    return {
      isInsideText: parentHostContext.isInsideText || type === 'text',
      // <svg> children are declarative SVG elements, not react-x11 nodes
      isInsideSvg: parentHostContext.isInsideSvg || type === 'svg',
      // Still at the root under a `<ThemeProvider>` written there, which
      // draws nothing; under anything else, inside a window.
      atRoot: parentHostContext.atRoot && type === THEME_SCOPE,
      // *Below* one of those providers, which is a different fact: a window
      // here is handed its palette when the scope inserts it, after it was
      // built. `atRoot` is true at the root itself, where no provider is
      // waiting to hand anything over, so the two cannot be one flag.
      underRootScope: parentHostContext.atRoot && type === THEME_SCOPE,
      // Directly inside a window, where a provider can hand a nested window
      // on to it.
      inWindow: type === 'window' || type === 'popup',
    };
  },

  getPublicInstance(instance) {
    // Refs attach in the layout phase, after the mutation phase realized
    // the window, so for windows this is the live ntk window.
    return instance.isWindow ? instance.window || instance : instance;
  },

  prepareForCommit() {
    // …so that a <window> realized during the mutation phase waits to be
    // mapped until React has finished hiding whatever it hides (nodes/window/window.js,
    // beginWindowMaps)
    beginWindowMaps();
    traceHooks.commitStart?.();
    return null;
  },

  // child <window>s that moved in the tree restack here, so a reorder costs
  // one pass instead of one per insertBefore.
  resetAfterCommit() {
    flushWindowRestacks();
    // after the restacking, so a subtree of windows arrives on screen in its
    // final order rather than shuffling once it is up
    flushWindowMaps();
    syncDragRegionsAfterCommit();
    traceHooks.commitEnd?.();
    // the AT-SPI bridge flushes its queued tree/state diffs per commit
    a11yHooks.commit?.();
  },

  createInstance(type, props, rootContainer, hostContext, internalHandle) {
    if (hostContext.isInsideSvg) {
      // Inside <svg> every element is a declarative SVG element (React-DOM
      // style: <circle cx={12} strokeWidth={2} />); SvgView skips tags it
      // does not support.
      const node = new SvgChildNode(type, props, rootContainer);
      node._reactFiber = internalHandle;
      return node;
    }
    if (hostContext.isInsideText && type !== 'text') {
      throw renderedBy(
        new Error(
          `react-x11: <${type}> is not allowed inside <text>; only nested ` +
            '<text> spans and strings are.',
        ),
        internalHandle,
      );
    }
    // Asked here, in the render phase, rather than when the node reaches the
    // container: an error boundary above can catch it, and nothing has been
    // built yet. A name nobody knows gets the unknown-element error below,
    // which lists what there is.
    if (
      hostContext.atRoot &&
      !ROOT_TYPES.has(type) &&
      (HOST_TYPES.includes(type) || elementDefinition(type))
    ) {
      throw notAtRoot(type);
    }
    let node;
    switch (type) {
      case 'window':
        // No X11 calls here: the render phase may be discarded. The real
        // window is created top-down in the commit phase (realize).
        // `underRootScope` goes in at construction, not after it: this
        // constructor resolves the window's own style, and a window under a
        // root `<ThemeProvider>` is handed that palette only when the scope
        // inserts it (nodes/scope.js). Until then its ancestry is incomplete
        // and every `$token` the provider defines would be reported as
        // unknown — a warning for a style that resolves correctly a moment
        // later, and under `REACT_X11_STRICT_TOKENS=1` a throw that killed an
        // app whose palette was fine.
        node = new WindowNode(
          rootContainer,
          windowAttributes(props, scaleOf(rootContainer)),
          props,
          { awaitsRootScope: hostContext.underRootScope },
        );
        break;
      case 'popup':
        node = new PopupNode(
          rootContainer,
          windowAttributes(props, scaleOf(rootContainer)),
          props,
        );
        break;
      case 'box':
        node = new BoxNode(props, rootContainer);
        break;
      case THEME_SCOPE:
        // `<ThemeProvider>`'s node (nodes/kinds.js). Above the windows it
        // draws nothing and hands its palette to the windows under it; inside
        // a window it is the box that fills its parent it has always been, so
        // `style` means what it says and a `$token` beneath resolves — and
        // directly inside one, a box that passes nested windows on to it.
        node = hostContext.atRoot
          ? new ThemeScopeNode(props, rootContainer)
          : hostContext.inWindow
            ? new ThemeBoxNode(props, rootContainer)
            : new BoxNode(props, rootContainer);
        break;
      case 'textinput':
        node = new TextInputNode(props, rootContainer);
        break;
      case 'textarea':
        node = new TextAreaNode(props, rootContainer);
        break;
      case 'text':
        node = new TextNode(props, rootContainer, {
          span: hostContext.isInsideText,
        });
        break;
      case 'image':
        node = new ImageNode(props, rootContainer);
        break;
      case 'video':
        node = new VideoNode(props, rootContainer);
        break;
      case 'audio':
        node = new AudioElementNode(props, rootContainer);
        break;
      case 'canvas':
        node = new CanvasNode(props, rootContainer);
        break;
      case 'svg':
        node = new SvgNode(props, rootContainer);
        break;
      case 'glarea':
        node = new GlAreaNode(props, rootContainer);
        break;
      case 'foreign':
        // No X11 calls here either, and for a sharper reason than
        // `<window>`'s: the window this element embeds belongs to another
        // process, and a reparent issued from a render React then discards
        // has moved it for real. WindowNode.realize does it in the commit
        // phase (`_realizeChildWindows`).
        node = new ForeignNode(props, rootContainer);
        break;
      default: {
        // Third-party elements (issue #125). Built-ins stay a switch —
        // they are code, not data — and the registry is consulted only
        // once the switch has run out, so it costs nothing on the way in.
        const registered = createRegisteredNode(
          type,
          props,
          rootContainer,
          hostContext,
        );
        if (registered) {
          registered._reactFiber = internalHandle;
          return registered;
        }
        const custom = registeredElements();
        throw renderedBy(
          new Error(
            `react-x11: unknown element type <${type}>. Supported: ` +
              HOST_TYPES.map((t) => `<${t}>`).join(', ') +
              (custom.length > 0
                ? `; registered: ${custom.map((t) => `<${t}>`).join(', ')}`
                : '') +
              '. Third-party elements are added with registerElement() from ' +
              'react-x11/host (docs/extending.md).',
          ),
          internalHandle,
        );
      }
    }
    node._reactFiber = internalHandle;
    // Windows and popups are the roots the nodes below them point at, so the
    // React container only has to be remembered here (errors.js reaches it
    // through node.root); a nested node costs no extra property.
    if (node.kind === 'window' || node.kind === 'popup') {
      node._errorContainer = rootContainerOf(internalHandle);
    }
    return node;
  },

  createTextInstance(text, rootContainer, hostContext, internalHandle) {
    if (hostContext.atRoot) {
      throw renderedBy(
        new Error(
          `react-x11: raw text ${JSON.stringify(text)} must be inside a ` +
            '<window>, in a <text> element — it is at the root of the tree, ' +
            'which holds only <window> and <popup> elements.',
        ),
        internalHandle,
      );
    }
    if (!hostContext.isInsideText && !hostContext.isInsideSvg) {
      throw renderedBy(
        new Error(
          `react-x11: raw text ${JSON.stringify(text)} must be wrapped in a ` +
            '<text> element (or be the string child of an SVG <text>).',
        ),
        internalHandle,
      );
    }
    return new TextChunkNode(text, rootContainer);
  },

  appendInitialChild(parentInstance, child) {
    parentInstance.insertBefore(child, null);
  },

  finalizeInitialChildren(instance, type, props) {
    // Popups are not attached to the container or realized by a parent
    // window; commitMount realizes them against the screen root. autoFocus
    // and trapFocus need commitMount too — the node has to be in the tree
    // first, so it can find the EventManager that owns focus. Drop targets
    // likewise: registration needs the root, which insertion assigns.
    //
    // Under REACT_X11_STRICT_TOKENS every token-styled node asks for one as
    // well, since a bad token is only *found* once the node is attached —
    // which is after this ran — and commitMount is the first moment React
    // holds that node's own fiber (nodes/cascade.js `_tokenProblem`). Gated on the
    // flag so the default mount pays nothing for a debugging mode.
    //
    // An `<audio>` opens its player there: it is never laid out, which is
    // when every other node opens what it shows (nodes/audio.js).
    return (
      type === 'popup' ||
      type === 'audio' ||
      Boolean(props.autoFocus) ||
      Boolean(props.trapFocus) ||
      hasDropProps(props) ||
      (STRICT_TOKENS && instance._usesTokens)
    );
  },

  commitMount(instance, type, props) {
    // first, and before any of the work below: the tree is on its way out.
    // `false` afterwards marks this instance's one commitMount spent, so a
    // later re-attach throws at once rather than deferring to a call that
    // will never come (nodes/cascade.js `_tokenProblem`).
    const tokenError = instance._tokenError;
    instance._tokenError = false;
    if (tokenError) throw tokenError;
    if (type === 'popup') {
      instance.realize(null);
    }
    if (type === 'audio') {
      instance._ensure();
    }
    if (props.trapFocus) {
      instance._syncFocusScope?.();
    }
    if (hasDropProps(props)) {
      instance.root?._registerDropTarget?.(instance);
    }
    if (props.autoFocus && typeof instance.focus === 'function') {
      instance.focus();
    }
  },

  appendChild(parentInstance, child) {
    parentInstance.insertBefore(child, null);
  },

  // The root holds windows, popups and theme scopes (`createInstance` turned
  // everything else away), and nodes/scope.js is what knows how to put each
  // of them there — a scope's windows can arrive after the scope did.
  appendChildToContainer(container, child) {
    attachTopLevel(container, child);
  },

  insertBefore(parentInstance, child, beforeChild) {
    parentInstance.insertBefore(child, beforeChild);
  },

  insertInContainerBefore(container, child) {
    attachTopLevel(container, child);
  },

  removeChild(parentInstance, child) {
    parentInstance.removeChild(child);
  },

  removeChildFromContainer(container, child) {
    // before the destroy, while the subtree is still walkable
    detachTopLevel(container, child);
    child.destroySubtree();
  },

  clearContainer() {},

  commitUpdate(instance, type, oldProps, newProps) {
    instance.applyProps(newProps, oldProps);
  },

  shouldSetTextContent() {
    return false;
  },

  commitTextUpdate(textInstance, oldText, newText) {
    textInstance.setText(newText);
  },

  resetTextContent() {},

  hideInstance(instance) {
    instance.setHidden(true);
  },

  unhideInstance(instance) {
    instance.setHidden(false);
  },

  hideTextInstance(textInstance) {
    textInstance.setText('');
  },

  unhideTextInstance(textInstance, text) {
    textInstance.setText(text);
  },

  detachDeletedInstance(instance) {
    instance.root?.events?.forget(instance);
    instance.root?._forgetDropTarget?.(instance);
  },

  preparePortalMount() {},
  prepareScopeUpdate() {},
  getInstanceFromScope() {
    return null;
  },
  getInstanceFromNode() {
    return null;
  },
  beforeActiveInstanceBlur() {},
  afterActiveInstanceBlur() {},

  // Update priority plumbing (React 19 scheduling contract).
  setCurrentUpdatePriority,
  getCurrentUpdatePriority,
  resolveUpdatePriority,
  shouldAttemptEagerTransition() {
    return false;
  },
  trackSchedulerEvent() {},
  resolveEventType() {
    return null;
  },
  resolveEventTimeStamp() {
    return -1.1;
  },
  requestPostPaintCallback() {},

  // Suspensey commits are not used by this renderer.
  maySuspendCommit() {
    return false;
  },
  maySuspendCommitOnUpdate() {
    return false;
  },
  maySuspendCommitInSyncRender() {
    return false;
  },
  preloadInstance() {
    return true;
  },
  startSuspendingCommit() {},
  suspendInstance() {},
  // react-reconciler 0.34 calls this on every commit whose lanes are all
  // transition, retry or idle lanes, whether or not the tree has a
  // <ViewTransition>. There is no view transition here to wait on.
  suspendOnActiveViewTransition() {},
  waitForCommitToBeReady() {
    return null;
  },

  // Form actions / transitions (unused, required by the contract).
  NotPendingTransition: null,
  HostTransitionContext: React.createContext(null),
  resetFormInstance() {},

  bindToConsole(methodName, args) {
    return Function.prototype.bind.apply(console[methodName], [
      console,
      ...args,
    ]);
  },
};

export const Renderer = ReactReconciler(HostConfig);

// So the event dispatcher can land a discrete-priority commit before it
// paints the response to that same input — see flushSyncWork in priority.js.
setSyncFlush(() => Renderer.flushSyncWork());

let integrations = null;
let integrationsSettled = false;

/**
 * The opt-in integrations, each behind its environment variable and each
 * dynamically imported so a bundle only carries what it is asked for.
 *
 * This runs from `render()`/`createRoot()` rather than at module scope: a
 * top-level await here would be inherited by every bundle containing
 * react-x11, and esbuild cannot emit CommonJS for a graph that has one —
 * which is what a Node single executable needs (see docs/packaging.md).
 * The ordering guarantee is unchanged, because a React commit can only
 * follow a root, and there is no way to obtain one without going through
 * here first.
 *
 * Returns `null` when there is nothing to install — which is the normal
 * case, and keeps `render(element, callback, container)` synchronous, as
 * callers that read the tree straight after it expect.
 */
function loadIntegrations() {
  if (integrationsSettled) return null;
  if (
    !envFlag('REACT_X11_DEVTOOLS') &&
    !clickToComponentWanted() &&
    !process.env.REACT_X11_TRACE
  ) {
    return null;
  }
  if (integrations) return integrations;
  integrations = (async () => {
    if (envFlag('REACT_X11_DEVTOOLS')) {
      // Install the DevTools hook before any React commit, and register the
      // renderer with the standalone DevTools app.
      const devtools = await import('./DevToolsIntegration.js');
      await devtools.prepare();
      devtools.connect(Renderer);
    }

    if (clickToComponentWanted()) {
      const clickToComponent = await import('./ClickToComponent.js');
      clickToComponent.install();
    }

    if (process.env.REACT_X11_TRACE) {
      // Protocol tracing (docs/debugging.md). debug.js writes files, which
      // the playground bundle must not drag in. The trace itself attaches
      // per connection, as each root registers the app it connected (or
      // borrowed).
      const debug = await import('./debug.js');
      debug.startEnvTrace(process.env.REACT_X11_TRACE);
    }
    integrationsSettled = true;
  })();
  return integrations;
}

/**
 * Whether to install click-to-component. Naming an editor already means you
 * want the feature on — no need to also set REACT_X11_CLICK_TO_COMPONENT=1
 * just to pick one — and `0` turns it off whatever else is set, which is
 * the way out of `react-x11 dev`, where it is on by default and
 * REACT_X11_EDITOR also picks the error window's editor.
 */
function clickToComponentWanted() {
  if (process.env.REACT_X11_CLICK_TO_COMPONENT === '0') return false;
  return (
    envFlag('REACT_X11_CLICK_TO_COMPONENT') ||
    Boolean(process.env.REACT_X11_EDITOR)
  );
}

/** A switch in the environment: set, and not `0` — the way out of a
 * default `react-x11 dev` turns on. */
function envFlag(name) {
  const value = process.env[name];
  return Boolean(value) && value !== '0';
}

/**
 * Open a connection this process owns. The wrapper is here for one reason:
 * to say what is wrong when there is no server, which is the first thing
 * anyone hits and the least self-explanatory failure in the library.
 */
async function connect(options) {
  // ntk's root is the X11 backend's, and loads with it (src/ntkroot.js)
  const { createClient } = await loadNtk();
  try {
    return await createClient(options);
  } catch (err) {
    const display = options.display ?? process.env.DISPLAY ?? '<unset>';
    throw new Error(
      'react-x11: could not connect to the X server. Is an X server running ' +
        `and DISPLAY set (DISPLAY=${display})? Original error: ` +
        err.message,
      { cause: err },
    );
  }
}

/** An ntk App, told apart from an options bag by what only an App has. */
const isNtkApp = (v) =>
  Boolean(v) && typeof v.createWindow === 'function' && typeof v.X === 'object';

/**
 * Which display system a root that opens its own connection talks to.
 *
 * `'auto'` — the default — is one rule: macOS gets the native Core
 * Animation backend, everything else gets X11 via `$DISPLAY`. (More rungs —
 * Wayland — join this ladder, not a new one; design/wayland.md.) On a mac
 * without the `@windowkit/appkit` bridge installed, auto falls back to X11 so
 * an XQuartz setup keeps working; asking for `'cocoa'` by name means the
 * bridge is required, and its absence is an error that says how to fix it.
 * `REACT_X11_BACKEND` overrides for A/B runs without touching code.
 */
function resolveBackend(options) {
  const asked = options.backend ?? process.env.REACT_X11_BACKEND ?? 'auto';
  if (
    asked === 'x11' ||
    asked === 'cocoa' ||
    asked === 'wayland' ||
    asked === 'win32'
  ) {
    return asked;
  }
  if (asked !== 'auto') {
    throw new Error(
      `react-x11: unknown backend ${JSON.stringify(asked)} — expected ` +
        "'x11', 'cocoa', 'wayland', 'win32' or 'auto'.",
    );
  }
  // Naming an X endpoint is choosing X11: a `display` or a `stream` (the
  // tests' in-process server, a tunnel) would be silently ignored by any
  // other backend, and an ignored connection option is worse than either
  // answer.
  if (options.display !== undefined || options.stream !== undefined) {
    return 'x11';
  }
  if (process.platform === 'darwin') return 'cocoa';
  // Windows has no X server to fall back to in the ordinary case, so 'auto'
  // reaches for the native backend the way it does on a mac — and falls back
  // to X11 below if the bridge is not installed, which is what keeps a Cygwin
  // or WSLg setup with DISPLAY set working.
  if (process.platform === 'win32') return 'win32';
  return 'x11';
}

// What a root that opens its own connection forwards to ntk. `stream` is
// how you reach a server that is not on the other end of $DISPLAY — an
// in-process one, a tunnel — and is what the tests connect through.
const CONNECT_OPTIONS = [
  'display',
  'stream',
  'fontSource',
  'glxVisual',
  // which OpenGL backend <glarea> draws through: 'indirect' (ntk's
  // default), 'auto', 'direct' or 'off'. It has to be passed at connect time
  // rather than set later, because ntk probes for the direct backend during
  // the handshake — see docs/gl.md.
  'glPolicy',
  'onXError',
];

const DEFAULT_ERROR_HANDLERS = defaultRootHandlers;

/**
 * The connection ended without us asking. `end` is the stream closing —
 * server exit, ssh drop, kill. An `error` may be either a transport failure
 * or an X protocol error ntk already reports through `onXError`; only the
 * former ends the connection, and only it carries no `majorOpcode`.
 */
function watchConnection(app, onDisconnect, deliberate) {
  let done = false;
  const fire = (reason, err) => {
    if (done || deliberate()) return;
    done = true;
    onDisconnect(reason, err);
  };
  app.X.on('end', () => fire('closed'));
  app.X.on('error', (err) => {
    if (err?.majorOpcode === undefined) fire('error', err);
  });
}

/**
 * Whether a root runs under StrictMode (docs/react-features.md,
 * "StrictMode"): the `strictMode` option, then `REACT_X11_STRICT_MODE`, then
 * off.
 *
 * Off by default because that is what a React root is everywhere else —
 * react-dom's `createRoot` is strict only under `<StrictMode>` or its
 * `unstable_strictMode` — and because the checks are a development tool:
 * `react-x11 dev` turns them on for the app it mounts (src/cli/dev.js), and
 * a root of your own opts in. The checks themselves only exist in React's
 * development build, so a root left strict in production pays nothing.
 *
 * Set on the root rather than rendered as a `<StrictMode>` element, for two
 * reasons an element cannot meet: the component a file hands to `root.render`
 * sits above any element it renders, so it alone would stay unchecked; and
 * the root's own provider is placed above the element, which React reads as
 * a non-strict parent — so an element wrapped around the app never has its
 * effects double-invoked on the first mount, which is the check that finds a
 * missing cleanup.
 */
function resolveStrictMode(option) {
  if (option !== undefined) {
    if (typeof option !== 'boolean') {
      throw new TypeError(
        `react-x11: createRoot({ strictMode }) takes true or false, not ` +
          `${typeof option === 'string' ? `'${option}'` : String(option)}.`,
      );
    }
    return option;
  }
  const env = process.env.REACT_X11_STRICT_MODE;
  return Boolean(env) && env !== '0';
}

/**
 * The entry point:
 *
 *   const root = await createRoot();                 // connects via $DISPLAY
 *   const root = await createRoot({ display: ':1' });
 *   const root = await createRoot({ app });          // a connection you have
 *   root.render(<App />);
 *   await root.unmount();
 *
 * Every root without `app` opens **its own** connection and owns it, so two
 * roots are two independent trees; `unmount()` closes what it opened. A root
 * given an `app` borrows it and never closes it — that connection belongs to
 * whoever made it.
 *
 * `display`, `fontSource`, `glxVisual` and `onXError` go straight to ntk.
 * Anything else ntk understands, build the client yourself and pass `app`.
 *
 * `strictMode: true` runs the tree under React's StrictMode, root and all;
 * `REACT_X11_STRICT_MODE=1` does the same where the option is unset, and
 * `react-x11 dev` sets that variable for you (`resolveStrictMode`).
 *
 * `desktop: false` turns off the three things this turns on for you that talk
 * to the session bus — the appearance ladder, the accessibility bridge and
 * the global menu — for an embedder that owns them, or a process that must
 * not fork. `desktop: { appearance: false }` names one. See
 * src/desktopintegration.js and docs/desktop.md.
 */
export async function createRoot(options = {}) {
  // Before anything builds a node: every drawn node creates a yoga node in
  // its constructor, and the engine's WebAssembly is loaded rather than
  // imported (src/yoga.js — a top-level await here would cost every app the
  // single-executable build). ntk's createClient used to do this while the
  // engine was still ntk's, which also covered `createRoot({ app })`; it is
  // ours now, so this is the one place that has to know. It runs alongside the
  // connection rather than before it — neither needs the other — though "I/O"
  // flatters the engine: most of that load is the loop-blocking instantiate,
  // which is why the order below is what it is.
  //
  // The misuse check comes before anything starts, so a bad call cannot leave
  // a load or a connection in flight with nothing waiting on it.
  if (isNtkApp(options)) {
    throw new Error(
      'react-x11: createRoot takes an options object — pass the connection ' +
        'as createRoot({ app }).',
    );
  }
  const { app: borrowed, onDisconnect, ...rest } = options;
  const strictMode = resolveStrictMode(rest.strictMode);
  const owned = borrowed === undefined;
  // Which display system this root speaks — resolved before anything runs,
  // because the desktop-integration default below depends on it. A borrowed
  // app already IS a backend, so the option only steers owned connections.
  const backend = owned ? resolveBackend(rest) : null;
  // Before anything starts, for two reasons: a bad `desktop` shape must throw
  // with nothing in flight, like the check above it — and `startA11y()` below
  // reads this policy, so it has to be settled before the first await, not
  // after (src/desktopintegration.js).
  //
  // The cocoa backend's desktop is not freedesktop's: the D-Bus global menu
  // has nothing to register against there, so it defaults off (the menu bar
  // is `useGlobalMenu`'s NSMenu rung — design/macos.md). Accessibility stays
  // on: its macOS rung is the NSAccessibility bridge the app object installs
  // (src/cocoa/a11y.js), and so does the appearance ladder, whose macOS rung
  // is the one that answers. An explicit `desktop` option still wins.
  setDesktopIntegration(
    rest.desktop ?? (backend === 'cocoa' ? { globalMenu: false } : undefined),
  );
  // The connection is started first, and the order is the point rather than a
  // detail. `loadLayout()` is only nominally asynchronous: instantiating the
  // engine blocks the event loop for 15-50 ms before it returns its promise
  // (measured), so calling it first delays the socket work by exactly that —
  // the loop cannot run the connect callback that writes the hello while the
  // instantiate is on it. Starting the connection first puts the handshake in
  // flight, and the block then overlaps it instead of preceding it.
  //
  // Worth being honest about the size: the most this can save is the
  // synchronous block, and only where the handshake takes longer than it. It
  // is not measurable on a Unix socket, and it is lost in the noise on a link
  // slow enough to matter. This is the right order, not a fast one.
  // `REACT_X11_FONT_SOURCE` is the companion to `REACT_X11_BACKEND` above:
  // an A/B run without touching code. ntk finds its fonts through fontconfig,
  // and a machine with no `fc-match` — a slim container, or Windows, where
  // the X11 backend is only ever run to compare it against the native one —
  // has to be told where the fonts are instead. An explicit `fontSource`
  // wins; this only fills the gap.
  const connectX11 = () => {
    const options = Object.fromEntries(
      CONNECT_OPTIONS.filter((k) => rest[k] !== undefined).map((k) => [
        k,
        rest[k],
      ]),
    );
    options.fontSource ??= process.env.REACT_X11_FONT_SOURCE || undefined;
    if (options.fontSource === undefined) delete options.fontSource;
    return connect(options);
  };
  const cocoaAsked =
    rest.backend === 'cocoa' || process.env.REACT_X11_BACKEND === 'cocoa';
  const win32Asked =
    rest.backend === 'win32' || process.env.REACT_X11_BACKEND === 'win32';
  const connecting = !owned
    ? // an ntk app could only have come from ntk's own createClient: the
      // root is imported already, and this hands it to the code that reads
      // it synchronously (src/ntkroot.js)
      isNtkApp(borrowed)
      ? loadNtk().then(() => borrowed)
      : Promise.resolve(borrowed)
    : backend === 'wayland'
      ? // Opt-in only, never through 'auto': X11 stays the default on Linux
        // because the remote case (docs/remote.md) is the flagship reason
        // this project exists and Wayland has no network transparency. The
        // backend is opt-in; docs/wayland-backend.md says what it does
        // and does not do.
        import('./wayland/app.js').then(({ createWaylandApp }) =>
          createWaylandApp(rest),
        )
      : backend === 'win32'
        ? import('./win32/app.js')
            .then(({ createWin32App }) => createWin32App(rest))
            .catch((err) => {
              // Same bargain as cocoa's below: asked for by name the bridge is
              // required and its absence is the error, reached by 'auto' a
              // machine without it falls back to X11 so a WSLg or Cygwin setup
              // with DISPLAY set keeps working — said once, because a silent
              // fallback reads as the native backend being broken rather than
              // absent.
              if (win32Asked) throw err;
              if (process.env.NODE_ENV !== 'production') {
                console.warn(
                  'react-x11: no @windowkit/win32 bridge — falling back to the ' +
                    `X11 backend. (${err.message.split('\n')[0]})`,
                );
              }
              return connectX11();
            })
        : backend === 'cocoa'
          ? import('./cocoa/app.js')
              .then(({ createCocoaApp }) => createCocoaApp(rest))
              .catch((err) => {
                // Asked for by name, the bridge is required and its absence is
                // the error (it says how to install). Reached by 'auto', a mac
                // without it falls back to X11 so an XQuartz setup keeps
                // working — said once, because a silent fallback would look
                // like the native backend being broken rather than absent.
                if (cocoaAsked) throw err;
                if (process.env.NODE_ENV !== 'production') {
                  console.warn(
                    'react-x11: no @windowkit/appkit bridge — falling back to the ' +
                      `X11 backend. (${err.message.split('\n')[0]})`,
                  );
                }
                return connectX11();
              })
          : connectX11();
  const layout = loadLayout();
  const integrations = loadIntegrations(); // null when there is nothing to install
  const [app] = await Promise.all([connecting, layout, integrations]);
  // The faces the widgets set text in beyond a family's four, matched now
  // rather than in the first frame that sets one (src/faces.js).
  warmWidgetFaces(app);

  const container = Renderer.createContainer(
    app,
    ConcurrentRoot,
    null,
    // isStrictMode: the root fiber itself is strict, so every component —
    // the app's top one included, which sits above any <StrictMode> it could
    // render — runs StrictMode's checks, and DevTools marks none of them.
    strictMode,
    null,
    '',
    rest.onUncaughtError ?? DEFAULT_ERROR_HANDLERS.onUncaughtError,
    rest.onCaughtError ?? DEFAULT_ERROR_HANDLERS.onCaughtError,
    rest.onRecoverableError ?? DEFAULT_ERROR_HANDLERS.onRecoverableError,
    null,
  );

  // A throw from an event handler has no React on the stack, so it never
  // reaches the container above — the root's handler is reached through the
  // container instead, which is what the nodes carry.
  if (rest.onUncaughtError) setErrorHandler(container, rest.onUncaughtError);

  let unmounted = false;
  if (onDisconnect) watchConnection(app, onDisconnect, () => unmounted);

  // borrowed or owned, this is now a connection the renderer draws through,
  // which is what a REACT_X11_TRACE / startTrace() session follows
  registerApp(app);

  // Climb toward the accessibility bus, once per process and off the
  // critical path — every rung that fails is a normal, silent "off"
  // (docs/accessibility.md). Deliberately not awaited: a root must not
  // wait on a bus that is not there.
  startA11y(app);

  // Before anything renders: the launch id has to be on the first toplevel
  // before it maps, and the environment variable has to be consumed whether
  // or not this app ends up using it (src/startup.js).
  beginStartup(app, rest.startupNotification);

  // Which dead-key and Compose sequences this root types (src/compose.js).
  // Synchronous and normally free: the built-in table is built once per
  // process, and only `compose: 'system'` or a file of your own reads
  // anything from disk.
  beginCompose(app, rest.compose);

  // Under what size a paragraph is painted as a strip of its ink instead
  // of as glyphs (nodes/text.js, `TextNode._paintsStrip`): six logical pixels by
  // default, 0 for glyphs at every size.
  setTextStripBelow(app, rest.textStripBelow);

  // How this root's windows pace their frames when their content changes
  // faster than the display refreshes (src/pacing.js): `'display'` — every
  // frame the clock gives — unless the root says otherwise; a window's own
  // `frameRate` prop wins over this, and REACT_X11_FRAME_RATE over both.
  setFrameRateDefault(app, rest.frameRate);

  // Whether a subtree coming back out of hiding — a `<Suspense>` boundary
  // resolving, an `<Activity>` shown again — takes the keyboard back with it
  // (src/events.js, `subtreeRevealed`). On by default; `false` is the
  // browser's answer, where focus stays wherever the hide dropped it.
  beginFocus(app, rest.restoreFocusOnReveal);

  // Which keysym a shortcut matches when the layout is not Latin
  // (src/keyboard.js). Pure bookkeeping — the work happens per key event,
  // and only for a key that types another script.
  beginKeyboard(app, rest.accelerators);

  // Awaited, and this is the only place it can be: whether a compositor is
  // running decides what a `transparent` window paints, and a window that
  // realized before the answer landed would paint the wrong thing once and
  // correct itself visibly — and the same shape of question twice more. The
  // display scale multiplies every style length, every font size and every
  // CreateWindow rectangle, so it must be settled before the first node
  // resolves a style — there is no "correct it a frame later" for a tree
  // that laid out at half size; normally free or one round trip (the
  // environment answers, or XSETTINGS does), with the RandR hardware walk
  // only paid on desktops where nothing cheaper answered (src/scale.js).
  // And a `<window>` with no size given is sized from its content and
  // capped at the screen, where the cap has to be a *synchronous* answer
  // because the size is resolved before CreateWindow. The three probes are
  // independent conversations with the server (a selection owner and an
  // extension; the scale ladder; the monitor layout and the work-area
  // property), so they run concurrently: each is internally a chain of one
  // to three round trips, and awaiting them in sequence made every app pay
  // the sum where the slowest chain is the true floor. The fourth is a
  // single extension query, too short to set that floor: whether this is
  // XQuartz, the X server nothing can be drawn over a GL surface on, which
  // decides whether a `<glarea>`'s children get panes and what
  // `useSupports('glOverlay')` answers on the first render
  // (src/gloverlay.js).
  await Promise.all([
    beginCompositing(app),
    beginScale(app, rest.scale),
    beginScreens(app),
    beginGlOverlay(app),
  ]);

  // How fast a caret blinks, how long a double click has, how far a press
  // moves before it is a drag. **Not** awaited, unlike the two above: the
  // renderer reads these synchronously but only on an interaction — a focus,
  // a click, a drag — which is always many milliseconds after startup, so
  // making every app wait five round trips for them would buy nothing. A
  // field focused on the very first frame gets the built-in defaults and the
  // desktop's cadence from its next focus on (src/desktopsettings.js).
  beginDesktopSettings(app);

  // The desktop switching between light and dark reaches the widgets through
  // React — `useTheme()` subscribes — but the other theme route is the node
  // tree, which React does not re-render. This is that half: drop the cached
  // palettes and repaint, above all the window background, which is read from
  // the palette at paint time. Not awaited, and it starts nothing: the store
  // is seeded from disk and the ladder runs when something asks.
  const stopAppearance = watchAppearance(() => appearanceChanged(app));

  const root = {
    app,
    render(element, callback) {
      renderInto(container, app, element, callback);
    },
    /** Unmounts, then closes the connection unless `app` was passed in. */
    async unmount() {
      if (unmounted) return;
      unmounted = true;
      Renderer.updateContainerSync(null, container, null, null);
      Renderer.flushSyncWork();
      if (rest.onUncaughtError) setErrorHandler(container, null);
      stopAppearance();
      endCompositing(app);
      endScreens(app);
      endDesktopSettings(app);
      endIdle(app);
      endKeyboardState(app);
      // The XSETTINGS session outlives both of its readers otherwise: it
      // holds a PropertyChange selection on the settings daemon's window and
      // an XFixes watch on the selection, neither of which anything else
      // takes off.
      endXSettings(app);
      if (owned) {
        unregisterApp(app);
        await app.close();
      }
      if (app._reactX11Root === root) app._reactX11Root = null;
    },
  };

  // What a WM close request with no onCloseRequest unmounts (see
  // WindowNode#_defaultCloseRequest). The first root wins, because it is the
  // one whose window the request will be arriving on; a second root sharing a
  // borrowed connection owns its own teardown either way.
  app._reactX11Root ??= root;

  return root;
}

// The provider renders no host node, so it changes nothing about what is
// drawn — but it does sit between the root fiber and the tree, which is why
// the public instance comes from the container's own record rather than from
// getPublicRootInstance. `null` unmounts, and has to stay null rather than
// become a provider around nothing.
function renderInto(container, app, element, callback) {
  const tree =
    element == null
      ? element
      : React.createElement(AppProvider, { value: app }, element);
  Renderer.updateContainerSync(tree, container, null, () => {
    const rootNode = app._rootChildren?.[0] ?? null;
    callback?.(rootNode && HostConfig.getPublicInstance(rootNode), app);
  });
  Renderer.flushSyncWork();
}

/**
 * A second root on `root`'s connection, for tooling that draws beside an app
 * through the renderer — `react-x11 dev`'s error and empty windows — and
 * that React DevTools never hears of (src/devtoolshidden.js): the tooling is
 * not the app, and in the app's root it was listed among its components.
 * Not public API.
 *
 * Only the container: the connection, and everything `createRoot` sets up on
 * it, is the app root's, which ends it too — a second `createRoot` would set
 * the per-app state up again, and clear the launch id the first one read.
 * Its windows sit in `app._rootChildren` beside the app's, so a close request
 * on the last of them ends the app the way the app's own last window would.
 * Not StrictMode, and errors go to the default handlers: they are the
 * tooling's, not the app's, and the app's handler is per connection.
 */
export function createToolingRoot(root) {
  const { app } = root;
  const container = Renderer.createContainer(
    app,
    ConcurrentRoot,
    null,
    false,
    null,
    '',
    DEFAULT_ERROR_HANDLERS.onUncaughtError,
    DEFAULT_ERROR_HANDLERS.onCaughtError,
    DEFAULT_ERROR_HANDLERS.onRecoverableError,
    null,
  );
  hideFiberRoot(container);
  return {
    app,
    render(element, callback) {
      renderInto(container, app, element, callback);
    },
    unmount() {
      Renderer.updateContainerSync(null, container, null, null);
      Renderer.flushSyncWork();
    },
  };
}
