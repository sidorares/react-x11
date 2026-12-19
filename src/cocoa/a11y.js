// The accessibility bridge for macOS: the same tree, pushed to an
// NSAccessibility mirror that `@windowkit/appkit` answers VoiceOver from.
//
// AppKit asks accessibility questions synchronously on the main thread, and
// the app's JS is on a worker (or is what the main thread is busy running),
// so — as on Windows — the tree is pushed and the bridge answers from its
// copy. The walk, the diff, pacing and the listening gate are the shared
// mirror's (`src/backend/a11ymirror.js`); this file is the last translation,
// and the design record is design/architecture/macos-accessibility.md. Four
// things here are macOS's own and easy to undo:
//
//   - **Static text is a value, not a label** (§7.2). VoiceOver reads an
//     AXStaticText's AXValue; a `<text>` whose content went into the label
//     is read as an empty element.
//   - **Frames are points relative to the window's content**, converted to
//     screen coordinates by the bridge when asked, so a window that moves
//     costs no push. `abs` is device pixels, hence the divide by the
//     window's scale.
//   - **A `<popup>` is its own window** (§10): its subtree is pushed to the
//     popup's panel and left out of its owner's, which is where macOS puts a
//     menu and where VoiceOver looks for one.
//   - **Text offsets cross as UTF-16**, NSString's unit; the tree counts
//     code points.
import {
  ATSPI_ROLE,
  ATSPI_STATE,
  a11yActivatable,
  a11yDescription,
  a11yEditText,
  a11yName,
  a11ySetTextSelection,
  a11yStates,
  a11yTextEditable,
  a11yValue,
  atspiRoleOf,
  codePointOffset,
  roleNameOf,
  subtreeText,
  textShapeOf,
  textStateOf,
  utf16Offset,
} from '../a11y.js';
import { synthesizeClick } from '../events.js';
import { callHandler } from '../errors.js';
import { A11yMirror } from '../backend/a11ymirror.js';

// --------------------------------------------------------------------------
// The one translation that is macOS's own
// --------------------------------------------------------------------------

/**
 * AT-SPI role → [AXRole, AXSubrole].
 *
 * The AT-SPI number is the tree's one canonical role (`atspiRoleOf`). Where
 * Chromium on macOS has chosen a mapping it is taken, so VoiceOver hears a
 * react-x11 app the way it hears a web page with the same ARIA. `AXHeading`,
 * `AXGrid` and the `AXApplication…`/`AXLandmark…` subroles have no AppKit
 * constants; they are the strings WebKit and Chromium send, and VoiceOver
 * knows them from the web. Anything missing is an AXGroup, which an
 * unlabelled one makes ignored (below) — a boring tree, not a noisy one.
 */
