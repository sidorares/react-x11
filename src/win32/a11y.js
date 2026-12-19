// The accessibility bridge for Windows: the same tree, pushed to UI
// Automation.
//
// The walk, the diff, the pacing and the listening gate are shared with the
// Cocoa bridge (`src/backend/a11ymirror.js`, which says why the native
// backends push instead of answering). What is Windows' own is here: the
// last translation, from the one canonical role to UIA's control type, the
// fields `windows/src/uia.cc` takes, and what UIA's patterns ask for when a
// client drives a control.
import {
  ATSPI_ROLE,
  ATSPI_STATE,
  a11yDescription,
  a11yName,
  a11yStates,
  a11yValue,
  a11yActivatable,
  atspiRoleOf,
  isNativeTextControl,
} from '../a11y.js';
import { synthesizeClick } from '../events.js';
import { A11yMirror } from '../backend/a11ymirror.js';

// --------------------------------------------------------------------------
// The one translation that is Windows' own
// --------------------------------------------------------------------------

/**
 * UIA's control type ids. Spelled out rather than imported because the bridge
 * is the only thing that needs them and a table of forty numbers is easier to
 * check against Microsoft's list when it is one table.
 */
const UIA = Object.freeze({
  Button: 50000,
  Calendar: 50001,
  CheckBox: 50002,
  ComboBox: 50003,
  Edit: 50004,
  Hyperlink: 50005,
  Image: 50006,
  ListItem: 50007,
  List: 50008,
  Menu: 50009,
  MenuBar: 50010,
  MenuItem: 50011,
  ProgressBar: 50012,
  RadioButton: 50013,
  ScrollBar: 50014,
  Slider: 50015,
  Spinner: 50016,
  StatusBar: 50017,
  Tab: 50018,
  TabItem: 50019,
  Text: 50020,
  ToolBar: 50021,
  ToolTip: 50022,
  Tree: 50023,
  TreeItem: 50024,
  Custom: 50025,
  Group: 50026,
  Thumb: 50027,
  DataGrid: 50028,
  DataItem: 50029,
  Document: 50030,
  SplitButton: 50031,
  Window: 50032,
  Pane: 50033,
  Header: 50034,
  HeaderItem: 50035,
  Table: 50036,
  TitleBar: 50037,
  Separator: 50038,
});

/**
 * AT-SPI role → UIA control type.
 *
 * The AT-SPI number is the tree's *one* canonical role (`atspiRoleOf`), so
 * this is the whole of what Windows adds. Two rules decide the awkward cases:
 *
 *   - **Group, not Pane, for a container.** A UIA Pane is a top-level region
 *     of a window (a document pane, a preview pane); a `<box>` is not one,
 *     and Narrator announces panes.
 *   - **Text, not Edit, for a label.** UIA's Edit *means editable*; a
 *     read-only `<text>` announced as an edit field is one a screen reader
 *     offers to type into.
 *
 * Anything missing falls to Group, which is a container a screen reader steps
 * through silently — the same behaviour AT-SPI's FILLER gets, and the reason
 * an unlabelled tree is boring here rather than noisy.
 */
