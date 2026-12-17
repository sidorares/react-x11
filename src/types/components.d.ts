/**
 * The widget set: plain React over the host primitives, themable through
 * `ThemeProvider`. See docs/components.md.
 */

import type { ComponentType, ReactNode, Ref, RefObject } from 'react';
import type { ColorSchemePreference } from './appearance.js';
import type { Color, StyleProp } from './style.js';
import type {
  BoxProps,
  CanvasProps,
  DrawInfo,
  GlAreaProps,
} from './elements.js';
import type { DrawnNode, Rect } from './nodes.js';
import type {
  DragEndEvent,
  DragEvent,
  DragSourceEvent,
  DragSourceProps,
  DropAccept,
  DropEvent,
  DropTargetProps,
  FocusEvent,
  KeyboardEvent,
  MouseEvent,
} from './events.js';

/**
 * The palette every widget reads. A theme overrides what it cares about and
 * inherits the rest; the shape tokens are what let a theme be more than a
 * recolour.
 */
export interface Theme {
  border: string;
  /** The border of a focused control. Named for focus and not for `:active`,
   * which is the pressed state — the `…Active` tokens below. */
  borderFocus: string;
  /** The ground: what the window itself is painted with, under everything. */
  background: string;
  /** What is raised off it — a control's fill, a card, the sheet a menu or a
   * dialog is drawn on. The same colour as `background` in the light palette
   * and a step lighter in the dark one, where a card at the ground's own
   * colour is a card you cannot see. */
  surface: string;
  text: string;
  /** Secondary ink: a placeholder, a caption, a disabled label. */
  textMuted: string;
  hoverBackground: string;
  hoverText: string;
  accent: string;
  accentHover: string;
  /** The letters on an `accent` fill. Derived from it when a palette names
   * the fill and not the ink — the more legible of this palette's own `text`
   * and `background` — so an accent light enough that white disappears on it
   * gets dark letters without being asked. */
  accentText: string;
  surfaceHover: string;
  track: string;
  /** What a screen says with colour: this failed, this worked, look at this,
   * here is a note. Each works as ink as well as fill — 4.5:1 against the
   * palette's own ground — so a validation message and the badge beside it
   * are one token. `…Text` is the letters on the fill, derived by contrast
   * like `accentText`. */
  danger: string;
  dangerHover: string;
  dangerText: string;
  success: string;
  successText: string;
  warning: string;
  warningText: string;
  info: string;
  infoText: string;
  /** The pressed step of each fill family: rest → `…Hover` → `…Active`.
   * A control activates on the release, so this is the only thing it can
   * show while it is being held. `danger` is the only status colour with
   * one: a destructive button is the only status fill anyone presses. */
  accentActive: string;
  surfaceActive: string;
  textMutedActive: string;
  dangerActive: string;
  /** The keyboard focus ring every focusable node under this palette draws
   * on `:focus-visible` — read by the renderer, not by the widgets. */
  focusRing: string;
  /** The highlight behind selected text: a tint of `accent` unless a
   * palette names it. A desktop that names one — macOS's Highlight colour —
   * gives an opaque fill here. */
  selection: string;
  /** The insertion caret, or `null` for the text's own colour, which is what
   * a caret is unless the desktop says otherwise. */
  caret: string | null;
  /** Ink for a link. Not the accent: a link is blue everywhere, as a note
   * is. */
  link: string;
  focusRingWidth: number;
  focusRingOffset: number;
  radius: number;
  radiusSmall: number;
  /** A floating surface — a menu, a dropdown — which rounds on a wider
   * scale than a control does: half the text size, and derived from
   * `fontSize` for any palette that moves it without naming this. */
  radiusPopup: number;
  /** A row inside one, a step tighter so the highlight reads as a pill on
   * the sheet rather than as a second edge just inside its own. */
  radiusPopupItem: number;
  /** A tooltip bubble — the smallest floating surface there is. */
  radiusTooltip: number;
  borderWidth: number;
  /** The size unstyled text comes out at, and what the popup radii are
   * derived from. */
  fontSize: number;
  /** The UI face, as a CSS-style family list. What a `<text>` that names no
   * `fontFamily` inherits. */
  fontFamily: string;
  /** The face code surfaces use — a `<Code>`, a log pane, a hex dump. Not
   * read by anything unstyled; it is there so `fontFamily: '$monoFamily'`
   * says "this app's mono face" in one place. */
  monoFamily: string;
  /**
   * Which way this app reads. Seeded from the environment's locale, so an app
   * started under an RTL locale is mirrored without being asked; set it to
   * mirror a whole UI from one place — the provider plants the matching
   * `direction` style property in the tree, so the boxes and the widgets
   * follow it together.
   */
  direction: 'ltr' | 'rtl';
  paddingX: number;
  paddingY: number;
  /**
   * Not a colour: whether the widgets wear the **platform's own control
   * bezels**. `'auto'` (the default) takes them wherever the backend has
   * them — today the Cocoa backend, never X11 — `'native'` asks for them
   * and says so in development where there are none, and `'drawn'` keeps
   * this library's own rendering everywhere.
   *
   * It lives here rather than in `style` because whether an app looks
   * native is an app-identity decision, not a per-node one;
   * {@link NativeControlProp.native} is the per-control override, and
   * `useSupports('nativeControls')` is how application code asks what this
   * backend can do. See docs/components.md and docs/macos.md.
   */
  controls?: 'auto' | 'native' | 'drawn';
}