const R = ATSPI_ROLE;
const ROLE_TO_AX = new Map(
  [
    [R.ALERT, ['AXGroup', 'AXApplicationAlert']],
    [R.ARTICLE, ['AXGroup', 'AXDocumentArticle']],
    [R.BUTTON, ['AXButton']],
    [R.CANVAS, ['AXImage']],
    [R.CAPTION, ['AXStaticText']],
    [R.CHECK_BOX, ['AXCheckBox']],
    [R.CHECK_MENU_ITEM, ['AXMenuItem']],
    [R.COLUMN_HEADER, ['AXCell']],
    [R.COMBO_BOX, ['AXPopUpButton']],
    [R.COMMENT, ['AXGroup', 'AXDocumentNote']],
    [R.DIAL, ['AXSlider']],
    [R.DIALOG, ['AXGroup', 'AXApplicationDialog']],
    [R.DOCUMENT_FRAME, ['AXGroup', 'AXDocument']],
    [R.DOCUMENT_TEXT, ['AXTextArea']],
    [R.DOCUMENT_WEB, ['AXGroup', 'AXDocument']],
    [R.DRAWING_AREA, ['AXImage']],
    [R.EMBEDDED, ['AXGroup']],
    [R.ENTRY, ['AXTextField']],
    [R.FILLER, ['AXGroup']],
    [R.FOOTER, ['AXGroup', 'AXLandmarkContentInfo']],
    [R.FORM, ['AXGroup', 'AXLandmarkForm']],
    [R.FRAME, ['AXGroup']],
    [R.GROUPING, ['AXGroup']],
    [R.HEADER, ['AXGroup', 'AXLandmarkBanner']],
    [R.HEADING, ['AXHeading']],
    [R.ICON, ['AXImage']],
    [R.IMAGE, ['AXImage']],
    [R.INFO_BAR, ['AXGroup', 'AXApplicationStatus']],
    [R.LABEL, ['AXStaticText']],
    [R.LANDMARK, ['AXGroup', 'AXLandmarkRegion']],
    [R.LEVEL_BAR, ['AXLevelIndicator']],
    [R.LINK, ['AXLink']],
    [R.LIST, ['AXList', 'AXContentList']],
    [R.LIST_BOX, ['AXList']],
    [R.LIST_ITEM, ['AXGroup']],
    [R.LOG, ['AXGroup', 'AXApplicationLog']],
    [R.MARQUEE, ['AXGroup', 'AXApplicationMarquee']],
    [R.MATH, ['AXGroup', 'AXDocumentMath']],
    [R.MENU, ['AXMenu']],
    [R.MENU_BAR, ['AXMenuBar']],
    [R.MENU_ITEM, ['AXMenuItem']],
    [R.NOTIFICATION, ['AXGroup', 'AXApplicationAlert']],
    [R.PAGE_TAB, ['AXRadioButton', 'AXTabButton']],
    [R.PAGE_TAB_LIST, ['AXTabGroup']],
    [R.PANEL, ['AXGroup']],
    [R.PARAGRAPH, ['AXStaticText']],
    [R.PASSWORD_TEXT, ['AXTextField', 'AXSecureTextField']],
    [R.POPUP_MENU, ['AXMenu']],
    [R.PROGRESS_BAR, ['AXProgressIndicator']],
    [R.RADIO_BUTTON, ['AXRadioButton']],
    [R.RADIO_MENU_ITEM, ['AXMenuItem']],
    [R.RATING, ['AXSlider']],
    [R.ROW_HEADER, ['AXCell']],
    [R.SCROLL_BAR, ['AXScrollBar']],
    [R.SCROLL_PANE, ['AXScrollArea']],
    [R.SECTION, ['AXGroup']],
    [R.SEPARATOR, ['AXSplitter']],
    [R.SLIDER, ['AXSlider']],
    [R.SPIN_BUTTON, ['AXIncrementor']],
    [R.SPLIT_PANE, ['AXSplitGroup']],
    [R.STATIC, ['AXStaticText']],
    [R.STATUS_BAR, ['AXGroup', 'AXApplicationStatus']],
    [R.SWITCH, ['AXCheckBox', 'AXSwitch']],
    [R.TABLE, ['AXTable']],
    [R.TABLE_CELL, ['AXCell']],
    [R.TABLE_COLUMN_HEADER, ['AXCell']],
    [R.TABLE_ROW, ['AXRow']],
    [R.TABLE_ROW_HEADER, ['AXCell']],
    [R.TEXT, ['AXTextArea']],
    [R.TIMER, ['AXGroup', 'AXApplicationTimer']],
    [R.TOGGLE_BUTTON, ['AXCheckBox', 'AXToggle']],
    [R.TOOL_BAR, ['AXToolbar']],
    [R.TOOL_TIP, ['AXGroup', 'AXUserInterfaceTooltip']],
    [R.TREE, ['AXOutline']],
    [R.TREE_ITEM, ['AXRow', 'AXOutlineRow']],
    [R.TREE_TABLE, ['AXOutline']],
    [R.VIDEO, ['AXGroup']],
    [R.VIEWPORT, ['AXScrollArea']],
    [R.WINDOW, ['AXGroup']],
  ].filter(([role]) => role !== undefined),
);

/** The web role names whose AT-SPI role is shared with a role macOS tells
 * apart: several ARIA landmarks are one AT-SPI LANDMARK, and a radio group
 * and a tab panel are both PANEL. */
