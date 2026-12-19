# Accessibility on macOS: an NSAccessibility bridge over a pushed mirror

Design record and requirements for the Cocoa backend's accessibility bridge —
the macOS counterpart of the AT-SPI bridge
([accessibility.md](accessibility.md)) and of the UI Automation provider
([../windows.md](../windows.md) §"Accessibility: UI Automation"). **Built**:
slices 1 to 4 of §14 landed together, in `@windowkit/appkit` 0.41.0
(`src/accessibility.mm`) and the react-x11 release that depends on it
(`src/backend/a11ymirror.js`, `src/cocoa/a11y.js`). Written ahead of the work
so that the decisions that are hard to change later — the threading, the wire
between JS and the bridge, where each translation lives — were made once and
argued once. The sections below are kept as argued; §17 records where the
build departed from them and what it found.

_Checked at react-x11 `2b47f0c` (3.5.0, master, 2026-12-02) and
`@windowkit/appkit` `53b430a` (0.34.1, main). File:line references drift with
the code._

---

## 0. TL;DR

- **Today a Cocoa app is invisible to VoiceOver.** `createRoot()` turns the
  AT-SPI bridge off on Cocoa (`desktop: { a11y: false }`, src/Reconciler.js)
  and puts nothing in its place; Accessibility Inspector shows an empty window.
  Controls are AppKit bezels drawn as _images_ (docs/macos.md §"Native
  controls"), so AppKit has no `NSButton` to describe either. The tree has to
  come from react-x11's own model, as it does on Linux and Windows.
- **A pushed mirror, answered on the main thread.** AppKit asks accessibility
  questions synchronously on the main thread, and the app's JS runs on a
  worker (docs/macos.md §"JS on a worker"). So JS pushes a snapshot diff to the
  bridge, the bridge keeps a tree of `NSAccessibilityElement`s per window, and
  every question is answered from it without waiting on JS. This is the shape
  the Windows backend already has (`src/win32/a11y.js`), and the shape Chromium
  and Flutter use on macOS.
- **One model, one diff, three last-mile translations.** Roles, names, states,
  values and children come from `src/a11y.js` and nowhere else. The walk, the
  diff, the pacing and the action routing that `src/win32/a11y.js` does today
  move into a shared module both native backends drive; what is Cocoa's own is
  the role table (canonical role → `AXRole`/`AXSubrole`) and the verb names.
- **The mirror is mutated only on the main thread**, through the bridge's
  existing command queue (`CALOnUI`), so it needs no lock: AppKit reads it on
  the same thread that writes it, in both threaded and pump mode.
- **Frames are pushed window-relative, in points, and converted to screen
  coordinates when AppKit asks.** A window moving or a display changing costs
  no push.
- **Actions are requests that cross back as events** (`ax-action`), handled
  asynchronously through the same front door a pointer uses
  (architecture/accessibility.md §8). The bridge returns `YES` at once and the
  outcome arrives with the next push.
- **Notifications are derived by the bridge from the diff** (value changed,
  title changed, created, destroyed, layout changed), except focus and
  announcements, which JS sends explicitly because their order relative to the
  update matters.
- **First slice:** the tree, roles, labels, frames, focus, press,
  increment/decrement, announcements, the listening gate, tests against the
  fake bridge, docs. **Later slices:** text navigation (shared with the IME
  work's caret-rect push), tables and outlines, selection, menus as their own
  windows.

## 1. Where it stands

| What                                | Today on Cocoa                                                                                            |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `role`, `aria-*`, `announce()`      | accepted and stored on the node tree, read by nothing                                                     |
| `startA11y(app)`                    | never climbs: `setDesktopIntegration({ a11y: false, globalMenu: false })` is the cocoa default            |
| `CALBackendView` (the content view) | flipped, layer-hosting, no accessibility overrides; AppKit reports an `AXWindow` with no children         |
| the global menu                     | a real `NSMenu` (src/cocoa/globalmenu.js), so **already accessible** — AppKit describes it, nothing to do |
| status item, file panels, alerts    | real AppKit objects, already accessible                                                                   |
| a `<popup>`                         | a `CALBackendPanel` (an `NSPanel` that never becomes key), its contents drawn like the rest               |
| `accessibility-display-changed`     | exists, but it is System Settings › Display (reduce motion), unrelated to the AT tree                     |

The parts of an app AppKit draws itself are fine. Everything React renders is
not.

## 2. Requirements

### Done, for the first slice

1. On the Cocoa backend, `npm run examples:widgets` shows a sensible element
   tree in Accessibility Inspector: roles, labels, frames in screen
   coordinates that line up with what is drawn, and the focused element.
2. VoiceOver reads a `Button`'s label, and VO-Space on it fires `onPress`.
3. A focus change made with Tab is announced by VoiceOver.
4. `announce()` is spoken, and returns `false` when nobody is listening.
5. A `Checkbox`, `Switch`, `Radio`, `Slider` and `Select` read their state
   (checked, value, selected option) and VoiceOver can operate them:
   VO-Space toggles, VO-Shift-Up/Down (increment/decrement) moves a slider.
6. Tests against the Cocoa fake bridge (`test/helpers/cocoa-bridge.js`) cover
   the JS side; a native test in `@windowkit/appkit` covers the element tree
   by calling the `NSAccessibility` methods directly.
7. `docs/macos.md` and `docs/accessibility.md` say what works and what does
   not yet.
8. No cost with nobody listening beyond the AT-SPI and UIA bridges' own (§9),
   and no frame regression with nobody listening in `npm run bench:presenters`.

### Non-goals for the first slice

- Text navigation inside `<textinput>`/`<textarea>`: caret movement, selected
  range, character/word/line reading (§11). A field reads its value and is
  writable as a whole, which is what the UIA provider offers today.
- `AXTable`/`AXOutline` row and column navigation (§12).
- Container selection (`AXSelectedChildren`), relations (`AXTitleUIElement`,
  `aria-labelledby`), `AXShowMenu`, live regions beyond `announce()`.
- A `'cocoa'` backend for `react-x11/test`. The model is asserted through
  `react-x11/test`'s existing queries, which are backend-independent.

## 3. The constraint: who asks, and on which thread

AppKit answers accessibility clients — VoiceOver, Accessibility Inspector,
Voice Control, Switch Control, every app that reads the AX API — from the main
thread. A client's `AXUIElementCopyAttributeValue` arrives as a mach message,
the main run loop services it, and AppKit calls the element's
`accessibilityRole`, `accessibilityChildren`, `accessibilityFrame` and so on
**synchronously**, expecting the answer before it returns. A single VO-Right
is dozens of those reads.

The app's JS is not on that thread:

- **Threaded mode (the default on macOS).** The main thread is parked in
  `[NSApp run]` and the renderer runs on a `worker_threads` Worker
  (threaded.mm, design/macos.md §"JS on a worker"). An answer computed by JS
  would need the main thread to block until the worker reached the question
  — through a React commit, a layout, a paint. Every other main-thread duty
  (input, live resize, menus, the frames the WindowServer is waiting for)
  stops for as long. That is the outcome threaded mode was built to remove.
- **Pump mode** (`REACT_X11_THREADED=0`, a single executable, a test runner).
  JS and AppKit share the main thread, and AX requests are serviced inside
  `pump2()`. Calling into JS from there would be re-entrant: the request
  arrives in the middle of the timer callback that pumps, and the renderer is
  not reentrant at that point.

So the bridge answers from a copy, in both modes, and the copy is the same
code in both. The Windows record argues the same trade from UIA's side and
reaches the same answer (../windows.md §"Accessibility: UI Automation"); the
AT-SPI bridge's "no mirror" decision (accessibility.md §4) holds because
AT-SPI's questions arrive asynchronously on a bus, and that premise is what
is missing here.

### Why the mirror needs no lock

UIA calls its provider on its own threads, so `windows/src/uia.cc` guards its
mirror with a lock. AppKit asks on the main thread, and the bridge already has
a way to run a block there: `CALOnUI` (channel.h) applies queued commands in
order on the main run loop in every mode, including inside menu tracking and
live resize, and inline in pump mode. If `axUpdate` is a `CALOnUI` block, the
mirror is written only on the thread that reads it. A read never sees half an
update, and no client can be blocked behind a writer.

The ordering comes for free: a focus notification queued after an update is
applied after it, so a client that reads the focused element on hearing of it
reads the new state. The Windows bridge has to arrange that by flushing first
(`hooks.focus` in src/win32/a11y.js).

## 4. Alternatives considered

- **Answer from the live tree through a synchronous hop to the worker.**
  Rejected for the reasons in §3. A bounded wait (answer from the mirror if JS
  does not reply within N ms) keeps the cost and adds a second source of
  truth.
- **AccessKit's macOS adapter.** It takes the same pushed tree and answers
  `NSAccessibility` from its own copy, with text ranges included, and its
  Windows adapter was the alternative on record for UIA. It was not taken
  there because its C bindings put Rust into the prebuild pipeline for every
  architecture, and the same reason applies to `@windowkit/appkit`, which is
  Objective-C++ with no other toolchain. It stays the fallback if text ranges
  (§11) turn out to be most of the work; the wire below is close enough to
  AccessKit's `TreeUpdate` that switching later would change the native half,
  not the JS half.
- **Real `NSView` controls.** Bezels are images by design (design/macos.md
  §"Native controls"), and `<box role="button">` has no `NSButton` to borrow.
  Embedding views only for accessibility would mean two layouts kept in step.
- **One `NSAccessibilityElement` per node with every property stored, set on
  every commit.** That is what the push does for the properties that change
  only with a commit. The frame is the exception (§6.3): stored in screen
  coordinates, it would be stale after every window move.

## 5. The split

### 5.1 JS

- **`src/backend/a11ymirror.js` (new, shared).** What `src/win32/a11y.js`
  does today apart from its role table and its verb names: the stable ids, the
  per-window walk over `a11yChildren`, the field-by-field diff against what was
  last sent, the removed-ids bookkeeping, the `A11yPacer`
  (src/a11ypace.js), the urgency rule for the focused element, the listening
  gate, the hook wiring, and the action router. It takes a backend adapter:

  ```js
  {
    snapshotOf(node, id, parentId, childIds, ctx), // the translation
    windowKey(win),           // the native handle the update is addressed to, or null
    update(key, payload),     // uiaUpdate / axUpdate
    focusChanged(key, id),
    announce(key, text, polite) -> boolean,
    active(key) -> boolean,   // a client read this window recently
    listening() -> boolean,   // anybody at all
  }
  ```

  This follows the `src/backend/context2d.js` precedent: one wrapper over two
  native bridges that differ only in their verbs. It is a refactor of
  `src/win32/a11y.js` with no change to win32's wire, landing first and alone,
  so the Windows bridge's tests show that nothing moved before Cocoa depends on
  it.

- **`src/cocoa/a11y.js` (new).** The Cocoa adapter: the role table (§7), the
  snapshot fields (§6.2), the coordinate conversion to points, and
  `startCocoaAccessibility(app)`.

- **`src/cocoa/app.js`.** `app.startAccessibility`, installed the way the
  win32 app installs it (deferred import, so a process with no client never
  loads the module), and two routes: `ax-action` → `this._a11y?.action(ev)`,
  `ax-wanted` → `this._a11y?.wanted(ev)`. A window's handle becoming real (the
  `window-created` route in threaded mode) calls `this._a11y?.windowReady(wnd)`,
  as `src/win32/window.js` does, because the tree commits before the
  `NSWindow` exists.

- **`src/Reconciler.js`.** The cocoa default becomes
  `{ globalMenu: false }`, with `a11y` left on. The switches stay as they are
  and keep their priority: `desktop: { a11y: false }`, `REACT_X11_A11Y=0`,
  `NO_AT_BRIDGE=1` (which `react-x11/test` sets, so a test run on a Mac does
  not register with a running VoiceOver).

### 5.2 Native (`@windowkit/appkit`)

A new `src/accessibility.mm`, mechanism only:

- `CALAXElement : NSAccessibilityElement`, one per mirrored node, holding its
  id, a weak pointer to its window's mirror, and the last pushed fields.
- A per-window `CALAXMirror` (an associated object on the `NSWindow`, like the
  delegate): `id → CALAXElement`, the root's child ids, the focused id, the
  last-read timestamp.
- Overrides on `CALBackendView`: `accessibilityChildren`,
  `accessibilityHitTest:`, `accessibilityFocusedUIElement`, and
  `isAccessibilityElement` → `NO`. The view is ignored, so its children are the
  window's children in the tree a client sees. The `<window>` node is
  represented by the `NSWindow` AppKit already exposes, not by an element of
  its own.
- Verbs and events (§6).
- Published state for the listening gate (§9), under the lock the existing
  published state already uses (`PubWindow`).

## 6. The wire

### 6.1 Verbs (JS → bridge), all applied through `CALOnUI`

| Verb                                            | What it does                                                                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `axUpdate(window, { focused, nodes, removed })` | upsert `nodes`, drop `removed`, set the window's top-level children (the `<window>` node's own snapshot) and focused id; post the derived notifications (§8) |
| `axFocusChanged(window, id)`                    | post `NSAccessibilityFocusedUIElementChangedNotification` on that element (on the window when `id` is 0)                                                     |
| `axAnnounce(window, text, priority)`            | post `NSAccessibilityAnnouncementRequestedNotification` on `NSApp` with `NSAccessibilityPriorityHigh` (assertive) or `…Medium` (polite)                      |
| `axActive(window) → boolean`                    | read from published state, no hop: a client read this window's mirror in the last few seconds                                                                |
| `axListening() → boolean`                       | read from published state: `NSWorkspace.isVoiceOverEnabled`, kept current by key-value observation, or any window read in the last few seconds               |
| `axClear(window)`                               | drop the mirror and post `NSAccessibilityUIElementDestroyedNotification` for each element; also done by the bridge itself when a window closes               |

