// The accessibility bridge both native backends share: the tree, pushed to a
// mirror the platform answers from.
//
// `src/atspi.js` answers AT-SPI's questions from the **live** tree, because
// AT-SPI asks over a bus, asynchronously, and JS answers when it gets to
// them. UI Automation and NSAccessibility ask synchronously and often — one
// focus change is dozens of property reads — and on macOS the asking thread
// is not even the one JS runs on. So both native bridges *push*, and the
// platform side (`windows/src/uia.cc`, `@windowkit/appkit`'s
// accessibility.mm) answers from its copy. The reasoning is
// design/windows.md §"Accessibility: UI Automation" and
// design/architecture/macos-accessibility.md §3; what matters here is the
// consequence: **this file's job is a diff, not an answer.**
//
// Everything is pushed from `src/a11y.js`, which is pure functions over the
// live tree and is what the AT-SPI bridge reads too. What each platform adds
// is a last translation — the canonical role to a control type or an
// AXRole, the field names its wire takes — and that lives in its adapter
// (`src/win32/a11y.js`, `src/cocoa/a11y.js`), never here. This file is the
// part that is the same for both: stable ids, the walk, the field-by-field
// diff, the removed-ids bookkeeping, pacing, the listening gate, the hook
// wiring and the order a focus change goes out in. It follows
// `src/backend/context2d.js`'s precedent — one wrapper over native bridges
// that differ only in their verbs.
//
// It fills the same `hooks` slots `atspi.js` fills, and only one bridge is
// ever installed in a process (`startA11y()`).
import { a11yChildren, hooks } from '../a11y.js';
import { onApp } from '../trace-registry.js';
import { A11yPacer } from '../a11ypace.js';

// How often commits may push the mirror is src/a11ypace.js's to say, for
// these bridges and the AT-SPI one alike: at once after a quiet spell, and
// for a stream of commits (a pan, a drag, a value ticking) once per
// interval, the last push catching up. For a graph pane whose every item
// moves on every step of a pan, a push per commit was 1.6 ms of each frame.
// A screen reader reads positions on demand and does not need sixty of them
// a second. What it does wait on is pushed at once: a focus change
// (`hooks.focus`), an announcement, and a change to the focused element
// itself (`_touch`) — that last on a floor of its own, so a focused control
// that rewrites itself every frame is pushed ten times a second, not sixty.

/**
 * Whether two snapshots say the same thing. Compared field by field rather
 * than by JSON, which would allocate a string per node per commit; an array
 * field (children, a text control's lines) is compared element by element,
 * and an object field (a text block) one level down.
 */
export function sameSnapshot(a, b) {
  if (!a || !b) return false;
  for (const key of Object.keys(a)) {
    if (!sameField(a[key], b[key])) return false;
  }
  return Object.keys(b).length === Object.keys(a).length;
}

function sameField(x, y) {
  if (x === y) return true;
  if (Array.isArray(x)) {
    if (!Array.isArray(y) || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!sameField(x[i], y[i])) return false;
    return true;
  }
  if (x && y && typeof x === 'object' && typeof y === 'object') {
    const kx = Object.keys(x);
    if (kx.length !== Object.keys(y).length) return false;
    for (const k of kx) if (!sameField(x[k], y[k])) return false;
    return true;
  }
  return false;
}

/**
 * The adapter a native backend hands the mirror:
 *
 *   {
 *     name,                                   // for traces: 'win32', 'cocoa'
 *     snapshotOf(node, id, parentId, childIds, ctx),  // the translation
 *     surfaceOf(win),         // the native window a window node pushes to, or
 *                             // null before it is realized
 *     ownsSurface?(node),     // a node below a toplevel that is a native
 *                             // window of its own (a Cocoa popup); its
 *                             // subtree is pushed there, not inline
 *     childrenOf?(node, kids) -> kids,  // the children the platform shows:
 *                             // fewer where a control's content is
 *                             // presentational (a Cocoa button's label)
 *     update(surface, { win, rootId, rootChildren, focusedId, nodes, removed }),
 *     focusChanged(surface, id),
 *     announce(surface, text, polite) -> boolean,
 *     active?(surface) -> boolean,  // a client read this surface recently
 *     hasActive?() -> boolean,      // whether `active` can be asked now
 *     listening() -> boolean,       // anybody at all
 *     action(mirror, node, event),  // a request from the platform, resolved
 *   }
 *
 * `ctx` is a per-walk scratch object the adapter may use (a table's row
 * counter, say); it is `{ surface, win, scale }` plus whatever it adds.
 */