const NAME_TO_AX = new Map([
  ['banner', ['AXGroup', 'AXLandmarkBanner']],
  ['complementary', ['AXGroup', 'AXLandmarkComplementary']],
  ['contentinfo', ['AXGroup', 'AXLandmarkContentInfo']],
  ['main', ['AXGroup', 'AXLandmarkMain']],
  ['navigation', ['AXGroup', 'AXLandmarkNavigation']],
  ['region', ['AXGroup', 'AXLandmarkRegion']],
  ['search', ['AXGroup', 'AXLandmarkSearch']],
  ['radiogroup', ['AXRadioGroup']],
  ['tabpanel', ['AXGroup', 'AXTabPanel']],
  ['grid', ['AXTable']],
  ['treegrid', ['AXOutline']],
  // an option is read by its text, the way Chromium presents one
  ['option', ['AXStaticText']],
  ['searchbox', ['AXTextField', 'AXSearchField']],
]);

/** What VoiceOver should call this node: `[role, subrole]`. Exported for
 * the test that checks the table against the roles an app can write. */
export function axRoleOf(node) {
  const name = roleNameOf(node);
  const named = name !== null ? NAME_TO_AX.get(name) : undefined;
  if (named) return named;
  const role = atspiRoleOf(node);
  if (role === R.ENTRY && node._maskChar?.() != null) {
    return ['AXTextField', 'AXSecureTextField'];
  }
  // a multi-line field is a text area whatever role reached it
  if (role === R.ENTRY && textShapeOf(node)?.multiline === true) {
    return ['AXTextArea'];
  }
  return ROLE_TO_AX.get(role) ?? ['AXGroup'];
}

/** One state out of the pair of uint32s `a11yStates` returns. */
function hasState(states, state) {
  return state < 32
    ? (states[0] & (1 << state)) !== 0
    : (states[1] & (1 << (state - 32))) !== 0;
}

// The `actions` bitmask accessibility.mm reads.
const ACT = Object.freeze({
  press: 1 << 0,
  increment: 1 << 1,
  decrement: 1 << 2,
  setValue: 1 << 3,
  focus: 1 << 4,
  expand: 1 << 7,
  select: 1 << 8,
});

/** Roles whose value is a check state rather than a number or a string. */
const CHECKISH = new Set(['AXCheckBox', 'AXRadioButton', 'AXMenuItem']);

const RANGES = new Set(['AXSlider', 'AXIncrementor', 'AXScrollBar']);

/**
 * Controls whose content is presentational, as AppKit's own are: a native
 * button has no children, and neither does a checkbox, a slider or a menu
 * item, so their label and drawing are left out of the mirror. Exposed, a
 * button's text and a slider's canvas were what the pointer hit test found
 * — VoiceOver's mouse-following cursor and Voice Control landed on "Press
 * me, text" rather than the button. The name is computed from the node
 * tree, which still has them. ARIA calls these children presentational,
 * and Chromium prunes them the same way.
 */
const LEAF_ROLES = new Set([
  'AXButton',
  'AXCheckBox',
  'AXRadioButton',
  'AXSlider',
  'AXIncrementor',
  'AXScrollBar',
  'AXSplitter',
  'AXProgressIndicator',
  'AXLevelIndicator',
  'AXPopUpButton',
  'AXMenuItem',
  'AXTextField',
  'AXTextArea',
]);

/** The children VoiceOver is shown: none below a control (above). An
 *  image keeps the things a scene of its own lists (#304). */
export function shownChildren(node, kids) {
  if (kids.length === 0) return kids;
  const [role] = axRoleOf(node);
  if (LEAF_ROLES.has(role)) return [];
  if (role === 'AXImage' && !kids.some((kid) => kid.a11yOwner)) return [];
  return kids;
}

/** A value with its float noise taken off: 0.34, not 0.3400000000000001. */
const tidy = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);

/** The roles that are layout, which an unlabelled one says nothing about. */
const LAYOUT_ROLES = new Set([
  R.FILLER,
  R.PANEL,
  R.SECTION,
  R.FRAME,
  R.WINDOW,
  R.UNKNOWN,
  R.EMBEDDED,
]);

const round = (v) => Math.round((v ?? 0) * 100) / 100;

// --------------------------------------------------------------------------
// The snapshot
// --------------------------------------------------------------------------