const ROLE_TO_UIA = new Map([
  [ATSPI_ROLE.ALERT, UIA.Pane],
  [ATSPI_ROLE.CANVAS, UIA.Image],
  [ATSPI_ROLE.CHECK_BOX, UIA.CheckBox],
  [ATSPI_ROLE.CHECK_MENU_ITEM, UIA.MenuItem],
  [ATSPI_ROLE.COLUMN_HEADER, UIA.HeaderItem],
  [ATSPI_ROLE.COMBO_BOX, UIA.ComboBox],
  [ATSPI_ROLE.DIAL, UIA.Slider],
  [ATSPI_ROLE.DIALOG, UIA.Window],
  [ATSPI_ROLE.DRAWING_AREA, UIA.Image],
  [ATSPI_ROLE.FILLER, UIA.Group],
  [ATSPI_ROLE.FRAME, UIA.Window],
  [ATSPI_ROLE.ICON, UIA.Image],
  [ATSPI_ROLE.IMAGE, UIA.Image],
  [ATSPI_ROLE.LABEL, UIA.Text],
  [ATSPI_ROLE.LIST, UIA.List],
  [ATSPI_ROLE.LIST_BOX, UIA.List],
  [ATSPI_ROLE.LIST_ITEM, UIA.ListItem],
  [ATSPI_ROLE.MENU, UIA.Menu],
  [ATSPI_ROLE.MENU_BAR, UIA.MenuBar],
  [ATSPI_ROLE.MENU_ITEM, UIA.MenuItem],
  [ATSPI_ROLE.PAGE_TAB, UIA.TabItem],
  [ATSPI_ROLE.PAGE_TAB_LIST, UIA.Tab],
  [ATSPI_ROLE.PANEL, UIA.Group],
  [ATSPI_ROLE.PASSWORD_TEXT, UIA.Edit],
  [ATSPI_ROLE.POPUP_MENU, UIA.Menu],
  [ATSPI_ROLE.PROGRESS_BAR, UIA.ProgressBar],
  [ATSPI_ROLE.BUTTON, UIA.Button],
  [ATSPI_ROLE.RADIO_BUTTON, UIA.RadioButton],
  [ATSPI_ROLE.RADIO_MENU_ITEM, UIA.MenuItem],
  [ATSPI_ROLE.ROW_HEADER, UIA.HeaderItem],
  [ATSPI_ROLE.SCROLL_BAR, UIA.ScrollBar],
  [ATSPI_ROLE.SCROLL_PANE, UIA.Pane],
  [ATSPI_ROLE.SEPARATOR, UIA.Separator],
  [ATSPI_ROLE.SLIDER, UIA.Slider],
  [ATSPI_ROLE.SPIN_BUTTON, UIA.Spinner],
  [ATSPI_ROLE.SPLIT_PANE, UIA.Pane],
  [ATSPI_ROLE.STATUS_BAR, UIA.StatusBar],
  [ATSPI_ROLE.TABLE, UIA.Table],
  [ATSPI_ROLE.TABLE_CELL, UIA.DataItem],
  [ATSPI_ROLE.TABLE_COLUMN_HEADER, UIA.HeaderItem],
  [ATSPI_ROLE.TABLE_ROW, UIA.DataItem],
  [ATSPI_ROLE.TABLE_ROW_HEADER, UIA.HeaderItem],
  [ATSPI_ROLE.TEXT, UIA.Edit],
  [ATSPI_ROLE.TOGGLE_BUTTON, UIA.Button],
  [ATSPI_ROLE.TOOL_BAR, UIA.ToolBar],
  [ATSPI_ROLE.TOOL_TIP, UIA.ToolTip],
  [ATSPI_ROLE.TREE, UIA.Tree],
  [ATSPI_ROLE.TREE_ITEM, UIA.TreeItem],
  [ATSPI_ROLE.TREE_TABLE, UIA.Tree],
  [ATSPI_ROLE.VIEWPORT, UIA.Pane],
  [ATSPI_ROLE.WINDOW, UIA.Window],
  [ATSPI_ROLE.HEADER, UIA.Header],
  [ATSPI_ROLE.FOOTER, UIA.Group],
  [ATSPI_ROLE.PARAGRAPH, UIA.Text],
  [ATSPI_ROLE.EMBEDDED, UIA.Pane],
  [ATSPI_ROLE.ENTRY, UIA.Edit],
  [ATSPI_ROLE.CAPTION, UIA.Text],
  [ATSPI_ROLE.HEADING, UIA.Text],
  [ATSPI_ROLE.SECTION, UIA.Group],
  [ATSPI_ROLE.FORM, UIA.Group],
  [ATSPI_ROLE.LINK, UIA.Hyperlink],
  [ATSPI_ROLE.DOCUMENT_TEXT, UIA.Document],
  [ATSPI_ROLE.DOCUMENT_WEB, UIA.Document],
  [ATSPI_ROLE.DOCUMENT_FRAME, UIA.Document],
  [ATSPI_ROLE.GROUPING, UIA.Group],
  [ATSPI_ROLE.NOTIFICATION, UIA.Group],
  [ATSPI_ROLE.INFO_BAR, UIA.Group],
  [ATSPI_ROLE.LEVEL_BAR, UIA.ProgressBar],
  [ATSPI_ROLE.ARTICLE, UIA.Group],
  [ATSPI_ROLE.LANDMARK, UIA.Group],
  [ATSPI_ROLE.LOG, UIA.Group],
  [ATSPI_ROLE.MATH, UIA.Group],
  [ATSPI_ROLE.RATING, UIA.Slider],
  [ATSPI_ROLE.TIMER, UIA.Text],
  [ATSPI_ROLE.STATIC, UIA.Text],
  [ATSPI_ROLE.SWITCH, UIA.Button],
  [ATSPI_ROLE.SEPARATOR, UIA.Separator],
]);