export interface ThemeProviderProps {
  /**
   * Merges over the scheme in force — the desktop's palette, or an outer
   * provider's. So a partial palette names what this app changes and
   * everything else keeps following the desktop.
   */
  value?: Partial<Theme>;
  /**
   * A palette layered on only when the scheme in force is dark — for a design
   * whose two schemes are not one recolour of the other. Usually unnecessary:
   * `value` already layers over the desktop's own light or dark palette.
   */
  dark?: Partial<Theme>;
  /**
   * `'system'` (the default) follows the desktop. `'light'` and `'dark'` pin
   * this subtree, for an app whose own settings own the choice — and pinning
   * is the complete opt-out: nothing under a pinned provider asks the desktop
   * anything.
   */
  colorScheme?: ColorSchemePreference;
  /**
   * Style for the box the provider renders to carry the palette into the
   * node tree. Defaults to `{ flexGrow: 1 }` — an app-level provider fills
   * its parent. No box is rendered above a `<window>`, which may not sit
   * inside one; the palette goes on the window itself.
   */
  style?: StyleProp;
  children?: ReactNode;
}

/**
 * Themes everything below it, by both routes at once: widgets read the
 * palette through {@link useTheme}, and a `$token` in a style resolves
 * against the `theme` prop the provider plants in the node tree.
 */
export const ThemeProvider: ComponentType<ThemeProviderProps>;

/**
 * The palette as a bag of tokens, which is what it is at runtime: a theme
 * merges over whatever is above it and a `$name` in a style resolves against
 * the result, so a component that reads tokens by name — a code block asking
 * for `surface`/`text`/`textMuted`, a renderer resolving a palette it was handed
 * — can index it. The named tokens keep their types; anything else is
 * `unknown` and has to be narrowed, which is the honest answer for a name
 * only the caller knows.
 *
 * `<ThemeProvider value>` stays closed (`Partial<Theme>`) on purpose: a typo
 * in a palette is a bug, and there is nowhere else to catch it.
 */
export interface ThemeTokens extends Theme {
  readonly [token: string]: unknown;
}

/** The palette in force: merged over the defaults and over any outer
 * provider, and the same object `$token` resolution sees. */
export function useTheme(): ThemeTokens;

/**
 * Which way the widgets here read. Yoga mirrors the boxes on its own from the
 * `direction` style property, so this is for what it cannot decide: which way
 * an arrow key steps, which way a glyph points, which side a menu opens on.
 */
export function useDirection(): 'ltr' | 'rtl';

/** Props a widget passes through to the `<box>` it renders. */
type WidgetProps = Omit<BoxProps, 'children' | 'style' | 'ref'>;

/**
 * The per-instance escape hatch from the platform's own control bezel, for
 * the one custom-branded control in an otherwise native app.
 *
 * The policy proper is {@link Theme.controls}; this overrides it for this
 * control. `false` keeps the drawn rendering — which is what a control
 * naming its own colours in `style` should say, because a bezel the system
 * draws ignores them. `true` asks for the bezel regardless of the theme's
 * policy, and is a development warning on a backend that has none.
 */
interface NativeControlProp {
  native?: boolean;
}

/**
 * What a value widget's `onChange` receives — one signature across the
 * library, so `onChange={formik.handleChange}` wires to a `Checkbox` exactly
 * as it does to a `<textinput>`.
 *
 * The new value is `ev.value`, so `onChange={(ev) => setChecked(ev.value)}`
 * is the plain-React form.
 *
 * `target` is a plain descriptor, not a node: a widget is several nodes and
 * none of them holds its value, so there is nothing honest to point at. Its
 * shape is what formik's `handleChange` and react-hook-form's event reader
 * destructure, `type` included.
 */