/** The nearest ancestor with one of `roles`, by AT-SPI role, below `stop`. */
function ancestorWith(node, roles) {
  for (let p = node.parent; p && !p.isWindow; p = p.parent) {
    if (roles.has(atspiRoleOf(p))) return p;
  }
  return null;
}

const TABLES = new Set([R.TABLE, R.TREE, R.TREE_TABLE]);
const ROWS = new Set([R.TABLE_ROW, R.TREE_ITEM]);
const CELLS = new Set([
  R.TABLE_CELL,
  R.COLUMN_HEADER,
  R.ROW_HEADER,
  R.TABLE_COLUMN_HEADER,
  R.TABLE_ROW_HEADER,
]);
const HEADERS = new Set([R.COLUMN_HEADER, R.TABLE_COLUMN_HEADER]);

const intProp = (node, name) => {
  const v = node.props?.[name];
  return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null;
};

/**
 * A row's place in its table, a cell's column, an outline row's level —
 * from `aria-rowindex`/`aria-colindex`/`aria-level` where the app says,
 * counted in tree order where it does not. The walk visits a parent before
 * its children and siblings in order, so a counter per table and per row
 * in the walk's scratch object is the whole bookkeeping.
 */
function tableFields(node, role, ctx, out) {
  if (TABLES.has(role)) {
    const rows = intProp(node, 'aria-rowcount');
    const cols = intProp(node, 'aria-colcount');
    if (rows !== null && rows >= 0) out.rowCount = rows;
    if (cols !== null && cols >= 0) out.columnCount = cols;
    return;
  }
  if (ROWS.has(role)) {
    const table = ancestorWith(node, TABLES);
    if (!table) return;
    const counters = (ctx.rows ??= new Map());
    const next = counters.get(table) ?? 0;
    const said = intProp(node, 'aria-rowindex');
    const index = said !== null ? said - 1 : next;
    counters.set(table, index + 1);
    out.rowIndex = index;
    if (role === R.TREE_ITEM) {
      const level = intProp(node, 'aria-level');
      if (level !== null) {
        out.level = Math.max(0, level - 1);
      } else {
        let depth = 0;
        for (let p = node.parent; p && p !== table; p = p.parent) {
          if (atspiRoleOf(p) === R.TREE_ITEM) depth++;
        }
        out.level = depth;
      }
    }
    return;
  }
  if (CELLS.has(role)) {
    const row = ancestorWith(node, ROWS);
    if (!row) return;
    const counters = (ctx.cols ??= new Map());
    const next = counters.get(row) ?? 0;
    const said = intProp(node, 'aria-colindex');
    const index = said !== null ? said - 1 : next;
    counters.set(row, index + 1);
    out.columnIndex = index;
    if (HEADERS.has(role)) out.header = true;
  }
}

/** Where a text control paints its characters, in window device pixels —
 * the same answer the caret is drawn from (atspi.js `_textOrigin`). */
function textOrigin(node) {
  const placed = node._placedValue?.();
  if (placed) return { x: placed.x, y: placed.y };
  const content = node.contentBox?.() ?? node.abs;
  return {
    x: content.x - (node._scrollX ?? 0),
    y: content.y - (node._scrollY ?? 0),
  };
}

/** The most code points a focused control's per-character geometry is
 * pushed for; past it, line boxes alone. */
const STOPS_LIMIT = 20000;

/**
 * The focused text control's line boxes, in points, with the x of every
 * UTF-16 boundary on each line — what `AXBoundsForRange`, `AXLineForIndex`
 * and `AXRangeForPosition` are answered from without asking JS. The same
 * facts an input method's candidate window needs, read off the same layout
 * the caret is drawn from.
 */