/** What UIA should call this node. Exported for the test that checks the
 *  table against the roles an app can actually write. */
export function uiaControlType(node) {
  return ROLE_TO_UIA.get(atspiRoleOf(node)) ?? UIA.Group;
}

/** One state out of the pair of uint32s `a11yStates` returns. */
function hasState(states, state) {
  return state < 32
    ? (states[0] & (1 << state)) !== 0
    : (states[1] & (1 << (state - 32))) !== 0;
}

// --------------------------------------------------------------------------
// The snapshot
// --------------------------------------------------------------------------

/** The roles whose checked state UIA reads through Toggle rather than a
 *  state flag. A radio button is *not* one: UIA gives it SelectionItem, and
 *  reporting it as a toggle makes a screen reader say "checkbox". */
const TOGGLES = new Set([
  ATSPI_ROLE.CHECK_BOX,
  ATSPI_ROLE.CHECK_MENU_ITEM,
  ATSPI_ROLE.TOGGLE_BUTTON,
  ATSPI_ROLE.SWITCH,
]);

/**
 * What the mirror is told about one node.
 *
 * Every field comes from `a11y.js`, so this is a *translation* and never a
 * second opinion — the bug a second copy of the truth invites is exactly the
 * one where the two disagree about what a node is called.
 */
function snapshotOf(node, id, parentId, childIds) {
  const states = a11yStates(node);
  const role = atspiRoleOf(node);
  const value = a11yValue(node);
  const box = node.abs ?? { x: 0, y: 0, width: 0, height: 0 };
  const editable = hasState(states, ATSPI_STATE.EDITABLE);
  // a masked field's text is its mask, as AT-SPI reads it (`textStateOf`)
  const mask = node._maskChar?.() ?? null;
  const field = isNativeTextControl(node) ? (node.value ?? '') : '';
  const text = mask === null ? field : mask.repeat(Array.from(field).length);

  return {
    id,
    parent: parentId,
    children: childIds,
    controlType: ROLE_TO_UIA.get(role) ?? UIA.Group,
    name: a11yName(node) ?? '',
    description: a11yDescription(node) ?? '',
    // `<textinput>`'s text, or a valuetext where a range has one. A node
    // with neither offers no Value pattern at all rather than an empty one.
    value: editable ? text : (value?.text ?? ''),
    automationId: typeof node.props?.id === 'string' ? node.props.id : '',
    enabled: hasState(states, ATSPI_STATE.ENABLED),
    focusable: hasState(states, ATSPI_STATE.FOCUSABLE),
    focused: hasState(states, ATSPI_STATE.FOCUSED),
    // UIA's "offscreen" is "not currently displayed", which is what SHOWING
    // says the other way round.
    offscreen: !hasState(states, ATSPI_STATE.SHOWING),
    readOnly: !editable,
    // Never both: UIA reads a checkbox through Toggle, and a control that
    // also advertised Invoke is one Narrator describes twice over. Toggle
    // wins, because it carries the state as well as the action.
    invoke: a11yActivatable(node) && !TOGGLES.has(role),
    toggle: TOGGLES.has(role),
    toggleState: hasState(states, ATSPI_STATE.INDETERMINATE)
      ? 2
      : hasState(states, ATSPI_STATE.CHECKED)
        ? 1
        : 0,
    valuePattern: editable || Boolean(value?.text),
    rangePattern: Boolean(value),
    rangeNow: value?.now ?? 0,
    rangeMin: value?.min ?? 0,
    rangeMax: value?.max ?? 0,
    x: Math.round(box.x ?? 0),
    y: Math.round(box.y ?? 0),
    width: Math.round(box.width ?? 0),
    height: Math.round(box.height ?? 0),
  };
}