export interface WidgetChangeEvent<V = unknown> {
  type: 'change';
  target: {
    /** `'checkbox'`, `'radio'`, `'select-one'`, `'range'`. */
    type: string;
    name?: string;
    value: V;
    /** Checkbox and switch only. */
    checked?: boolean;
  };
  currentTarget: WidgetChangeEvent<V>['target'];
  name?: string;
  value: V;
}

/** Widgets that are one form field: they take a `name` and echo it back. */
interface NamedWidget {
  /**
   * Field name, echoed on the change event as `ev.name` and
   * `ev.target.name`. Nothing in react-x11 reads it — it is there so a form
   * library has somewhere to put one.
   */
  name?: string;
}

/**
 * The system icon set: the affordance glyphs core's own widgets are drawn
 * with. Affordances only — no nouns; a folder or a save icon belongs to an
 * icon theme. See docs/components.md#system-icons.
 */
export type IconName =
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronDown'
  | 'chevronUp'
  | 'check'
  | 'dash'
  | 'dot'
  | 'close'
  | 'plus'
  | 'moreVertical'
  | 'eye'
  | 'eyeOff';

export interface IconProps extends Omit<CanvasProps, 'onDraw' | 'cacheKey'> {
  name: IconName;
  /**
   * The size of the mark, not of a grid it sits in — the ink runs corner to
   * corner, unlike lucide and its descendants. A chevron's arms are at 45°,
   * so it is `size` along the way it points across and half that the other
   * way. Default: a shade under the palette's `fontSize`.
   */
  size?: number;
  /** Default: the ink of the element around it, and under that the palette's
   *  `text` — `color` inherits, so an icon in a row that dims itself dims
   *  with it. Pass this only to say something the surrounding text does not. */
  color?: Color;
  style?: StyleProp;
}
export const Icon: ComponentType<IconProps>;

/**
 * The drawings themselves, keyed by name — each one an `onDraw` for
 * `<canvas mono>`, for a widget that wants the glyph without the component.
 */
export const icons: Readonly<
  Record<IconName, (ctx: any, info: DrawInfo) => void>
>;
export const iconNames: readonly IconName[];
/** The default icon box for a given `fontSize`. */
export function iconSize(fontSize: number): number;

export interface ButtonProps extends WidgetProps, NativeControlProp {
  children?: ReactNode;
  label?: string;
  onPress?: (ev: MouseEvent<DrawnNode>) => void;
  primary?: boolean;
  /** How much chrome: a fill, a border on nothing, or neither. */
  variant?: 'solid' | 'outline' | 'ghost';
  /** `'small'` is the compact metric for toolbars and inline rows. */
  size?: 'medium' | 'small';
  disabled?: boolean;
  style?: StyleProp;
}
export const Button: ComponentType<ButtonProps>;

export interface PasswordMaskInfo {
  /** How wide the mask should be — what the field worked out from the
   * length, not the width of the box. */
  width: number;
  height: number;
  /** Seeded from the window and a hash of the value, so it changes on every
   * keystroke and repaints identically in between. */
  seed: number;
  color: Color;
  length: number;
}

export interface PasswordInputProps extends WidgetProps, NamedWidget {
  value?: string;
  defaultValue?: string;
  onChange?: (ev: WidgetChangeEvent<string>) => void;
  /** Enter. */
  onSubmit?: (value: string) => void;
  placeholder?: string;
  /** Show the reveal eye at all. Default `true`, as GTK's peek icon is. */
  revealable?: boolean;
  /** Drive the reveal yourself — for a toggle the keyboard can reach, the
   * built-in eye being a pointer affordance. */
  revealed?: boolean;
  onRevealChange?: (revealed: boolean) => void;
  /** In code points, not UTF-16 units. */
  maxLength?: number;
  /** Draw the mask instead of the scribble. `ctx` is ntk's canvas-like 2d
   * context, translated to the mask's origin. */
  drawMask?: (ctx: any, info: PasswordMaskInfo) => void;
  disabled?: boolean;
  style?: StyleProp;
}
export const PasswordInput: ComponentType<PasswordInputProps>;

export interface CheckboxProps
  extends WidgetProps, NamedWidget, NativeControlProp {
  children?: ReactNode;
  label?: string;
  checked?: boolean;
  onChange?: (ev: WidgetChangeEvent<boolean>) => void;
  disabled?: boolean;
  style?: StyleProp;
}
export const Checkbox: ComponentType<CheckboxProps>;

export interface RadioGroupProps<T = unknown> extends WidgetProps, NamedWidget {
  value?: T;
  onChange?: (ev: WidgetChangeEvent<T>) => void;
  children?: ReactNode;
  style?: StyleProp;
}
export function RadioGroup<T = unknown>(props: RadioGroupProps<T>): ReactNode;