function textLines(node, chars, scale) {
  const layout = node._valueLayout?.();
  if (!layout || typeof layout.caretPosition !== 'function') return null;
  if (chars.length > STOPS_LIMIT * 4) return null;
  const origin = textOrigin(node);
  const withStops = chars.length <= STOPS_LIMIT;
  const lines = [];
  let current = null;
  let offset16 = 0;
  const close = (endX) => {
    if (!current) return;
    current.width = round(Math.max(0, endX - current.x));
    if (current.stops) current.stops.push(round(endX - current.x));
    lines.push(current);
  };
  for (let i = 0; i <= chars.length; i++) {
    const pos = layout.caretPosition(i);
    const x = (origin.x + pos.x) / scale;
    if (!current || pos.line !== current.line) {
      if (current) {
        // a wrapped line ends where its last character does
        const box = layout.lines?.[current.line];
        close(box ? (origin.x + box.x + box.width) / scale : current.lastX);
      }
      current = {
        line: pos.line,
        start: offset16,
        length: 0,
        x: round(x),
        y: round((origin.y + pos.y) / scale),
        width: 0,
        height: round(pos.height / scale),
        stops: withStops ? [] : undefined,
        lastX: x,
      };
    }
    if (i === chars.length) break;
    const units = chars[i].length;
    if (current.stops) {
      for (let k = 0; k < units; k++) current.stops.push(round(x - current.x));
    }
    current.length += units;
    current.lastX = x;
    offset16 += units;
  }
  const lastBox = current ? layout.lines?.[current.line] : null;
  close(
    lastBox
      ? (origin.x + lastBox.x + lastBox.width) / scale
      : (origin.x + layout.caretPosition(chars.length).x) / scale,
  );
  return lines.map(({ line, lastX, stops, ...rest }) =>
    stops ? { ...rest, stops } : rest,
  );
}

/**
 * What the mirror is told about one node.
 *
 * Every field comes from `a11y.js`, so this is a *translation* and never a
 * second opinion — the bug a second copy of the truth invites is exactly the
 * one where the two disagree about what a node is called.
 */
export function snapshotOf(node, id, parentId, childIds, ctx) {
  const states = a11yStates(node);
  const role = atspiRoleOf(node);
  const [axRole, subrole] = axRoleOf(node);
  const scale = ctx?.scale ?? ctx?.win?.window?.scale ?? 1;
  const box = node.abs ?? { x: 0, y: 0, width: 0, height: 0 };
  const props = node.props ?? {};
  const name = a11yName(node) ?? '';
  const description = a11yDescription(node) ?? '';
  const focusable = hasState(states, ATSPI_STATE.FOCUSABLE);
  const focused = hasState(states, ATSPI_STATE.FOCUSED);
  const enabled = hasState(states, ATSPI_STATE.ENABLED);
  const range = a11yValue(node);
  const shape = textShapeOf(node);
  const handler = typeof props.onAccessibilityAction === 'function';
  const activatable = enabled && a11yActivatable(node);

  const out = {
    id,
    parent: parentId,
    children: childIds,
    role: axRole,
    label: name,
    x: round(box.x / scale),
    y: round(box.y / scale),
    width: round(box.width / scale),
    height: round(box.height / scale),
  };
  if (subrole) out.subrole = subrole;
  if (description) out.help = description;
  if (typeof props.id === 'string' && props.id) out.identifier = props.id;
  if (!enabled) out.enabled = false;
  if (focusable) out.focusable = true;
  if (focused) out.focused = true;
  if (hasState(states, ATSPI_STATE.SELECTED)) out.selected = true;
  if (hasState(states, ATSPI_STATE.REQUIRED)) out.required = true;
  if (hasState(states, ATSPI_STATE.EXPANDABLE)) {
    out.expanded = hasState(states, ATSPI_STATE.EXPANDED);
  }

  // the value, by what kind of thing this is
  if (axRole === 'AXStaticText') {
    // §7.2: the text is the value; a label only where aria-label overrides
    const own = node.kind === 'text' ? textStateOf(node).chars.join('') : '';
    const text = own || subtreeText(node) || name;
    out.value = text;
    out.label =
      typeof props['aria-label'] === 'string' ? props['aria-label'] : '';
  } else if (shape) {
    // a text control: its displayed string (a masked field's mask), and its
    // selection; the focused one carries its line geometry too
    const state = textStateOf(node);
    const mask = node._maskChar?.() ?? null;
    const chars = mask === null ? state.chars : state.chars.map(() => mask);
    out.value = chars.join('');
    const text = {
      editable: a11yTextEditable(node),
      multiline: shape.multiline === true,
      selectionStart: utf16Offset(chars, state.selection[0]),
      selectionEnd: utf16Offset(chars, state.selection[1]),
    };
    if (focused) {
      const lines = textLines(node, chars, scale);
      if (lines) text.lines = lines;
    }
    out.text = text;
    if (typeof props.placeholder === 'string' && props.placeholder) {
      out.placeholder = props.placeholder;
      // the model names an unlabelled field by its placeholder, which
      // AppKit carries on its own: VoiceOver would say it twice
      if (out.label === props.placeholder) out.label = '';
    }
  } else if (range) {
    out.value = tidy(range.now);
    out.min = tidy(range.min);
    out.max = tidy(range.max);
    if (range.text) out.valueDescription = range.text;
  } else if (CHECKISH.has(axRole) || role === R.PAGE_TAB) {
    const checkable = hasState(states, ATSPI_STATE.CHECKABLE);
    const pressedish = role === R.TOGGLE_BUTTON;
    if (checkable || pressedish || role === R.PAGE_TAB) {
      out.value = hasState(states, ATSPI_STATE.INDETERMINATE)
        ? 2
        : hasState(states, ATSPI_STATE.CHECKED) ||
            hasState(states, ATSPI_STATE.PRESSED) ||
            (role === R.PAGE_TAB && hasState(states, ATSPI_STATE.SELECTED))
          ? 1
          : 0;
    }
  } else if (axRole === 'AXPopUpButton') {
    // a combobox reads its shown choice as its value; its name is a label
    // only where one was written, or VoiceOver says the choice twice
    out.value = subtreeText(node) || name;
    out.label =
      typeof props['aria-label'] === 'string' ? props['aria-label'] : '';
  } else if (axRole === 'AXHeading') {
    const level = intProp(node, 'aria-level');
    out.value = level ?? 2;
  }

  // what VoiceOver may do to it
  let actions = 0;
  if (activatable) actions |= ACT.press;
  if (focusable) actions |= ACT.focus;
  if (enabled && handler && (range || RANGES.has(axRole))) {
    actions |= ACT.increment | ACT.decrement | ACT.setValue;
  }
  if (out.text?.editable) actions |= ACT.setValue;
  if (activatable && out.expanded !== undefined) actions |= ACT.expand;
  if (activatable && hasState(states, ATSPI_STATE.SELECTABLE)) {
    actions |= ACT.select;
  }
  if (actions) out.actions = actions;

  tableFields(node, role, ctx ?? {}, out);

  // §7.3: an unlabelled layout box is skipped the way AppKit skips an
  // ignored view, its children promoted to its parent
  if (
    LAYOUT_ROLES.has(role) &&
    !subrole &&
    !name &&
    !description &&
    !focusable &&
    !actions &&
    !NAME_TO_AX.has(roleNameOf(node) ?? '')
  ) {
    out.ignored = true;
  }
  return out;
}