export class A11yMirror {
  constructor(app, adapter) {
    this.app = app;
    this.adapter = adapter;
    this.toplevels = [];
    /** Stable ids, which is what the platforms' runtime ids are made of. */
    this._ids = new WeakMap();
    this._nextId = 1;
    /** What the mirror was last told, by id. */
    this._sent = new Map();
    /** Which toplevels to re-walk on the next commit. */
    this._dirty = new Set();
    /** Surfaces the mirror has ever been told about. */
    this._pushed = new Set();
    /** Per surface, the ids it was last told about; per toplevel, the
     *  surfaces its last walk reached. */
    this._surfaceIds = new Map();
    this._surfacesOf = new Map();
    this._unsubscribes = [];
    this.dead = false;
    /** When commits may push (src/a11ypace.js). */
    this._pacer = new A11yPacer();
    /** The focused node, and whether a commit changed it: its own changes
     *  are what a screen reader is waiting to hear, and are not paced. */
    this._focused = null;
    this._urgentPending = false;
    /** Nobody is listening and every window has its first push: the
     *  per-node hooks are off (`_sleep`). */
    this.dormant = false;
    this._nodeHooks = null;
    this._trace = process.env.REACT_X11_TRACE_A11Y === '1';
  }

  idOf(node) {
    let id = this._ids.get(node);
    if (id === undefined) {
      id = this._nextId++;
      this._ids.set(node, id);
    }
    return id;
  }

  // ---- the walk ---------------------------------------------------------

  /**
   * Walk one toplevel and push what changed, to each native surface it
   * spans.
   *
   * The whole window is walked rather than a subtree, deliberately: the walk
   * is `a11yChildren` over nodes that are already in memory, the comparison
   * that follows drops everything unchanged, and the alternative — tracking
   * which subtree a prop change belongs to — is where the AT-SPI bridge's
   * own complexity lives. What crosses to the bridge is the diff either way.
   */
  _push(win) {
    if (win.destroyed) return;
    this._wake();
    const reached = new Set();
    const pending = [win];
    while (pending.length) {
      const top = pending.shift();
      const surface = this.adapter.surfaceOf(top);
      if (!surface || top.destroyed) continue;
      reached.add(surface);
      this._pushSurface(top, surface, pending);
    }
    // a surface this toplevel reached last time and not now (a popup that
    // closed): its native window is gone with its mirror, so only the
    // bookkeeping is left to drop
    const before = this._surfacesOf.get(win);
    if (before) {
      for (const surface of before) {
        if (reached.has(surface)) continue;
        for (const id of this._surfaceIds.get(surface) ?? [])
          this._sent.delete(id);
        this._surfaceIds.delete(surface);
        this._pushed.delete(surface);
      }
    }
    this._surfacesOf.set(win, reached);
  }

