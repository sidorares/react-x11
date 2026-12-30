// Frames: asking the window's frame clock for one (through the frame pacer),
// and flush — layout, positions, the scroll blit, painting the damage.

import { addPendingFrame, clearPendingFrame } from '../../frames.js';
import { resolveFramePolicy } from '../../pacing.js';
import { paintCacheFor } from '../../paintcache.js';
import { hooks as traceHooks } from '../../trace-registry.js';
import { now } from '../animation.js';
import { FULL_DAMAGE, layoutDiff } from '../damage.js';
import { BLIT_POISONED } from '../scrollblit.js';
import { debugPaint } from './debugpaint.js';

/** Frames, installed onto `WindowNode.prototype` by window.js. */
export class WindowFlush {
  /**
   * A frame, on the window's clock — after whatever wait the pacer asks
   * for (src/pacing.js). Off by default, the pacer answers "now" for one
   * property read; under an adaptive policy a claim that finds the window
   * in debt for its last frames is held on a one-shot, and every claim
   * until then folds into it. Nothing here changes what the frame paints:
   * the damage accumulates on the node exactly as it does between two
   * ticks of the clock.
   */
  _scheduleFrame() {
    // Recorded before either gate, not inside them: the debt is "this
    // window has damage", which a discrete event may pay off early (see
    // frames.js). Tying it to whether a callback is outstanding would hide
    // the second of two clicks a few milliseconds apart — the first one's
    // frame is still scheduled, so this returns here, and the early flush
    // would find nothing to paint. A held claim is a debt too: the early
    // flush paints it, and `flush` stands the wait down.
    addPendingFrame(this);
    // A claim the frame raises on itself — an animation stepping, a
    // container query settling, a promotion moving a node — is answered
    // once the frame is over, so the pacer prices the frame that raised it
    // and not the one before.
    if (this._inFlush) {
      this._claimAfterFlush = true;
      return;
    }
    if (this._scheduled) return;
    if (this._pacer.defer(() => this._requestFrame())) return;
    this._requestFrame();
  }

  /** The callback on the window's clock. */
  _requestFrame() {
    if (this._scheduled || this.destroyed || !this.window) return;
    this._scheduled = true;
    const schedule =
      typeof this.window.requestAnimationFrame === 'function'
        ? (cb) => this.window.requestAnimationFrame(cb)
        : (cb) => setImmediate(cb);
    schedule(() => {
      this._scheduled = false;
      this.flush();
    });
  }

  /**
   * The policy this window paces its frames by: the environment, then the
   * `frameRate` prop, then the root's `createRoot({ frameRate })`, then
   * `'display'` (src/pacing.js). A bad value throws here — at mount or at
   * the prop change — naming the value and the choices.
   */
  _syncFramePolicy() {
    const policy = resolveFramePolicy(
      this.props.frameRate,
      this.app,
      `<${this.kind} frameRate>`,
    );
    this._framePolicy = policy;
    this._pacer.configure(policy);
  }

  /**
   * The backend's half of a frame's cost, where it has one: the Cocoa
   * present — the swapchain flip — runs after the flush returns, on the
   * same thread, and is part of what the frame cost
   * (src/cocoa/window.js reports it). An ntk window's present is one
   * request, and reports nothing.
   */
  _notePresentCost(ms) {
    this._pacer.charge(ms);
  }

  /**
   * Panes for the children of every `<glarea>` here, where this frame's
   * layout put them (src/gloverlay.js). True when one was made, resized or
   * dropped, which the frame then owes a paint for.
   */
  _syncOverlays() {
    let changed = false;
    for (const area of this._overlaid) {
      if (area.destroyed || area.root !== this) {
        this._overlaid.delete(area);
        continue;
      }
      if (area._syncOverlay()) changed = true;
    }
    return changed;
  }

  /** …and their paint, with the damage the panes are owed — their own
   * list, which the claims that can reach them go to (`_paneReach`). */
  _paintOverlays(damage) {
    for (const area of this._overlaid) area._paintOverlay(damage);
  }