// --------------------------------------------------------------------------
// What VoiceOver asks for
// --------------------------------------------------------------------------

/**
 * A request from VoiceOver: press, increment, a value, a selection, focus.
 *
 * These are *requests*. The tree owns the state, so each one goes through
 * the path a click, a keystroke or the AT-SPI bridge's write goes through —
 * the same synthetic click for a press, `onAccessibilityAction` for a
 * value, `src/a11y.js`'s text writes for a field — and the outcome comes
 * back with the next push.
 */
function act(mirror, node, event) {
  const what = String(event.action ?? '');
  const click = () =>
    node.a11yOwner
      ? node.a11yOwner.a11ySceneAction?.(node.a11yId, 'activate') === true ||
        synthesizeClick(node.a11yOwner, node.abs)
      : synthesizeClick(node, node.abs);
  const states = () => a11yStates(node);

  switch (what) {
    case 'focus':
      if (node.a11yOwner?.a11ySceneAction?.(node.a11yId, 'focus') === true) {
        return;
      }
      (node.root?.events ?? node.a11yOwner?.root?.events)?.focus?.(
        node.a11yOwner ?? node,
        'script',
      );
      return;
    case 'press':
      click();
      return;
    case 'expand':
    case 'collapse': {
      const open = hasState(states(), ATSPI_STATE.EXPANDED);
      if (open !== (what === 'expand')) click();
      return;
    }
    case 'select':
      if (!hasState(states(), ATSPI_STATE.SELECTED)) click();
      return;
    case 'increment':
    case 'decrement':
      handle(node, { action: what });
      return;
    case 'setValue': {
      if (a11yTextEditable(node)) {
        const { chars } = textStateOf(node);
        a11yEditText(node, 0, chars.length, String(event.value ?? ''));
        return;
      }
      const value = Number(event.value);
      if (Number.isFinite(value)) handle(node, { action: 'setValue', value });
      return;
    }
    case 'setSelection': {
      const { chars } = textStateOf(node);
      const start = codePointOffset(chars, Number(event.start) || 0);
      const end = codePointOffset(
        chars,
        (Number(event.start) || 0) + (Number(event.length) || 0),
      );
      a11ySetTextSelection(node, start, end);
      return;
    }
    case 'replaceText': {
      const { chars } = textStateOf(node);
      const start = codePointOffset(chars, Number(event.start) || 0);
      const end = codePointOffset(
        chars,
        (Number(event.start) || 0) + (Number(event.length) || 0),
      );
      a11yEditText(node, start, end, String(event.value ?? ''));
      return;
    }
    default:
  }
}