  _pushSurface(top, surface, pending) {
    const nodes = [];
    const seen = new Set();
    const rootId = this.idOf(top);
    const ctx = { surface, win: top };
    const owns = this.adapter.ownsSurface;

    const split = (node) =>
      a11yChildren(node).filter((kid) => {
        if (owns && owns(kid)) {
          pending.push(kid);
          return false;
        }
        return true;
      });
    // What the adapter leaves out is not walked, but a surface of its own
    // below it still is: a Select's menu is a popup inside a pruned control.
    const surfacesIn = (node) => {
      for (const kid of split(node)) surfacesIn(kid);
    };
    const childrenOf = (node) => {
      const kids = split(node);
      const shown = this.adapter.childrenOf?.(node, kids) ?? kids;
      if (shown !== kids) {
        for (const kid of kids) if (!shown.includes(kid)) surfacesIn(kid);
      }
      return shown;
    };

    const visit = (node, parentId) => {
      const id = this.idOf(node);
      seen.add(id);
      const kids = childrenOf(node);
      const childIds = kids.map((kid) => this.idOf(kid));
      const snapshot = this.adapter.snapshotOf(
        node,
        id,
        parentId,
        childIds,
        ctx,
      );
      if (!sameSnapshot(this._sent.get(id), snapshot)) {
        this._sent.set(id, snapshot);
        nodes.push(snapshot);
      }
      for (const kid of kids) visit(kid, id);
    };
    visit(top, 0);

    // Nodes this surface used to have and no longer does. Tracked per
    // surface so one window's unmount cannot drop another's ids.
    const removed = [];
    const before = this._surfaceIds.get(surface);
    if (before) {
      for (const id of before) {
        if (!seen.has(id)) {
          removed.push(id);
          this._sent.delete(id);
        }
      }
    }
    this._surfaceIds.set(surface, seen);

    if (nodes.length === 0 && removed.length === 0) return;
    const focused = this._focusedIn(top);
    this.adapter.update(surface, {
      win: top,
      rootId,
      rootChildren: this._sent.get(rootId)?.children ?? [],
      focusedId: focused ? this.idOf(focused) : 0,
      nodes,
      removed,
    });
    if (this._trace) {
      this._say(`surface: ${nodes.length} changed, ${removed.length} gone`);
    }
  }

  /** The focused node, when it is inside this surface's part of the tree. */
  _focusedIn(top) {
    const focused = top.events?.focusManager?.focused ?? null;
    if (focused) return focused;
    // a popup's own focus manager may be empty while the owner's holds a
    // node inside the popup
    const node = this._focused;
    if (!node || node.destroyed) return null;
    return this._surfaceNodeOf(node) === top ? node : null;
  }

  /**
   * Push what changed, for the windows that changed.
   *
   * Nobody listening means nobody to tell, and the check is the difference
   * between a machine with no screen reader paying for a tree walk on every
   * commit and paying nothing — the same shape as the AT-SPI bridge's "no
   * bus, no work".
   *
   * *Nobody* is asked per surface where the bridge can say (`active`):
   * whether a client has read this window's tree in the last few seconds.
   * The desktop-wide answer (`listening`) is too often yes on Windows —
   * the touch keyboard and the text services subscribe to everything — and
   * a client that comes back after a quiet spell is noticed on its first
   * read and asks for a fresh push (`wanted`). `global` keeps the
   * desktop-wide answer for a focus change and an announcement: a client
   * subscribed to focus events reads the focused element the moment it
   * hears of it, before any read of ours could say it was there.
   *
   * With one exception, which is what makes the gate safe: **every surface
   * is pushed once regardless.** A client's first read has to find a tree,
   * and it arrives before anything in this process knows a client exists.
   * After that first push the mirror is live, and a client attaching later
   * asks for a fresh one.
   */
  flush({ force = false, global = false } = {}) {
    if (this.dead || this._dirty.size === 0) return;
    const adapter = this.adapter;
    const perSurface =
      !force &&
      !global &&
      typeof adapter.active === 'function' &&
      (adapter.hasActive?.() ?? true);
    const listening = force || (!perSurface && adapter.listening());
    const windows = [...this._dirty];
    this._dirty.clear();
    let skipped = 0;
    let pushed = 0;
    for (const win of windows) {
      const surface = adapter.surfaceOf(win);
      if (!surface) {
        // A window can be created asynchronously, so the tree mounts and
        // commits before its native window exists. Kept dirty rather than
        // dropped — dropping it was a real bug on Windows: the one push a
        // window is owed happened against nothing and was never retried.
        this._dirty.add(win);
        continue;
      }
      if (
        !listening &&
        this._pushed.has(surface) &&
        !(perSurface && this._anyActive(win))
      ) {
        skipped++;
        continue;
      }
      for (const s of this._surfacesOf.get(win) ?? [surface])
        this._pushed.add(s);
      this._pushed.add(surface);
      this._push(win);
      pushed++;
    }
    if (skipped > 0 && pushed === 0 && this._dirty.size === 0) this._sleep();
  }