export interface RadioProps<T = unknown> extends NativeControlProp {
  value: T;
  children?: ReactNode;
  label?: string;
  disabled?: boolean;
  /** The radio took the keyboard focus — by a press, Tab, `focus()` or the
   *  group's arrow keys. Focus events do not bubble, so a handler on a box
   *  around it hears nothing. */
  onFocus?: (ev: FocusEvent<DrawnNode>) => void;
  onBlur?: (ev: FocusEvent<DrawnNode>) => void;
}
export function Radio<T = unknown>(props: RadioProps<T>): ReactNode;

export interface SwitchProps
  extends WidgetProps, NamedWidget, NativeControlProp {
  checked?: boolean;
  onChange?: (ev: WidgetChangeEvent<boolean>) => void;
  disabled?: boolean;
  style?: StyleProp;
}
export const Switch: ComponentType<SwitchProps>;

export interface ProgressBarProps extends WidgetProps {
  /** 0 to 1. Ignored when {@link ProgressBarProps.indeterminate} is set. */
  value?: number;
  /**
   * Working, with no idea how far along: a block slides across the track
   * forever and the bar says `aria-busy` with no value. Honours the
   * desktop's reduced-motion setting — see docs/components.md.
   */
  indeterminate?: boolean;
  color?: Color;
  trackColor?: Color;
  height?: number;
  style?: StyleProp;
}
export const ProgressBar: ComponentType<ProgressBarProps>;

export interface SliderProps
  extends WidgetProps, NamedWidget, NativeControlProp {
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  onChange?: (ev: WidgetChangeEvent<number>) => void;
  disabled?: boolean;
  height?: number;
  style?: StyleProp;
  /**
   * The thumb's style, over its default: a 16px circle on `surface` with a
   * ring. Its `width` and `height`, as numbers, are what the drag's travel
   * and the control's height are measured with.
   */
  thumbStyle?: StyleProp;
  /** The track's style, over `height` and `track`. Its `height` is the
   *  fill's too. */
  trackStyle?: StyleProp;
  /** The filled part of the track, up to the value, over `accent`. */
  fillStyle?: StyleProp;
}
export const Slider: ComponentType<SliderProps>;

export type Placement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps extends WidgetProps {
  /**
   * The hint. A string is measured and the popup sized around it; an
   * element **self-sizes too** — the popup is rendered once hidden at its
   * natural size, read back, and placed before it is ever mapped — so a card
   * whose height depends on its content needs no numbers. It gets the
   * bubble to fill and draws its own padding.
   */
  label: ReactNode;
  children?: ReactNode;
  /**
   * Which side of the trigger to open on. `'auto'` (the default) takes the
   * first side the hint fits on, preferring above; a named side is still a
   * preference rather than a promise, since it flips to its opposite rather
   * than opening off-screen.
   */
  direction?: Placement | 'auto';
  /** The older name for {@link TooltipProps.direction}; wins where given. */
  placement?: Placement;
  /** ms before it appears (default 500). */
  delay?: number;
  fontSize?: number;
  /**
   * Pin an axis of the bubble exactly. For text they override the measured
   * size; for an element, a pinned axis stays pinned and the other is
   * measured for it — `width={340}` is a fixed column whose height fits the
   * message. Give both and nothing is measured at all.
   */
  width?: number;
  height?: number;
  /**
   * Cap what an element label may measure out to, on top of the screen's
   * own cap. Inert on an axis pinned by {@link TooltipProps.width} /
   * {@link TooltipProps.height}, and on a text label, which stays one line.
   */
  maxWidth?: number;
  maxHeight?: number;
  style?: StyleProp;
}
export const Tooltip: ComponentType<TooltipProps>;

export interface DialogProps extends WidgetProps {
  open?: boolean;
  title?: string;
  children?: ReactNode;
  /**
   * `true` (the default) makes the dialog a **window-manager-managed**
   * window with `WM_TRANSIENT_FOR` pointing at its owner: framed, movable,
   * closable through the WM, out of the taskbar and alt-tab list, and — on a
   * full EWMH window manager — stacked above its owner and iconified with
   * it. A press outside does **not** close it, because a real dialog does
   * not close that way; Escape and the WM close button both call
   * {@link DialogProps.onClose}.
   *
   * `false` is the override-redirect popup 1.x shipped: no frame, not
   * movable, and a press anywhere outside dismisses it (a pointer grab).
   * Right for a transient confirmation on a display with no window manager.
   */
  managed?: boolean;
  onClose?: () => void;
  actions?: ReactNode;
  /**
   * The dialog's width, 360 by default — a number, because a body of prose
   * wraps to it, where a natural width would be as wide as its longest
   * sentence. `'auto'` sizes it to its content, capped at the monitor.
   */
  width?: number | 'auto';
  /**
   * `'auto'` (the default) is the content's height: the dialog is measured,
   * centred over its owner at that size and only then opened, and it keeps
   * following its content while open, growing from its top edge rather than
   * being centred again. Capped at the usable height of the monitor; past
   * that the body scrolls and the `actions` row stays pinned at the bottom
   * of the window. A number is that height exactly, with the same scrolling
   * body when the content needs more.
   */
  height?: number | 'auto';
  style?: StyleProp;
}
export const Dialog: ComponentType<DialogProps>;