// --------------------------------------------------------------------------
// The bridge
// --------------------------------------------------------------------------

export class Win32Accessibility extends A11yMirror {
  constructor(app) {
    const native = app._native;
    super(app, {
      name: 'win32',
      snapshotOf,
      /** The backend window a toplevel is on, or null before it is realized. */
      surfaceOf(win) {
        const wnd = win?.window;
        return wnd && typeof wnd.id === 'number' ? wnd : null;
      },
      update(wnd, { rootId, focusedId, nodes, removed }) {
        native.uiaUpdate(wnd.id, {
          root: rootId,
          focused: focusedId || rootId,
          nodes,
          removed,
        });
      },
      focusChanged: (wnd, id) => native.uiaFocusChanged(wnd.id, id),
      announce: (wnd, text, polite) => native.uiaAnnounce(wnd.id, text, polite),
      // whether a client has read this window's tree in the last few
      // seconds; UIA's own `UiaClientsAreListening` is yes on any desktop
      // running the touch keyboard or the text services
      active: (wnd) => native.uiaActive(wnd.id),
      hasActive: () => typeof native.uiaActive === 'function',
      listening: () => native.uiaListening(),
      action: act,
    });
    this._native = native;
  }

  /** `uia-action`: the node id in `a`, the verb in `text`. */
  action(event) {
    super.action(Number(event.a ?? 0), event);
  }

  /** `uia-wanted`: a client asked a window, by id, for its tree. */
  wanted(windowId) {
    const win = this.toplevels.find((w) => w.window?.id === windowId);
    if (win) super.wanted(win.window);
  }
}

/**
 * A screen reader asked for something to happen: a button invoked, a
 * checkbox toggled, a value set, focus moved.
 *
 * These are *requests*. The tree owns the state, so each one goes through
 * the same path a click or a keystroke goes through — `_activate` is what
 * `events.js` runs for an AT's `DoAction` on the other backend, and the
 * comment there says the two must not drift.
 */
function act(mirror, node, event) {
  const what = String(event.text ?? '');
  if (what === 'focus') {
    node.root?.events?.focus?.(node, 'script');
    return;
  }
  if (what === 'invoke' || what === 'toggle') {
    // The same synthetic click the AT-SPI bridge's `DoAction("activate")`
    // runs, from the same helper on purpose: `events.js` says the two must
    // not drift, and a second activation path is exactly how they would.
    if (node.a11yOwner) {
      synthesizeClick(node.a11yOwner, node.abs);
    } else {
      synthesizeClick(node, node.abs);
    }
    return;
  }
  if (what.startsWith('value:')) {
    const text = what.slice('value:'.length);
    if (typeof node._setValueFromA11y === 'function') {
      node._setValueFromA11y(text);
    } else if (isNativeTextControl(node)) {
      node.props?.onChange?.({ target: node, value: text });
    }
    return;
  }
  if (what.startsWith('range:')) {
    const value = Number(event.b ?? NaN);
    if (Number.isFinite(value)) {
      node.props?.onValueChange?.(value) ?? node.props?.onChange?.(value);
    }
  }
}

/**
 * Start the bridge for an app whose backend has a UIA provider.
 *
 * Returns null where the bridge cannot be used, which `startA11y()` reads as
 * "climb no further" — the same contract `atspi.js`'s `start()` keeps.
 */
export function startWin32Accessibility(app) {
  if (typeof app?._native?.uiaUpdate !== 'function') return null;
  const bridge = new Win32Accessibility(app);
  bridge.install();
  app._a11y = bridge;
  return bridge;
}