  /**
   * Nobody is listening: stop paying for it. The hooks every changed node
   * calls are taken off, so a commit costs what it costs with no bridge —
   * the gate alone still left a climb to the toplevel and a focus check per
   * re-rendered node, a tenth of a re-rendering window's commit. What stays
   * is rare: focus, commits, announcements, windows coming and going.
   *
   * Nothing is lost by it. What the mirror holds is still what it was last
   * told, and the push that wakes it (`_wake`) walks whole windows against
   * that, so every change made while it slept is in the diff. A client
   * attaching is what wakes it: its first read after a quiet spell asks for
   * a push (`wanted`), and VoiceOver turning on reads at once.
   */
  _sleep() {
    if (this.dormant || !this._nodeHooks) return;
    for (const win of this.toplevels) {
      const surface = this.adapter.surfaceOf(win);
      if (!surface || !this._pushed.has(surface)) return;
    }
    this.dormant = true;
    for (const name of Object.keys(this._nodeHooks)) {
      if (hooks[name] === this._nodeHooks[name]) hooks[name] = null;
    }
    if (this._trace) this._say('dormant: nobody is listening');
  }

  _wake() {
    if (!this.dormant || this.dead) return;
    this.dormant = false;
    Object.assign(hooks, this._nodeHooks);
    // what changed while asleep was not tracked: every window is walked
    for (const win of this.toplevels) this._dirty.add(win);
    if (this._trace) this._say('awake');
  }

  _anyActive(win) {
    for (const surface of this._surfacesOf.get(win) ?? [
      this.adapter.surfaceOf(win),
    ]) {
      if (surface && this.adapter.active(surface)) return true;
    }
    return false;
  }

  /** A commit's push, paced (src/a11ypace.js), and at once where it
   *  changed the focused element. */
  _commitFlush() {
    if (this.dead || this._dirty.size === 0) return;
    const urgent = this._urgentPending;
    this._urgentPending = false;
    const later = () => this._pacedFlush();
    if (urgent ? this._pacer.urgentReady(later) : this._pacer.ready(later)) {
      this._pacedFlush();
    }
  }

  _pacedFlush() {
    this._pacer.pushed();
    this.flush();
  }

  /** A window's native handle exists now, so what is owed for it can be
   *  pushed. */
  windowReady(wnd) {
    const win = this.toplevels.find((w) => w.window === wnd);
    if (!win) return;
    this._dirty.add(win);
    this.flush();
  }

  /**
   * A client just asked this surface for its tree after a quiet spell.
   *
   * It is the one moment worth building one on: the client is attaching
   * now, and whatever the mirror holds is from the last commit, which for an
   * idle application may be minutes old.
   */
  wanted(surface) {
    const win = this.toplevels.find(
      (w) =>
        this.adapter.surfaceOf(w) === surface ||
        this._surfacesOf.get(w)?.has(surface),
    );
    if (!win) return;
    this._dirty.add(win);
    this.flush({ force: true });
  }

  /** The window node (toplevel or popup) whose surface a node is on. */
  _surfaceNodeOf(node) {
    const owns = this.adapter.ownsSurface;
    for (let n = node; n; n = n.parent) {
      if (n.isWindow && (!n.isPopup || (owns && owns(n)))) return n;
    }
    return null;
  }

  /** The toplevel a node is under, popups climbed through, or null. */
  _toplevelOf(node) {
    let root = node?.isWindow ? node : node?.root;
    for (let i = 0; root && i < 64; i++) {
      if (this.toplevels.includes(root)) return root;
      // a popup's root is itself; it lives under a drawn node of its owner
      root = root.parent
        ? root.parent.isWindow
          ? root.parent
          : root.parent.root
        : null;
    }
    return null;
  }

  /** `own`: the change is the node's own (its props or text), which is
   *  urgent where the node is, or is inside, the focused element. */
  _touch(node, own = false) {
    const win = this._toplevelOf(node);
    if (!win) return;
    this._dirty.add(win);
    if (!own || this._focused === null || this._urgentPending) return;
    for (let n = node; n; n = n.parent) {
      if (n === this._focused) {
        this._urgentPending = true;
        return;
      }
    }
  }