/** An option, or a plain value used as both value and label. */
export type SelectOption<T = unknown> = { value: T; label: string } | T;

export interface SelectProps<T = unknown>
  extends WidgetProps, NamedWidget, NativeControlProp {
  value?: T;
  options?: readonly SelectOption<T>[];
  onChange?: (ev: WidgetChangeEvent<T>) => void;
  placeholder?: string;
  style?: StyleProp;
  /**
   * The caption's style — the value, or the placeholder — over the palette's
   * `text` (`textMuted` for the placeholder). Its `fontSize`, as a number, is
   * the one the chevron is sized against. Any slot chooses the drawn trigger
   * over the platform's popup bezel.
   */
  labelStyle?: StyleProp;
  /** The chevron's style, over `textMuted` at the caption's cap height.
   *  `display: 'none'` leaves it out. */
  chevronStyle?: StyleProp;
  /**
   * The menu's half of `native`: where the backend drops a control's menu
   * as the platform's own (macOS, with `@windowkit/appkit` 0.20 or later),
   * the list is that menu rather than a drawn one. Follows the trigger by
   * default — the native bezel's select gets the native menu, a drawn one
   * the drawn menu. `true` asks for the platform's menu under a drawn
   * trigger too, set at the caption's size; `false` keeps the drawn menu.
   * Ignored where the backend has no such menu.
   */
  nativeMenu?: boolean;
  /**
   * Whether the menu is down, held by the owner as `value` holds the
   * option: it drops when this goes `true` and comes up when it goes
   * `false`, and what the user does to open or close it — a press, a key,
   * a pick, a click outside — asks {@link SelectProps.onOpenChange} instead
   * of doing it. Left out, the select keeps its own.
   */
  open?: boolean;
  /**
   * Told each time the menu goes down or comes up, the drawn one or the
   * platform's, and with `open` asked when the user would move it. A menu
   * that cannot drop — its trigger in no window — or that goes by itself,
   * the platform's dismissing itself or the trigger scrolling out of view,
   * is told as `false`. A change the owner made through `open` is not told
   * back.
   */
  onOpenChange?: (open: boolean) => void;
}
export function Select<T = unknown>(props: SelectProps<T>): ReactNode;

/** dbusmenu's `toggle-type`. */
export type MenuToggleType = 'checkmark' | 'radio';

/** dbusmenu's `toggle-state`: off, on, and "on for part of the selection". */
export type MenuToggleState = 0 | 1 | -1;

/** dbusmenu's `disposition` — what kind of attention the item wants. */
export type MenuDisposition = 'normal' | 'informative' | 'warning' | 'alert';

/**
 * One `aas` shortcut: a list of **alternatives**, each a list of modifier
 * tokens (`Control`, `Alt`, `Shift`, `Super`) ending in the key.
 *
 * ```ts
 * shortcut: [['Control', 'S']]
 * ```
 *
 * The key is named the way GDK names it — `plus`, not `+` — because that is
 * what a panel's importer parses. Menus print the friendly form.
 */
export type MenuShortcut = readonly (readonly string[])[];

/**
 * An item in a menu.
 *
 * The vocabulary is `com.canonical.dbusmenu`'s, so the identical array
 * serialises to the desktop's global menu with no translation and there is
 * no second authoring model. See docs/globalmenu.md.
 */