  /**
   * A frame: layout if owed, then the paint passes — or the presenter's
   * frame — then the backend's word. Runs on the window's clock through
   * `_scheduleFrame`, and early, synchronously, for a discrete input
   * (frames.js). Every route lands here, so this is where a frame is
   * priced: the pacer brackets the work, and what it cost is what the
   * next claim is judged against (src/pacing.js).
   */
  flush() {
    // Whatever this frame turns out to owe, it is this call's to pay — and
    // a window that returns below because it is destroyed or unrealized
    // owes nothing at all.
    clearPendingFrame(this);
    // …and a wait the pacer had armed for it has nothing left to wait for:
    // whichever route got here first pays the same debt.
    this._pacer.cancel();
    if (this.destroyed || !this.yoga || !this.window) return;
    const pacer = this._pacer;
    pacer.began();
    this._inFlush = true;
    let painted = false;
    try {
      painted = this._flushFrame();
    } finally {
      this._inFlush = false;
      pacer.ended(undefined, painted);
      if (this._claimAfterFlush) {
        this._claimAfterFlush = false;
        if (!this.destroyed) this._scheduleFrame();
      }
    }
    // A frame that laid out may have moved what is under a pointer that did
    // not move — a scroll does, every frame of it — and hover follows the
    // content (`EventManager.refreshHover`). After the frame: what hover
    // changes is the next frame's to paint.
    if (this._hoverRecheck) {
      this._hoverRecheck = false;
      if (!this.destroyed) this.events?.refreshHover();
    }
  }