  // ---- what the platform asks for ----------------------------------------

  /** A request from the platform for node `id`: resolved here, carried out
   *  by the adapter. */
  action(id, event) {
    const node = this.nodeById(id);
    if (!node || node.destroyed) return;
    if (this._trace) this._say(`action ${JSON.stringify(event)} on ${id}`);
    this.adapter.action(this, node, event);
  }

  nodeById(id) {
    // Ids are handed out from a WeakMap, so there is no reverse index to
    // keep: the tree is walked to find the node an id belongs to. Actions
    // are rare — a person clicking through a screen reader — and a reverse
    // map of strong references would keep unmounted nodes alive.
    for (const win of this.toplevels) {
      const found = this._find(win, id);
      if (found) return found;
    }
    return null;
  }

  _find(node, id) {
    if (this._ids.get(node) === id) return node;
    for (const kid of a11yChildren(node)) {
      const found = this._find(kid, id);
      if (found) return found;
    }
    return null;
  }

  // ---- wiring into the renderer -----------------------------------------

  install() {
    const adapter = this.adapter;
    hooks.rootMounted = (win) => {
      if (this.toplevels.includes(win)) return;
      this.toplevels.push(win);
      this._dirty.add(win);
    };
    hooks.rootUnmounted = (win) => {
      const at = this.toplevels.indexOf(win);
      if (at === -1) return;
      this.toplevels.splice(at, 1);
      this._dirty.delete(win);
      for (const surface of this._surfacesOf.get(win) ?? []) {
        for (const id of this._surfaceIds.get(surface) ?? [])
          this._sent.delete(id);
        this._surfaceIds.delete(surface);
        this._pushed.delete(surface);
      }
      this._surfacesOf.delete(win);
    };
    this._nodeHooks = {
      attached: (parent) => this._touch(parent),
      detach: (parent) => this._touch(parent),
      propsChanged: (node) => this._touch(node, true),
      textContent: (chunk) => this._touch(chunk.parent ?? chunk, true),
      textState: (node) => this._touch(node, true),
    };
    Object.assign(hooks, this._nodeHooks);
    hooks.focus = (previous, next) => {
      this._focused = next ?? null;
      const win = this._toplevelOf(next ?? previous);
      if (!win) return;
      this._dirty.add(win);
      // Pushed now rather than at the next commit: a focus change is what a
      // screen reader is waiting for, and the event has to follow an update
      // that already carries the new state or the client reads the old one.
      this.flush({ global: true });
      if (!next) return;
      const surface = adapter.surfaceOf(this._surfaceNodeOf(next) ?? win);
      if (surface) adapter.focusChanged(surface, this.idOf(next));
    };
    hooks.windowFocus = (win) => this._dirty.add(win);
    hooks.commit = () => this._commitFlush();
    hooks.announce = (text, opts) => {
      const win =
        this.toplevels.find((w) => w.events?.windowFocused) ??
        this.toplevels[0] ??
        null;
      const surface = win ? adapter.surfaceOf(win) : null;
      if (!surface) return false;
      // The window must be in the mirror before anything can be announced
      // from it, which on the first announcement of a session it may not be.
      this._dirty.add(win);
      this.flush({ global: true });
      return Boolean(adapter.announce(surface, String(text), !opts?.assertive));
    };

    // Toplevels that mounted before this was installed.
    this._unsubscribes.push(
      onApp((app) => {
        for (const win of app._rootChildren ?? []) hooks.rootMounted(win);
      }),
    );
  }

  bury() {
    if (this.dead) return;
    this.dead = true;
    this._pacer.cancel();
    for (const key of Object.keys(hooks)) hooks[key] = null;
    for (const unsubscribe of this._unsubscribes) unsubscribe();
    this._unsubscribes = [];
  }

  _say(line) {
    process.stderr.write(`react-x11 ${this.adapter.name}: a11y ${line}\n`);
  }
}