`window` is the window handle the rest of the bridge's verbs take (a number in
pump mode, a `CALHandle` on a worker). Arguments are parsed into plain C++
structs on the calling thread and captured by value in the block, as every
other `CALOnUI` verb does; no `napi_value` crosses.

### 6.2 One node in an update

```js
{
  id, parent, children,           // uint32; parent 0 = the window
  window,                         // the handle whose coordinates x/y are in (§10)
  role, subrole,                  // 'AXButton', 'AXSwitch' — strings, from the table in §7
  roleDescription,                // only where the table gives one (a tab, a switch)
  label,                          // a11yName → accessibilityLabel
  help,                           // a11yDescription → accessibilityHelp
  value,                          // null | number | string (§7.2)
  min, max,                       // for a range
  enabled, focused, focusable, selected, expanded,   // expanded: null when not expandable
  ignored,                        // an unlabelled filler with no actions (§7.3)
  actions,                        // bitmask: press, increment, decrement, setValue, focus
  x, y, width, height,            // points, relative to the window's content top-left
}
```

Every field is a translation of something `src/a11y.js` already computes
(`atspiRoleOf`, `a11yName`, `a11yDescription`, `a11yStates`, `a11yValue`,
`a11yActivatable`, `isNativeTextControl`), never a second opinion. A masked
field's value is its mask, as `textStateOf` reads it on Linux.