export interface MenuItem {
  label?: string;
  /** `'separator'` draws a rule instead of a row. Absent means `'standard'`. */
  type?: 'standard' | 'separator';
  /** Present and non-empty makes this a submenu parent. */
  items?: MenuItem[];
  /** Defaults to `true`; `false` dims the row and makes it inert. */
  enabled?: boolean;
  /** Defaults to `true`; `false` removes the row from the menu entirely. */
  visible?: boolean;
  /**
   * Drawn right-aligned, announced as `aria-keyshortcuts`, sent to the
   * panel — **and bound**: pressing it fires this item's `onSelect` while
   * the menu is mounted, without the menu being opened (#351). `enabled`
   * and `visible` gate the binding with the row. `accelerators={false}` on
   * the menu turns that off for an app with a dispatcher of its own.
   *
   * `Control` is the primary modifier: on the Cocoa backend `[['Control',
   * 'S']]` is drawn `⌘S`, bound to ⌘S, and installed in the macOS menu bar
   * as ⌘S — which then answers it by itself (docs/events.md).
   */
  shortcut?: MenuShortcut;
  /** With `toggleState`, draws a check mark or a radio dot in the gutter. */
  toggleType?: MenuToggleType;
  toggleState?: MenuToggleState;
  /** An icon-theme name, for the desktop's menu. Ignored by the drawn one. */
  iconName?: string;
  /** Raw PNG bytes, for an icon that is not in a theme. */
  iconData?: Uint8Array;
  disposition?: MenuDisposition;
  /**
   * Drawn in the 16px column left of the label — the same column the toggle
   * mark uses, so an item that is both checked and iconned shows the check.
   *
   * **Local only**, and the one deliberate departure from the dbusmenu
   * vocabulary: the desktop cannot call a function, so an item that wants an
   * icon in both menus carries `icon` for ours and `iconName` for the panel's.
   *
   * A string is drawn as text, which is a one-liner but only as good as the
   * font: an exotic glyph is tofu on a machine without it. A **function**
   * is called with the colour the row's label is being drawn in and the
   * size the gutter allows, which is what a `<canvas onDraw>` icon needs —
   * it has to pick a stroke colour, and nothing else can tell it whether
   * its row is highlighted, disabled or at rest. An element renders as-is.
   */
  icon?:
    | string
    | number
    | ReactNode
    | ((state: { color: string; size: number }) => ReactNode);
  /** Identity for React keys and for the exported item's stable integer id. */
  key?: string;
  onSelect?: (item: MenuItem) => void;
  [key: string]: unknown;
}

export interface ContextMenuProps extends WidgetProps {
  items?: readonly MenuItem[];
  children?: ReactNode;
  onSelect?: (item: MenuItem) => void;
  /**
   * Honour the items' own `shortcut`s while this menu is mounted. On by
   * default; `false` leaves the chords to an app that dispatches its own.
   */
  accelerators?: boolean;
  fontSize?: number;
  style?: StyleProp;
}
export const ContextMenu: ComponentType<ContextMenuProps>;

export interface MenuBarMenu {
  label: string;
  items: MenuItem[];
  visible?: boolean;
  key?: string;
}

export interface MenuBarProps extends WidgetProps {
  menus?: readonly MenuBarMenu[];
  onSelect?: (item: MenuItem) => void;
  /**
   * Hand the bar to the desktop's panel where there is one. On by default,
   * and `false` keeps it in the window. See docs/globalmenu.md.
   */
  globalMenu?: boolean;
  /**
   * Called with `true` when the desktop's panel takes the menu and `false`
   * when it gives it back. The one fact about this an app cannot work out for
   * itself: calling `useGlobalMenu` beside a `MenuBar` would export the menu
   * twice.
   */
  onGlobalMenuChange?: (exported: boolean) => void;
  /**
   * Honour the items' own `shortcut`s while this bar is mounted — including
   * when the desktop's panel has taken the menu over, since the panel draws
   * the rows but the key is pressed in this window. The macOS menu bar is the
   * exception: it answers the ⌘ chords it holds as key equivalents itself,
   * and the window leaves those alone. On by default; `false` leaves the
   * chords to an app that dispatches its own.
   */
  accelerators?: boolean;
  fontSize?: number;
  style?: StyleProp;
}
export const MenuBar: ComponentType<MenuBarProps>;

export interface TabItem {
  id: string;
  label: string;
  /**
   * The panel shown while this tab is selected. A function is the lazy form:
   * it is called with no arguments, only while its tab is selected, and again
   * on each render of `Tabs` while it stays selected — nothing is memoised, so
   * a hidden tab's panel is never built. Leave it out to use `Tabs` as a pure
   * navigator whose panel lives elsewhere.
   */
  content?: ReactNode | (() => ReactNode);
  disabled?: boolean;
}