  /** The frame itself. True when it painted or presented something. */
  _flushFrame() {
    // A frame is scheduled a tick before it is painted, and the connection
    // can go in between: an app closing its own client, a server exit, a
    // test closing the app it lent the root. Nothing unmounts the tree on
    // that route, so the frame arrives with a live window node and a dead
    // socket, and the first request it makes throws out of the frame clock
    // where there is nothing waiting to catch it. There is no screen left to
    // paint to, so this owes nothing either.
    if (this.app?.X?._closing) return false;
    // a transientFor whose owner was not realized yet at commit time. The
    // frame after the mount is the first moment refs have attached, so the
    // common "two <window>s in one tree" case resolves here rather than
    // waiting for the app to re-render for some unrelated reason.
    if (this._pendingTransientFor !== undefined) {
      this._applyTransientFor(this._pendingTransientFor);
    }
    // A window that realized after a loop registered has one now
    if (this._loopNodes.size && !this._loopWatch) this._watchLoops();
    this._advanceAnimations(now());
    if (this.needsLayout) {
      // before anything lays the tree out: a pass clears yoga's record of
      // which subtrees changed, and the floors are measured from that record.
      // Owed to that pass rather than taken here (`_collectOwedFloorStale`),
      // so a frame whose first pass is the floors' own collects once.
      this._floorsCollectOwed = true;
      this._refit();
      // An `'auto'` window waiting for the size its content just asked for
      // lays out when the echo brings it, not at the size it still has
      // (`_holdForRefit`). Nothing here is cleared, so that frame owes
      // everything this one did.
      if (this._refitHolding()) return false;
    }
    const width = this.window.width ?? this._requestedSize?.width ?? 0;
    const height = this.window.height ?? this._requestedSize?.height ?? 0;
    let layoutMoved = false;
    // captured before the branch clears it: whether *this* flush ran a
    // layout pass is what decides whether an anchored popup needs a look,
    // not the flag's post-pass value
    const layoutRan = this.needsLayout;
    if (this.needsLayout) {
      // From here on a claim names where its content *landed*, not where it
      // sat before the scroll — which is what decides whether a blit
      // ledger's rect moves with the shift (issue #398).
      this._laidOut = true;
      this._resolveSizeQueries(width, height);
      // A rect an element claims from inside the pass is held until the
      // walk below has placed it (`_settlePassClaims`, issue #1074)
      const passClaims = (this._passClaims = []);
      try {
        this._layoutStep(width, height);
        // `@container` blocks are answered by the pass, not before it, and a
        // changed answer is one more pass — before `absolutize`, so the
        // layout diff below sees one arrangement against the last frame's
        if (this._containerQueryNodes.size !== 0) {
          this._settleContainerQueries(() => this._layoutStep(width, height));
        }
      } finally {
        this._passClaims = null;
      }
      this.abs = { x: 0, y: 0, width, height };
      this._placed = true;
      // the root's rect is written here, not through _assignAbs, so its
      // cached hit reach is dropped here too (children bubble their own)
      this._hitBoundsCache = null;
      this._paintBoundsCache = null;
      // A bounded frame watches the walk: whatever this pass actually moved
      // claims its old and new rects through the sink, and the frame stays
      // a few rects instead of the whole window. An unbounded frame skips
      // the bookkeeping — it repaints everything anyway — unless the panes
      // over a `<glarea>` are still bounded: they paint from a list of
      // their own, and a move of the children they hold is theirs to claim.
      const panes = this._overlaid.size !== 0;
      if (
        this._damage !== FULL_DAMAGE ||
        (panes && this._paneDamage !== FULL_DAMAGE)
      ) {
        const cap = this._damageRectCap();
        // each to the lists that paint the node that moved
        // (`_claimLayoutMove`): a move inside a `<glarea>` is its panes'
        layoutDiff.sink = (rect, node) => {
          if (this._claimLayoutMove(rect, node, cap)) layoutMoved = true;
        };
      }
      // the moves this walk hands over to be copied are this frame's alone
      this._rigidMoves = null;
      // a subtree no pass reached and nothing scrolled in is where the last
      // walk left it (`_followParent`)
      layoutDiff.skipUnreached = !this._walkWhole;
      layoutDiff.boxes = new Map();
      try {
        // `_absolutizeChildren`, not the loop it wraps: a `<window
        // style={{overflow: 'scroll'}}>` is a scroll container like any box,
        // and this is where its offset gets applied to the children
        this._absolutizeChildren(0, 0);
      } finally {
        layoutDiff.sink = null;
        layoutDiff.skipUnreached = false;
        layoutDiff.boxes = null;
      }
      this._walkWhole = false;
      // …and placed nodes against the arrangement that walk produced: where
      // one goes depends on where its pane and its parent landed
      if (this._placedNodes.size !== 0) this._placeNodes();
      // A held scroll request the walk never reached goes, rather than
      // landing on some later pass. A pane no pass has placed yet keeps it:
      // its first placement is the pass it is waiting for.
      if (this._heldScrolls?.size) {
        for (const node of this._heldScrolls) {
          if (node._childOrigin != null) node._scrollToTarget = null;
        }
        this._heldScrolls.clear();
      }
      this.needsLayout = false;
      this.needsPaint = true;
      // The other half of a contained reflow: the pre-mutation arrangement was
      // claimed when the child list changed, and this is the arrangement that
      // replaced it. Claimed after layout because an inserted child has no
      // rect before it.
      for (const node of this._reflowed) {
        // …and the pre-mutation walk this frame reused goes with it
        node._reflowBefore = null;
        if (
          node.destroyed ||
          (this._damage === FULL_DAMAGE &&
            (!panes || this._paneDamage === FULL_DAMAGE))
        ) {
          continue;
        }
        // clipped to a blitting viewport above it, like every other claim
        // this frame, and written to that viewport's ledger too (issue
        // #398): the claim would otherwise coalesce into the scroll's own
        // and be dropped with it, leaving the band the blit kept holding
        // this node's pixels from before the reflow.
        const after = node._claimBounds();
        if (!after) continue;
        const sv = node._blitViewport();
        if (sv && !sv._recordBlitClaim(after)) {
          sv._pendingBlitFrom = BLIT_POISONED;
        }
        // to the lists that paint it, as the layout diff's claims go
        this._claimLayoutMove(after, node, this._damageRectCap());
      }
      this._reflowed.clear();
      // …and what elements claimed while they were measured, where the walk
      // put them
      this._settlePassClaims(passClaims);
    } else if (this._reflowed.size) {
      for (const node of this._reflowed) node._reflowBefore = null;
      this._reflowed.clear();
    }
    // An animated placement asked for this frame and nothing laid out: its
    // pass runs on its own, against the arrangement the last one left
    let placed = false;
    if (!layoutRan && this._placementsDue && this._placeNodes()) {
      this.needsPaint = true;
      placed = true;
    }
    // A loop this arrangement put out of sight stops, and one it brought
    // back runs again; one the clock runs is offered to the presenter
    // again (`_recheckLoops`). After the pass and the placements, so it is
    // judged where things landed, and before the presenter's word, so a
    // loop handed to it, or taken back, is in this frame. Nothing moves
    // anything but these two passes, so sight is judged only after one.
    if (this._loopNodes.size) this._recheckLoops(layoutRan || placed);
    // A presenter compositing part of the tree on layers of its own — the
    // surface presenter's promoted nodes (src/cocoa/promotion.js) — gets
    // its word in here: after layout, so it sees where everything landed,
    // and before the damage is taken, so a node it moves onto or off a
    // layer claims the bitmap under it in this very frame. Feature-detected
    // like `presentFrame`; an ntk window has no such half.
    this.window.prepareFrame?.(this, layoutRan);
    // and a window that draws in its title bar is told where it moves from
    this._syncDragRegions();
    // any node this pass laid out may be what an open popup is anchored to
    // — or what a pointer that has not moved is over now (`flush`)
    if (layoutRan) {
      this._notifyAnchorChange();
      this._hoverRecheck = true;
    }
    // A subtree that only moved and covers its box opaquely is copied where
    // it went, and the frame paints around the copy — or its move is
    // claimed, where it was and where it is (nodes/moveblit.js). Once every
    // other claim of the frame is in: what the copy leaves to paint depends
    // on what else changed around it.
    const moves = layoutRan ? this._rigidMoves : null;
    this._rigidMoves = null;
    if (moves !== null && this._settleRigidMoves(moves, width, height)) {
      layoutMoved = true;
    }
    // after layout (the claims above included), before the damage is taken:
    // a frame that turns out to be a pure scroll blits the surviving band
    // and narrows its claim to the exposed strip
    this._applyScrollBlits(width, height, layoutMoved);
    // …and the next commit's claims name the arrangement this frame leaves
    // behind again, from before whatever scroll comes with them
    this._laidOut = false;
    // The children of a `<glarea>` get panes where they are now: after
    // layout and the scroll's shift, before the damage is taken, so a pane
    // made or resized in this frame is painted in it, whole
    if (this._overlaid.size !== 0 && this._syncOverlays()) {
      this.needsPaint = true;
    }
    if (!this.needsPaint) return false;
    this.needsPaint = false;
    const damage = this._takeDamage(width, height);
    // …and the panes' own, which they paint instead of the window's
    const paneDamage =
      this._overlaid.size !== 0 ? this._takePaneDamage(width, height) : null;
    this._paneDamage = null;
    if (debugPaint === 'full' && !damage && width > 0 && height > 0) {
      // Silent full-window repaints are the perf bug class this renderer
      // actually has (see AGENTS.md); this is what surfaces them. The stack
      // is the invalidate() call that made the frame unbounded, not this
      // flush — flush is always the same place.
      const cause = this._fullRepaintCause;
      console.warn(
        `react-x11: full-window repaint (${width}x${height}) ` +
          `reasons=${this._lastReasons?.join('+') || '(none)'}` +
          (cause ? `\n${cause.stack}` : ''),
      );
    }
    this._fullRepaintCause = null;
    // A retained presenter takes the frame from here: the model half above —
    // animations, layout, absolutize, the scroll offsets — is shared, and
    // what changes per backend is how a frame reaches the screen. The damage
    // list was still taken (its bookkeeping is what keeps the two paths one
    // code) and is simply not consumed; the presenter diffs at the layer.
    if (typeof this.window.presentFrame === 'function') {
      // A presenter whose frame is the ordinary paint walk — a pass per
      // damage rect into a context, the Windows window's — paints through
      // the paint cache as an ntk window does, and says so
      // (`usesPaintCache`). Without it every `<canvas cacheKey>` drew
      // afresh in every pass that reached it, and a shadow, which is only
      // ever baked into the cache (issue #413), was not drawn at all. The
      // retained layer presenter paints nodes onto layers of their own and
      // keeps to itself.
      const cache = this.window.usesPaintCache
        ? (this._paintCache ??= paintCacheFor(this.app))
        : null;
      cache?.beginFrame();
      try {
        // the panes are no presenter's: they paint from their damage either
        // way
        if (this._overlaid.size !== 0) this._paintOverlays(paneDamage);
        this.window.presentFrame(this, damage);
      } finally {
        cache?.endFrame();
      }
      this.app._reactX11Startup?.painted();
      return true;
    }
    if (typeof this.window.getContext !== 'function') return false; // headless mock
    // ntk getContext creates a fresh context (with window-event
    // subscriptions) on every call — cache one per window
    const ctx = (this._ctx ??= this.window.getContext('2d'));
    const frameHook = traceHooks.frame;
    const started = frameHook ? performance.now() : 0;
    if (debugPaint) this._flashTick = (this._flashTick ?? 0) + 1;
    // One pass per damage rect, and a single pass over the whole window when
    // there is no bound. Each pass clips to one rect rather than to all of
    // them at once, which is what keeps ntk's server-side rectangular-clip
    // fast path: a clip path holding several rects is not a rectangle, and
    // falls back to rasterizing a full-surface mask.
    this._paintCache ??= paintCacheFor(this.app);
    this._paintCache?.beginFrame();
    for (const rect of damage ?? [null]) {
      this._paintRegion(ctx, rect, width, height);
    }
    // …and the panes over the surfaces, with their own damage: a claim from
    // a `<glarea>`'s children is theirs to repaint — the window's pass under
    // the surface is one nobody sees — and one from a node that cannot reach
    // them is not. Inside the cache's frame, like a pass.
    if (this._overlaid.size !== 0) this._paintOverlays(paneDamage);
    // after every region: an entry drawn in one damage rect must not be
    // evicted before the next rect of the same frame asks for it
    this._paintCache?.endFrame();
    // The swapchain seam: a backend presenting from a swapchain has to
    // know exactly which pixels each flush touched — several flushes can
    // land between two presents, so reading only the last frame's rects
    // would leave the next buffer it draws into stale where an earlier
    // flush painted. Feature-detected like presentFrame; null means
    // everything.
    this.window.noteFrameDamage?.(damage ?? null);
    if (frameHook) {
      frameHook({
        root: this,
        rects: damage,
        reasons: this._lastReasons,
        start: started,
        end: performance.now(),
        // ntk's `frameLatency`: how long the previous frame took to be
        // answered. On the vertical-blank clock that is time-to-display and
        // reads about a refresh period; on the fence clock it is the server
        // round trip that drained the frame's requests. Client work and
        // server work separate cleanly in a trace only when both are in it —
        // a slow virtualized GPU shows up here, not in `end`.
        landed: this.window.frameLatency,
        // how long the pacer held this frame's claim, ms; 0 when it did not
        waited: this._pacer.pendingWait,
      });
    }
    // A frame that actually painted, which is the moment the app is up
    // (src/startup.js). One property read once the sequence is over — the
    // session clears itself off the app — which is the same bargain the
    // trace hook above makes with the frame loop.
    this.app._reactX11Startup?.painted();
    return true;
  }
}