### 6.3 Frames

`node.abs` is in device pixels (the Cocoa window multiplies every style
length by the window's scale; `_routeButton` multiplies event coordinates by
the same number on the way in). The snapshot divides by the window's scale, so
the bridge receives points, top-left, relative to the content view. The view
is flipped, so that is its own coordinate space.

`CALAXElement` overrides `accessibilityFrame` and computes the screen rect
**when asked**:
`[window convertRectToScreen:[view convertRect:r toView:nil]]`. AppKit's
screen coordinates are bottom-left with y going up, and that conversion
produces them. A window moved by the user, dragged to another display or
resized live therefore needs no push. Only a node that moved inside its
window does, and that comes with the commit that moved it.

`accessibilityFrameInParentSpace` would push the conversion onto AppKit, but
it would also tie every frame to its accessibility parent's frame, and a
`<popup>`'s accessibility parent is not in the same window as the popup
(§10).

### 6.4 Events (bridge → JS), through `CALEmit`

| Event       | Fields                             | When                                                                                                                |
| ----------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ax-action` | `handle`, `id`, `action`, `value?` | `accessibilityPerformPress`, `…Increment`, `…Decrement`, `setAccessibilityValue:`, `setAccessibilityFocused:YES`    |
| `ax-wanted` | `handle`                           | the first read of a window whose mirror was last read before the quiet threshold, at most once per quiet spell (§9) |

The `accessibilityPerform…` methods return `YES` immediately. The action is a
request, and whether it did anything is the tree's decision, made on the
worker. VoiceOver re-reads the element when the derived notifications from the
next push say it changed (§8).

## 7. Roles

### 7.1 The table

The canonical role is the AT-SPI number `atspiRoleOf` returns, because that is
the one the model already settles every awkward case for. Cocoa's table maps
it to an `AXRole` and, where needed, an `AXSubrole`. Where Chromium (on
macOS) has already chosen a mapping, it is taken, so VoiceOver hears a
react-x11 app the way it hears a web page with the same ARIA.

| ARIA / widget                     | AT-SPI role                  | AXRole                                     | AXSubrole                                                         | value                                                |
| --------------------------------- | ---------------------------- | ------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------- |
| `button`, `Button`                | `BUTTON`                     | `AXButton`                                 |                                                                   |                                                      |
| toggle button (`aria-pressed`)    | `TOGGLE_BUTTON`              | `AXCheckBox`                               | `AXToggle`                                                        | 0 / 1                                                |
| `checkbox`, `Checkbox`            | `CHECK_BOX`                  | `AXCheckBox`                               |                                                                   | 0 / 1 / 2 (mixed)                                    |
| `switch`, `Switch`                | `SWITCH`                     | `AXCheckBox`                               | `AXSwitch`                                                        | 0 / 1                                                |
| `radio`, `Radio`                  | `RADIO_BUTTON`               | `AXRadioButton`                            |                                                                   | 0 / 1                                                |
| `slider`, `Slider`                | `SLIDER`                     | `AXSlider`                                 |                                                                   | now, with min/max; valuetext as `AXValueDescription` |
| `progressbar`                     | `PROGRESS_BAR`               | `AXProgressIndicator`                      |                                                                   | now, with min/max                                    |
| `spinbutton`                      | `SPIN_BUTTON`                | `AXIncrementor`                            |                                                                   | now                                                  |
| `combobox`, `Select`              | `COMBO_BOX`                  | `AXPopUpButton`                            |                                                                   | the selected option's text                           |
| `textbox`, `<textinput>`          | `ENTRY` / `TEXT`             | `AXTextField`                              |                                                                   | the text                                             |
| password                          | `PASSWORD_TEXT`              | `AXTextField`                              | `AXSecureTextField`                                               | the mask                                             |
| `<textarea>`                      | `TEXT` (multi-line)          | `AXTextArea`                               |                                                                   | the text                                             |
| `<text>`, label, paragraph        | `LABEL`/`STATIC`/`PARAGRAPH` | `AXStaticText`                             |                                                                   | **the text** (§7.2)                                  |
| `heading`                         | `HEADING`                    | `AXHeading`                                |                                                                   | the level                                            |
| `link`                            | `LINK`                       | `AXLink`                                   |                                                                   |                                                      |
| `img`, `<image>`, icon            | `IMAGE`/`ICON`               | `AXImage`                                  |                                                                   |                                                      |
| `<canvas>` with a label           | `CANVAS`                     | `AXImage`                                  |                                                                   |                                                      |
| `list` / `listbox`                | `LIST` / `LIST_BOX`          | `AXList`                                   |                                                                   |                                                      |
| `listitem` / `option`             | `LIST_ITEM`                  | `AXGroup` / `AXStaticText`                 |                                                                   | selected via `AXSelected`                            |
| `menubar`, `MenuBar`              | `MENU_BAR`                   | `AXMenuBar`                                |                                                                   |                                                      |
| `menu`                            | `MENU`/`POPUP_MENU`          | `AXMenu`                                   |                                                                   |                                                      |
| `menuitem` (+ checkbox/radio)     | `MENU_ITEM`…                 | `AXMenuItem`                               |                                                                   | mark char for checked items                          |
| `tablist`, `Tabs`                 | `PAGE_TAB_LIST`              | `AXTabGroup`                               |                                                                   |                                                      |
| `tab`                             | `PAGE_TAB`                   | `AXRadioButton`                            | `AXTabButton`                                                     | 0 / 1 (selected)                                     |
| `tabpanel`                        | `SCROLL_PANE`/`PANEL`        | `AXGroup`                                  | `AXTabPanel`                                                      |                                                      |
| `toolbar`                         | `TOOL_BAR`                   | `AXToolbar`                                |                                                                   |                                                      |
| scroll box (`overflow: 'scroll'`) | `SCROLL_PANE`                | `AXScrollArea`                             |                                                                   |                                                      |
| `SplitPane`                       | `SPLIT_PANE`                 | `AXSplitGroup`                             |                                                                   |                                                      |
| `separator`                       | `SEPARATOR`                  | `AXSplitter`                               |                                                                   |                                                      |
| `dialog`                          | `DIALOG`                     | `AXGroup`                                  | `AXApplicationDialog`                                             |                                                      |
| `alert`                           | `ALERT`                      | `AXGroup`                                  | `AXApplicationAlert`                                              |                                                      |
| `status`, `log`, `timer`          | …                            | `AXGroup`                                  | `AXApplicationStatus` / `AXApplicationLog` / `AXApplicationTimer` |                                                      |
| `table`, `grid`                   | `TABLE`                      | `AXTable` (slice 3; `AXGroup` until then)  |                                                                   |                                                      |
| `tree`, `Tree`                    | `TREE`                       | `AXOutline` (slice 3; `AXList` until then) |                                                                   |                                                      |
| `group`, `region`, landmarks      | `PANEL`/`LANDMARK`/…         | `AXGroup`                                  | `AXLandmark…` for landmarks                                       |                                                      |
| anything else, `<box>`            | `FILLER`/`PANEL`             | `AXGroup`                                  |                                                                   |                                                      |

The table lives in JS, as the UIA one does, so a role is added with a JS
change and a line in the test that checks it against `KNOWN_ROLES`. The bridge
takes the strings as given. `AXHeading` and the `AXApplication…` subroles have
no AppKit constants; they are the strings WebKit and Chromium send, and
VoiceOver knows them from the web.

### 7.2 Static text is a value, not a label

VoiceOver reads an `AXStaticText` element's `AXValue`, not its
`accessibilityLabel`. A `<text>` whose content went into the label is read as
an empty element. So for `AXStaticText` the snapshot puts the text in `value`
and leaves `label` empty, unless an `aria-label` overrides the content. In
that case the label carries the `aria-label` and the value still carries the
text, which is what Chromium does. This is the one place where the macOS
translation is more than a table lookup, and the test pins it.

### 7.3 Ignored elements

A tree of every `<box>` is noisy: VoiceOver stops on every `AXGroup` it meets
("group, 3 items"). AppKit's own answer is `isAccessibilityElement = NO`,
which removes the element from the tree a client sees and promotes its
children to its parent. The snapshot marks a node `ignored` when it is a
filler or panel role with no name, no description, no actions and not
focusable. Those are the nodes UIA reads as a silent Group and AT-SPI as a
FILLER, so all three platforms keep the boring parts of the tree boring. The
mirror keeps the ignored element, so ids and parents do not change shape
between pushes; only `accessibilityChildren` skips over it, as AppKit does for
views.

## 8. Notifications

The bridge posts these itself while applying an `axUpdate`, by comparing each
upserted node with its previous fields:

| Change                     | Posted                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| a node is new              | `NSAccessibilityCreatedNotification`                                                                                                  |
| a node is in `removed`     | `NSAccessibilityUIElementDestroyedNotification`, then dropped                                                                         |
| `value` changed            | `NSAccessibilityValueChangedNotification`                                                                                             |
| `label` changed            | `NSAccessibilityTitleChangedNotification`                                                                                             |
| `selected` changed         | `NSAccessibilitySelectedChildrenChangedNotification` on the parent                                                                    |
| `expanded` changed         | `NSAccessibilityRowExpandedNotification` / `…RowCollapsedNotification`                                                                |
| children or frames changed | one `NSAccessibilityLayoutChangedNotification` per update, on the window, with the changed elements in `NSAccessibilityUIElementsKey` |

Deriving them on the native side means JS sends one thing per push, and a
notification can never be posted for a state the mirror does not hold yet.
Focus and announcements are the exceptions, sent as verbs, because JS decides
them and they must follow the update that carries their state (§3).

Pacing (src/a11ypace.js) applies before anything crosses, so a stream of
value changes produces one notification per pacing interval and the last one
carries the last value. That is the behaviour docs/accessibility.md §"How
often the bridge speaks" already promises for both other bridges.

## 9. Focus, and who is listening

- **Keyboard focus → VoiceOver.** `hooks.focus` pushes at once (not paced),
  then `axFocusChanged`. The window must be the key window for VoiceOver to
  follow. A `<popup>` is a panel that never becomes key, which is §10's
  problem.
- **VoiceOver → keyboard focus.** With "VoiceOver cursor follows keyboard
  focus" on (the default), VO moves the keyboard focus by calling
  `setAccessibilityFocused:YES`. That arrives as `ax-action` `focus` and goes
  to `focusManager.focus(node, 'script')`, the same call the Windows bridge
  makes.
- **The focused element answer.** `accessibilityFocusedUIElement` on the view
  returns the element for the mirror's focused id, or the window when there is
  none.

**The listening gate.** Pushing a mirror nobody reads costs a walk and a diff
per commit, and the Windows bridge gates on whether a client read the window
recently (`uiaActive`). macOS has the same signal and a clearer global one:

1. **Every window is pushed once, regardless.** A client's first read arrives
   before anything in the process knows a client exists, and it must find a
   tree.
2. After that, a window is pushed when `axActive(window)` holds (a read of its
   mirror in the last few seconds) or `axListening()` holds (VoiceOver is
   running).
3. A read of a window whose mirror has gone stale emits `ax-wanted`, and JS
   pushes at once (`flush({ force: true })`), followed by a layout-changed
   notification. The first read after a quiet spell is answered from the old
   mirror, and the client re-reads after the notification.
4. `announce()` while `axListening()` is false returns `false` without posting,
   as it does with no bridge.

Accessibility Inspector and Voice Control are not VoiceOver, so item 2's
per-window read is what keeps them current. `REACT_X11_A11Y=1` makes the
bridge say when it goes quiet and when it wakes, as on Linux.

## 10. Popups and menus

A `<popup>` is a `CALBackendPanel` of its own, but in the node tree it is a
child of whatever rendered it, so `a11yChildren` walks it as part of its
owner's toplevel. Two consequences:

- **Coordinates.** A popup's nodes have `abs` relative to the popup window.
  Every snapshot carries `window`, the handle of the nearest window node, and
  the bridge converts each frame through that window (§6.3). That alone makes
  frames and hit testing right.
- **Placement in the tree.** AppKit shows each `NSWindow` as an `AXWindow`
  child of the application, and VoiceOver expects a menu to be an `AXMenu`
  presented on its own and announced when it opens, not a subtree inside the
  window that opened it. **Proposed:** a popup's subtree is parented on the
  popup's own panel (the panel's view returns it from
  `accessibilityChildren`) and omitted from the owner's children. A menu popup
  posts the menu-opened notification (`AXMenuOpened`, HIServices' string; no
  AppKit constant) when it is shown. The panel never becomes key, so the
  VoiceOver cursor gets into it only through focus following. Needs
  verification against a running VoiceOver before it is final (§15, question
  2). **Built as proposed** (§17).

## 11. Text (slice 2)

What VoiceOver needs to read and navigate a text field is a set of attributes
and parameterized attributes: `AXNumberOfCharacters`, `AXSelectedTextRange`,
`AXSelectedText`, `AXVisibleCharacterRange`, `AXInsertionPointLineNumber`,
and `AXStringForRange`, `AXLineForIndex`, `AXRangeForLine`,
`AXBoundsForRange`. Everything except the bounds comes from the text and the
selection, which `textStateOf`/`customTextState` (src/a11y.js) already give
for the built-in controls and for registered editors (#257). The text and
selection go in the snapshot of the **focused** text control only, as UIA's
Value does today.

`AXBoundsForRange` is the hard one: a rect for an arbitrary range, asked
synchronously, and only the worker knows where the glyphs are. The proposal
is to push, for the focused control, its line boxes and the caret rect, and
to answer bounds by intersecting the range with the pushed lines (one rect per
line). Those are the same facts `NSTextInputClient`'s
`firstRectForCharacterRange:` needs to place an input method's candidate
window. design/macos.md already says the IME and accessibility take the same
shape. The two should share one push (`textGeometry`), built once, so the
second of the two to land costs nothing on the JS side.

## 12. Tables, trees, selection (slice 3)

`AXTable`/`AXOutline` want `AXRows`, `AXColumns`, `AXVisibleRows`,
`AXSelectedRows`, a row's `AXIndex` and `AXDisclosureLevel`, and they want
them consistent with the children. They come from `aria-rowindex`,
`aria-level`, `aria-setsize`/`posinset` and `aria-selected`, which the model
already reads for AT-SPI's attributes. The limitation the AT-SPI bridge
documents carries over: only rendered rows exist (a virtualized table
reports its window of rows, with `aria-rowcount` as the total).

## 13. Testing

**JS, headless, on any OS.** `test/helpers/cocoa-bridge.js` grows the verbs:
`axUpdate`, `axFocusChanged`, `axAnnounce` recorded in `calls`; `axActive` and
`axListening` answering from switches the test sets; `emit({ type:
'ax-action', … })` driving actions. Tests (`test/cocoa-a11y.test.js`):

- the widgets panel's tree: roles, subroles, labels, values, `ignored` (a
  snapshot of the role/label/value triples, not of ids);
- frames in points at scale 2 and 1, and a popup's frames in its own window;
- static text carries its text in `value` (§7.2);
- focus: an update that carries the new focused state is sent **before**
  `axFocusChanged`;
- `ax-action` `press` fires `onPress` through the full press gesture
  (`Select` opens on it); `increment` reaches `onAccessibilityAction`; `focus`
  moves keyboard focus; a stale id is ignored;
- removed ids on unmount, per window;
- pacing and the listening gate: one push per interval, the first push always,
  `ax-wanted` forcing one;
- the role table against `KNOWN_ROLES`: every role an app can write maps to
  something other than a bare `AXGroup` unless that is the intended mapping.

Plus the shared module's own tests, run against both adapters. The Windows
bridge's existing tests (`test/win32/`) are the check that the extraction
moved nothing.

**Native, in `@windowkit/appkit`.** `test/accessibility.js`: create a window,
`axUpdate` a small tree, then call the `NSAccessibility` methods directly on
the content view and the elements (`accessibilityChildren`,
`accessibilityRole`, `accessibilityFrame`, `accessibilityHitTest:`,
`accessibilityFocusedUIElement`, `accessibilityPerformPress`), check the
`ax-action` event, and run the same in threaded mode (`test/threaded-*.js` is
the pattern). In-process calls need no Accessibility permission, so it runs in
CI.

**By hand, on a Mac.** Accessibility Inspector (Xcode › Open Developer Tool)
pointed at the `node` process: the hierarchy, each element's frame overlay
on the window, and the notifications pane. VoiceOver (⌘F5): VO-Right
through the widgets tab, VO-Space on a button, Tab between controls. A
scripted check without either: `npm run a11y:probe` on darwin walking the
process through System Events (JXA,
`Application('System Events').processes.byName('node').windows[0].entireContents()`),
which needs the terminal to hold the Accessibility permission. The point is
the same as the Linux probe: point it at a native app and at yours, and
compare the shapes.

## 14. Slices and exit criteria

1. **Extract the shared mirror** from `src/win32/a11y.js` into
   `src/backend/a11ymirror.js`. No behaviour change; win32 tests green.
2. **Slice 1, both repos.** appkit: `accessibility.mm` with the verbs, the
   element class, the view overrides, the derived notifications, the published
   listening state, the native test; a minor release. react-x11:
   `src/cocoa/a11y.js`, the routes, the Reconciler default, the fake bridge
   and tests, the `onAccessibilityAction` vocabulary growing `increment` and
   `decrement` (`.d.ts`, the type test, docs/accessibility.md §"AT-driven
   controls", `Slider` wired to its keyboard step). _Exit: §2's done list,
   verified with Accessibility Inspector and VoiceOver on the widgets example,
   recorded here as "Measured:" notes._
3. **Slice 2: text** (§11), together with or right after `NSTextInputClient`.
   _Exit: VoiceOver reads by character, word and line in a `<textinput>` and a
   `<textarea>`, and the caret moves are announced._
4. **Slice 3: tables, outlines, selection, relations** (§12). _Exit: the tasks
   example's list and a `Table` read with row and column positions._
5. **Slice 4: popups as their own windows, menus announced, live regions.**
   _Exit: a `Select`'s menu and a `ContextMenu` read the way an `NSMenu` does._

Each slice updates docs/macos.md §"Not supported yet" and the per-backend
note in docs/accessibility.md in the same PR.

## 15. Open questions

1. **Extract first, or copy and converge later?** The record proposes the
   extraction (§5.1) because the alternative is the second copy of the walk
   that AGENTS.md warns about. It costs a PR on the Windows bridge before any
   Cocoa code lands.
2. **Popups in their own `AXWindow`, or inside their owner?** Proposed: their
   own, which matches how macOS presents menus. Decide after VoiceOver has
   been tried with both.
3. **`increment`/`decrement` as new `onAccessibilityAction` actions,** rather
   than the bridge guessing a step from min/max. The app knows its step, and a
   guessed tenth of the range would fight a quantized slider. The cost is that
   a hand-built slider handling only `setValue` does not respond to
   VO-Shift-Up until it handles the two new actions. (The win32 bridge's
   `range:` path calls `onValueChange`/`onChange` rather than the documented
   `onAccessibilityAction`; worth bringing into line with the same change.)
4. **The quiet threshold for `axActive`**: the UIA provider's few seconds is
   the starting point; measure what Accessibility Inspector's polling does to
   it.

## 16. Sources

- Apple: `NSAccessibilityElement`, the `NSAccessibility` protocol, the
  role/subrole/notification constants in `NSAccessibilityConstants.h`, and
  "Accessibility Programming Guide for OS X" (custom elements, ignored
  elements, frames in screen coordinates).
- Chromium's macOS mapping, `ui/accessibility/platform/ax_platform_node_cocoa.mm`
  (the ARIA → `AXRole`/`AXSubrole` table §7 borrows from).
- Flutter's macOS embedder, `AccessibilityBridgeMac` and
  `FlutterPlatformNodeDelegateMac`: a tree pushed from another thread, served
  by `NSAccessibilityElement`s on the main thread.
- AccessKit's macOS adapter (`accesskit_macos`): the same design behind a
  Rust API.
- In this repo: architecture/accessibility.md (the model and the AT-SPI
  bridge), ../windows.md §"Accessibility: UI Automation" and
  `src/win32/a11y.js` (the mirror this follows), ../macos.md §"JS on a worker"
  and `@windowkit/appkit`'s `channel.h`/`threaded.mm` (the command queue and
  event channel the wire rides on).

## 17. As built

What the build changed or found, against the sections above.

- **One PR, four slices.** The text, table and popup work reused the slice-1
  wire with a few more fields each, so splitting them would only have
  shipped a VoiceOver that read a field's value but could not move in it.
  Live regions stay out: `announce()` is the explicit form, as on the other
  two bridges.
- **The mirror** (§5.1) is `A11yMirror` with an adapter per backend:
  `snapshotOf`, `surfaceOf`, `update`, `focusChanged`, `announce`, `active`,
  `listening`, `action`. The win32 bridge became an adapter with its wire
  unchanged and its 141 tests unchanged. A popup is a surface of its own with
  its own removed-id bookkeeping (`ownsSurface`), which is what §10 needed.
- **Who is listening** (§9). The gate is `axActive(win) || axListening()`,
  not `axActive` alone: VoiceOver reads the focused element when focus moves
  and not between keystrokes, so a gate on reads alone held the caret moves
  VoiceOver was about to ask about. `axListening` is true while
  `NSWorkspace.voiceOverEnabled` is (observed by KVO) or anything read in the
  last 5 s, the threshold UIA's provider uses (§15, question 4). Inspector's
  polling keeps it awake while it is open, as intended.
- **Text** (§11). For the focused field the push carries the selection in
  UTF-16 and its laid-out lines: start, length and box, plus per-character
  x stops up to 20,000 characters. `AXBoundsForRange` intersects those.
  `textGeometry` shared with `NSTextInputClient` did not happen, because the
  IME does not exist yet. The lines are the shape it needs, and the IME work
  should reuse `textLines` in src/cocoa/a11y.js rather than build a second
  push. Writes (`setSelection`, `replaceText`) go through `a11ySetTextSelection`
  and `a11yEditText` in src/a11y.js, moved there from the AT-SPI bridge so the
  two cannot drift. Edits and selection moves carry the private `userInfo`
  keys WebKit and Chromium post (`AXTextStateChangeType`, `AXTextEditType`,
  `AXTextSelectionDirection`/`Granularity`), without which VoiceOver reads a
  changed field from the start rather than the character typed.
- **Tables** (§12). `rowIndex`, `columnIndex` and `level` are counted in walk
  order on the JS side. Columns are synthesized natively (`CALAXColumn`), one
  per column index seen, holding that column's cells.
- **Tests in-process need their own dispatch.** `NSAccessibilityElement` has
  no legacy `accessibilityAttributeValue:`, so in-process there is no way to
  ask "AXValue" the way an AT does. The appkit test hooks (`axRead`, `axNames`,
  `axPerform`, `axSet`, `axHitTest`, `axFocused`) map attribute names to the
  protocol's selectors, honour `isAccessibilitySelectorAllowed:` the way
  AppKit's own dispatch does, and call through `NSInvocation`. That checks the
  answers an AT gets, not just the methods' return values. The hooks go
  through `CALAnswer`, so the same test runs on a worker.
- **Actions on the JS side** are one `act()` per verb: press runs the full
  press gesture, increment and decrement go to `onAccessibilityAction`, and
  set value writes text or calls the handler with a number. Two actions in
  one turn both see the props from before either one committed. VoiceOver
  sends one per keypress, so this only matters to a test, which has to
  settle between them.
- **Nobody listening costs nothing; a focused stream is floored.** Measured
  on the widget gallery plus a label re-rendering every commit, through the
  fake bridge with the hooks installed for real:
  - With nobody listening, the gate skipped every push after the first, yet a
    commit still cost 1.73 ms against 1.57 ms with no bridge. `propsChanged`
    fires for every host node React re-applies props to, and each call
    climbed to its toplevel and checked focus. So the mirror now goes
    dormant once every window has its first push and a flush finds nobody to
    tell (`_sleep`). It takes the per-node hooks off, and the first push
    after waking walks every window. The cost went to 1.39 ms against 1.40.
  - A change to the focused element skipped the pacer entirely. A focused
    field rewritten every 10 ms with a listener was 55 walks and 55 pushes
    in 600 ms. `URGENT_A11Y_INTERVAL` (100 ms, in src/a11ypace.js, shared
    with the AT-SPI bridge) floors that path, and it is now 6-7 walks: the
    first change at once, then ten a second.
  - Unfocused, a 100 Hz commit stream was already 1-2 pushes in 600 ms with
    a listener, and none without.
- **A control's content is presentational.** The first build mirrored a
  button's label and a slider's canvas as children, as the AT-SPI tree has
  them. Accessibility Inspector's point inspection then landed on "Press me,
  text" over the button and on an unlabelled image over the slider, which is
  where VoiceOver's mouse-following cursor and Voice Control would land too.
  `shownChildren` (src/cocoa/a11y.js) prunes below buttons, checkboxes,
  radios, sliders, progress and level indicators, pop-up buttons, menu items
  and text fields, the way AppKit's own controls have no children and
  Chromium prunes ARIA's presentational children. The mirror's `childrenOf`
  hook keeps looking below a pruned control for a popup, which is where a
  `Select` keeps its menu. The widgets panel went from 89 nodes to 59.
- **AXPick** is advertised on menu items only. An `NSButton` offers press
  alone, and Inspector listed "pick" beside "press" on every button.
- **Measured, 2026-12-19,** on macOS 15.6 with appkit at this branch and the
  widgets example in an ad-hoc-signed bundle (so it is an app to Inspector
  and to other clients), read and driven from outside the process:
  - Inspector's point inspection reads "Press me, button", "Volume, 40%,
    slider" (increment and decrement offered), "Download, progress
    indicator" and "Type here…, text field". The window's children are the
    mirror's elements (`CALAXElement`), parented on the window.
  - AXPress from another process pressed a button (the counter went 0× →
    2×), chose a radio button and turned the switch on. Setting
    `AXSelectedText` on the field wrote "héllo 😀 world" into it,
    surrogate pair included.
  - **VoiceOver, by ear,** on appkit 0.41.0 and the widgets example run
    unbundled: navigating, reading and operating the controls worked. The
    bridge's trace shows the dormant path doing its job: one push at start,
    dormant, woken by VoiceOver turning on, then 29 pushes of one or two
    nodes as the cursor moved and controls changed. No word-for-word
    transcript was kept.