export interface TabsProps extends WidgetProps {
  items?: readonly TabItem[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  orientation?: 'horizontal' | 'vertical';
  /** Arrow keys move the highlight without selecting until Enter/Space. */
  manual?: boolean;
  style?: StyleProp;
}
export const Tabs: ComponentType<TabsProps>;

export interface TableColumn<Row = any> {
  id: string;
  label?: string;
  width?: number;
  align?: 'left' | 'right' | 'center';
  /** Pull the cell value out of a row; defaults to `row[id]`. */
  value?: (row: Row) => unknown;
  /**
   * Draw the cell yourself. `selected` says the cell is on the selected row —
   * a filled bar — so a colour chosen against the resting background has to
   * give way to `hoverText` there.
   */
  render?: (
    row: Row,
    context: { selected: boolean; column: TableColumn<Row> },
  ) => ReactNode;
}

export interface TableSort {
  column: string;
  direction: 'asc' | 'desc';
}

export interface TableProps<Row = any> extends WidgetProps {
  columns?: readonly TableColumn<Row>[];
  rows?: readonly Row[];
  rowHeight?: number;
  sort?: TableSort | null;
  defaultSort?: TableSort | null;
  onSortChange?: (sort: TableSort | null) => void;
  selected?: string | number | null;
  defaultSelected?: string | number | null;
  onSelect?: (id: string | number, row: Row) => void;
  /** Double click, or Enter on the selected row. */
  onActivate?: (id: string | number, row: Row) => void;
  onColumnResize?: (id: string, width: number) => void;
  style?: StyleProp;
}
export function Table<Row = any>(props: TableProps<Row>): ReactNode;

export interface SplitPaneProps extends WidgetProps {
  direction?: 'row' | 'column';
  size?: number;
  defaultSize?: number;
  /** Minimum size of the first pane. */
  min?: number;
  /** Minimum size of the second. */
  minSecond?: number;
  onResize?: (size: number) => void;
  /** Exactly two children: the two panes. */
  children?: ReactNode;
  style?: StyleProp;
}
export const SplitPane: ComponentType<SplitPaneProps>;

// --- anchoring helpers -----------------------------------------------------

/**
 * The side a popup is asked for. `'start'`/`'end'` are the **logical** ones
 * and mirror with the anchor's direction, which is what a submenu wants;
 * `'left'`/`'right'` stay physical. `'center'` is no side: the popup goes
 * over the anchor, middle on middle, and is only clamped into the monitor —
 * what `Dialog` uses over its owner window. On a `<popup anchor>` a centred
 * popup is centred when it opens and grows from its top edge when its own
 * size changes afterwards.
 */
export type AnchorPlacement = Placement | 'start' | 'end' | 'center';

/**
 * Lengths are logical pixels of the **window** the anchoring node is in —
 * the unit a `<popup>`'s `x`/`y` and size are in, since a popup is a window
 * of its own that no `scale` prop reaches — except `at`, which is inside the
 * node and in the node's own (docs/scale.md, "A subtree of its own").
 * Without a `scale` prop above the node the two are the same.
 */
export interface AnchorOptions {
  /** Preferred side, flipped at a screen edge (default `'bottom'`);
   *  `'center'` goes over the anchor instead, and ignores `align`/`offset`. */
  placement?: AnchorPlacement;
  /** Which edges line up on the cross axis (default `'start'`). */
  align?: 'start' | 'center' | 'end';
  /** Gap from the anchor along the placement axis, in px (default 2). */
  offset?: number;
  /**
   * Shift along the *alignment* axis, applied before the popup is clamped
   * into the screen. For lining up what is drawn in a surface rather than
   * the surface itself: a submenu level with the row that opened it has its
   * first item a border and a padding lower, and the eye lines up the items.
   */
  alignOffset?: number;
  /**
   * Anchor to a rect **inside** the node, in the node's own coordinates:
   * a caret, a table cell, a chart datapoint. Everything reads it — the
   * side that flips, the edge that aligns, the gap `offset` leaves — so a
   * popup at a caret behaves like one at a small widget that happens to be
   * there. `width`/`height` default to 0, so `{x, y}` alone is a point.
   */
  at?: { x: number; y: number; width?: number; height?: number };
  /** The size of the popup being placed. `width` defaults to the anchor's. */
  width?: number;
  height?: number;
  /** Take the alignment from this node instead — a submenu lines up with
   *  the row that opened it while hanging off the menu's outer edge. */
  alignTo?: DrawnNode | null;
  /** Overrides the direction read off the anchoring node. */
  direction?: 'ltr' | 'rtl';
}

/** An anchored rect, and the side it actually ended up on. */
export interface AnchorRect extends Rect {
  placement: Placement | 'center';
}

/**
 * Where to put a `<popup>` relative to a node, in screen coordinates,
 * flipped at screen edges: the window's logical pixels, a popup's `x`/`y`,
 * however the node is zoomed. `null` for a node that has not been laid out.
 */
export function anchorRect(
  node: DrawnNode | null,
  options?: AnchorOptions,
): AnchorRect | null;

/**
 * The same placement against a rect **on the screen** rather than a node —
 * the item a tray click reports, a point where the pointer was — in logical
 * screen pixels on both sides. With no node to ask, `scale` is the
 * display's (default 1) and `direction` decides `'start'` and `'end'`; the
 * popup is kept on the monitor the rect is on. `null` for a rect with no
 * `x`/`y`.
 */
export function anchorScreenRect(
  app: unknown,
  rect: ScreenAnchorRect,
  options?: Omit<AnchorOptions, 'at' | 'alignTo'> & { scale?: number },
): AnchorRect | null;

/** A rect on the screen, in logical pixels; `{x, y}` alone is a point. */
export interface ScreenAnchorRect {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** Centre a popup of this size over the window the node is in, clamped
 *  into the monitor — `placement: 'center'` against the window's rect. In
 *  the window's logical pixels, both ways. */
export function centerRect(
  node: DrawnNode,
  size: { width: number; height: number },
): Rect;

/**
 * The area a popup anchored to this node may be placed in: the usable part
 * of the monitor it is on — per-monitor, minus the panels, the same answer
 * `<window width="auto">` is capped by. What a widget sizing its own surface
 * needs (a menu is never wider than the screen it opens on). In the
 * window's logical pixels, a popup's unit, however the node is zoomed.
 * `null` where there is no display to ask, which includes the headless mock.
 */
export function anchorArea(node: DrawnNode | null): Rect | null;

/**
 * A node's laid-out rect in screen coordinates — where a popup's *trigger*
 * is, rather than where to put the popup. In the window's logical pixels,
 * the unit popup rects are in, so a node under a `scale` prop measures its
 * zoomed size. What a surface has to know when
 * it points back at the thing it belongs to: a tooltip's arrow aims at the
 * middle of the trigger, and that stops being the middle of the tooltip as
 * soon as a screen edge slides one of the two.
 */
export function screenRect(node: DrawnNode): Rect | null;

/** `anchorRect` bound to a ref, recomputed on demand. */
export function useAnchor(
  ref: RefObject<DrawnNode | null>,
): (options?: AnchorOptions) => AnchorRect | null;

/**
 * Keeps an `anchorRect` live for as long as `active`, instead of measuring
 * once at open time: a scrolled ancestor, the node's own layout moving it,
 * or the owner window being repositioned by the WM or a script each call
 * `setRect` again with the new rect. `getOptions` is read fresh on every
 * change, so it need not be memoized. `setRect` is only called when the
 * measured rect actually differs from the previous one.
 *
 * If the anchor node scrolls (or is laid out) entirely past a clipping
 * ancestor or the owner window, `onOutOfView` is called instead of moving
 * the popup there — a popup is a real window, not a web element clipped by
 * its ancestors, so following a trigger that is no longer visible would
 * leave it pointing at nothing. Typically `onOutOfView` closes the popup.
 * With an `at` in the options that test is about the sub-rect: a caret
 * leaves the viewport long before the editor around it does.
 */
export function useAnchorTracking(
  ref: RefObject<DrawnNode | null>,
  active: boolean,
  getOptions: () => AnchorOptions | null | undefined,
  setRect: (
    next: AnchorRect | null | ((prev: AnchorRect | null) => AnchorRect | null),
  ) => void,
  onOutOfView?: () => void,
): void;

// --- drag and drop ---------------------------------------------------------

export interface UseDropTargetOptions {
  /** Maps to the `dropAccept` host prop. */
  accept?: DropAccept;
  onDrop?: (ev: DropEvent) => void | Promise<void>;
  onDragOver?: (ev: DragEvent) => void;
  onDragEnter?: (ev: DragEvent) => void;
  onDragLeave?: (ev: DragEvent) => void;
}

/**
 * The react-dropzone-shaped convenience over the drop-target host props:
 * spread `dropProps` on any drawn element or window. Only needed when the
 * render itself changes with the drag — a `':drag-over'` style block
 * highlights without any state.
 */
export function useDropTarget(options?: UseDropTargetOptions): {
  dropProps: DropTargetProps;
  isOver: boolean;
  isAccepted: boolean;
};

export interface UseDragSourceOptions {
  /** Maps to the `dragData` host prop. */
  data?: DragSourceProps['dragData'];
  /** Maps to `dragActions`. */
  actions?: Array<'copy' | 'move' | 'link'>;
  onDragStart?: (ev: DragSourceEvent) => void;
  onDrag?: (ev: DragSourceEvent) => void;
  onDragEnd?: (ev: DragEndEvent) => void;
}

/**
 * The source-side convenience: spread `dragProps` on the node to drag.
 * `position` (screen coordinates, non-null while dragging) is what a
 * `<popup dragPreview>` follows — the drag preview is a live React tree,
 * not a bitmap.
 */
export function useDragSource(options?: UseDragSourceOptions): {
  dragProps: DragSourceProps;
  isDragging: boolean;
  position: { x: number; y: number; accepted: boolean } | null;
};