/** `onAccessibilityAction`, the seam a widget wires its own state setter
 * into (docs/accessibility.md §"AT-driven controls"). */
function handle(node, ev) {
  const handler = node.props?.onAccessibilityAction;
  if (typeof handler !== 'function') return;
  callHandler(node, 'onAccessibilityAction', handler, ev);
}

// --------------------------------------------------------------------------
// The bridge
// --------------------------------------------------------------------------

/** The bridge's window handle for a window node, or null before the
 *  `NSWindow` exists (or on a node that is not a Cocoa window). */
function surfaceOf(win) {
  const wnd = win?.window;
  return wnd && wnd._h != null && !wnd.destroyed ? wnd._h : null;
}

export class CocoaAccessibility extends A11yMirror {
  constructor(app) {
    const native = app._native;
    super(app, {
      name: 'cocoa',
      snapshotOf: (node, id, parentId, childIds, ctx) => {
        ctx.scale ??= ctx.win?.window?.scale ?? app.scale ?? 1;
        return snapshotOf(node, id, parentId, childIds, ctx);
      },
      surfaceOf,
      ownsSurface: (node) => node.isPopup === true,
      childrenOf: shownChildren,
      update(handle, { rootChildren, focusedId, nodes, removed }) {
        // the <window> node is the NSWindow itself, so it is not a node of
        // the mirror: its children are the mirror's top level
        native.axUpdate(handle, {
          root: rootChildren,
          focused: focusedId,
          nodes: nodes.filter((n) => n.parent !== 0),
          removed,
        });
      },
      focusChanged: (handle, id) => native.axFocusChanged(handle, id),
      announce: (handle, text, polite) =>
        native.axAnnounce(handle, text, !polite),
      // a window is pushed for a client that read it lately — Accessibility
      // Inspector, Voice Control — or for VoiceOver, which is on (§9)
      active: (handle) => native.axActive(handle) || native.axListening(),
      listening: () => native.axListening(),
      action: act,
    });
    this._native = native;
  }

  /** `ax-action` from the bridge. */
  route(ev, wnd) {
    if (!wnd?._h) return;
    super.action(Number(ev.id ?? 0), ev);
  }

  /** `ax-wanted`: a client read a window after a quiet spell. */
  wantedFor(wnd) {
    if (wnd?._h != null) super.wanted(wnd._h);
  }
}

/**
 * Start the bridge for an app whose bridge has the NSAccessibility verbs.
 *
 * Returns null where it cannot be used (an older `@windowkit/appkit`),
 * which `startA11y()` reads as "climb no further" — the same contract
 * `atspi.js`'s `start()` keeps.
 */
export function startCocoaAccessibility(app) {
  if (typeof app?._native?.axUpdate !== 'function') {
    if (process.env.REACT_X11_A11Y) {
      console.warn(
        'react-x11: this @windowkit/appkit has no accessibility bridge ' +
          '(axUpdate); VoiceOver needs @windowkit/appkit >= 0.41.0.',
      );
    }
    return null;
  }
  const bridge = new CocoaAccessibility(app);
  bridge.install();
  app._a11y = bridge;
  return bridge;
}
