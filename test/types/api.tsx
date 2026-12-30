/**
 * Type tests. Not run — compiled. `npm run typecheck` fails if the public
 * API stops matching src/index.d.ts, and the `@ts-expect-error` lines fail
 * if something that should be rejected starts being accepted.
 *
 * Keep this exercising the API the way the examples do; it is the only
 * thing that keeps hand-written declarations honest.
 */
import React, { useRef, useState } from 'react';
import { startTrace } from 'react-x11/debug';
import {
  XK_MULTI_KEY,
  isDeadKeysym,
  keysymFromName,
  primaryModifier,
} from 'react-x11/keysyms';
import { Surface, decodeImageBytes } from 'react-x11/ntk';
import type { DecodedImage } from 'react-x11/ntk';
import type {
  Context2D,
  FilterGraph,
  FilterGraphSupport,
  FilterNode,
  GlAreaNode,
} from 'react-x11/node';
import { onReload, performReactRefresh } from 'react-x11/refresh';
import {
  registerRefresh,
  createTransformer,
  onTransform,
} from 'react-x11/refresh/loader';
import type { ReloadEvent } from 'react-x11/refresh';
import type { RefreshOptions, TransformEvent } from 'react-x11/refresh/loader';
import type {
  AbortSignalLike,
  FrameRate,
  PermissionStatus,
  NotificationBackend,
  NotificationCloseReason,
  NotificationHandle,
  CalendarBackend,
  CalendarChange,
  DesktopCalendar,
  DesktopCalendarInfo,
  DesktopCalendarStatus,
  DesktopEvent,
  EventsResult,
  BusHandle,
  BusKind,
  BusRef,
  BusStatus,
  DesktopSettings,
  FileDialogBackend,
  Font,
  KeyboardState,
  LoadedFont,
  MessageBus,
  Screen,
  ScreenColorBackend,
  Screens,
  StyleColor,
  SystemLocale,
  WindowState,
  TitleBar,
  WindowStateName,
} from 'react-x11';
import {
  Button,
  BusUnavailableError,
  activateWindow,
  setBadge,
  useBadge,
  useDockMenu,
  useLauncherMenu,
  useTray,
  useDesktopCapability,
  NoPermissionServiceError,
  openPrivacySettings,
  permissionBackend,
  permissionStatus,
  requestPermission,
  usePermission,
  NoNotificationServiceError,
  notificationBackend,
  notify,
  useNotifier,
  CalendarAccessError,
  NoCalendarServiceError,
  byDay,
  calendarBackend,
  dayKey,
  desktopCalendar,
  useDesktopCalendarEvents,
  Checkbox,
  closeBus,
  Icon,
  icons,
  iconNames,
  iconSize,
  fileDialogBackend,
  loadFont,
  openFont,
  useFont,
  onAppOpen,
  registerApplication,
  useAppActivate,
  useAppOpen,
  NoFileDialogError,
  NoScreenColorError,
  openFile,
  pickScreenColor,
  portalVersion,
  saveFile,
  screenColorBackend,
  serverTime,
  useEyedropper,
  sessionBus,
  systemBus,
  useApp,
  anchorScreenRect,
  createSettings,
  useClipboard,
  useSupports,
  createVideoFrames,
  useVideoFrames,
  NoMediaPlaybackError,
  VIDEO_FORMATS,
  VideoFrames,
  useDesktopSettings,
  useFileDialog,
  useGlobalMenu,
  useIdle,
  useKeepAwake,
  useAccelerator,
  matchesShortcut,
  useKeyboardState,
  useLocale,
  useScreens,
  useSessionBus,
  useSystemBus,
  useTitleBar,
  useWindowState,
  keepAwake,
  systemLocale,
  ContextMenu,
  createRoot,
  PasswordInput,
  createStyles,
  Dialog,
  flattenStyle,
  lastInputTime,
  launchTimestamp,
  MenuBar,
  notifyStartupComplete,
  ProgressBar,
  Radio,
  RadioGroup,
  Select,
  Slider,
  SplitPane,
  Switch,
  Table,
  Tabs,
  ThemeProvider,
  Tooltip,
  useAnchor,
  useDirection,
  useTheme,
  useTopLevelWindow,
  useWindowId,
  windowIdOf,
} from '../../src/index.js';
import type {
  AudioElementNode,
  ChangeEvent,
  DrawnNode,
  Rect,
  CompositionEvent,
  DismissEvent,
  FieldHighlight,
  KeyboardEvent,
  MouseEvent,
  NtkWindow,
  ScrollEvent,
  ScrollableNode,
  Style,
  StyleProp,
  TextInputNode,
  TextSelectionDirection,
  WheelEvent,
  WidgetChangeEvent,
} from '../../src/index.js';

// --- styles ----------------------------------------------------------------

const s = createStyles({
  root: { flexGrow: 1, padding: 16, gap: 12, backgroundColor: '#f5f6fa' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  half: { width: '50%', marginLeft: 'auto' },
  title: { fontSize: 20, color: '$text', fontWeight: 'bold' },
  // the box is the capitals down to the baseline, so this padding is even
  trimmed: { fontSize: 20, textBoxTrim: 'cap-alphabetic', padding: 8 },
  // one line, ending in a `…` rather than mid-glyph (#350)
  cell: { textWrap: 'nowrap', textOverflow: 'ellipsis' },
  // a cursor made of a picture, in place of a name
  stamp: {
    cursor: {
      width: 1,
      height: 1,
      data: new Uint8Array(4),
      hotX: 0,
      scale: 2,
      fallback: 'grabbing',
    },
  },
  // and the clamp, which is a count rather than a keyword
  blurb: { maxLines: 3, textOverflow: 'ellipsis' },
  // issue #588: a readout that holds its width, and spaced caps
  readout: { fontVariantNumeric: 'tabular-nums', letterSpacing: -0.9 },
  figures: { fontVariantNumeric: 'lining-nums tabular-nums slashed-zero' },
  caps: { letterSpacing: 1.26, fontFeatureSettings: { liga: false, salt: 2 } },
  tags: { fontFeatureSettings: ['tnum', 'ss01'] },
  card: {
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    cursor: 'pointer',
    transition: 120,
    ':hover': { backgroundColor: '#eee' },
    ':disabled': { color: '#999' },
  },
  responsive: {
    flexDirection: 'column',
    '@width >= 600': { flexDirection: 'row', gap: 24 },
  },
  // container queries: the box the node is inside, nearest or by name; the
  // container declares itself with a style property, and may set layout
  pane: { container: 'sidebar', flexGrow: 1, minWidth: 0 },
  adaptive: {
    container: true,
    flexDirection: 'column',
    '@container width >= 400': { flexDirection: 'row', gap: 16 },
    '@container sidebar height < 300': { display: 'none' },
    '@supports transparency': { backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  },
  perProperty: { transition: { backgroundColor: 200, left: 120 } },
  // issue #352: the looping sibling of `transition`. `from` is optional —
  // it defaults to what the style declares, which is also where the
  // property rests when nothing is running the loop.
  indeterminate: {
    position: 'absolute',
    width: '40%',
    start: '-40%',
    animation: { start: { to: '100%', duration: 1100 } },
  },
  // issue #589: a phase — the loop's own time starts early, or late
  staggered: {
    opacity: 0.3,
    animation: { opacity: { to: 1, duration: 500, delay: -160 } },
  },
  // held against the nearest scroll pane's edges by its insets
  sectionHeader: { position: 'sticky', top: 0 },
  stickyColumn: { position: 'sticky', start: 0, bottom: '10%' },
  // a layout arranging the children: the built-in ones with typed options,
  // and an app's own layouts and positions once it has augmented
  // react-x11/host (test/types/layouts.ts)
  gallery: { layout: { name: 'masonry', columnWidth: 180 }, gap: 8 },
  pinned: { layoutItem: { span: 2 } },
  footer: { layout: 'equal-row', justifyContent: 'flex-end', gap: 8 },
  wheel: { layout: { name: 'radial', radius: 60 } },
  drifting: { position: { name: 'parallax', rate: 0.3 } },
  // CSS grid, by `display` or by the name every layout goes by, with CSS's
  // own flat names on the box and on each child
  form: {
    display: 'grid',
    gridTemplateColumns: 'auto 1fr',
    columnGap: 12,
    '@width < 500': { gridTemplateColumns: 1 },
  },
  shell: {
    layout: 'grid',
    gridTemplateColumns: '200px 1fr',
    gridTemplateRows: 'auto 1fr auto',
    gridTemplateAreas: ['head head', 'side main', 'foot foot'],
    gridAutoFlow: 'row dense',
    gridAutoRows: 40,
    justifyItems: 'center',
  },
  wide: { gridColumn: '1 / -1', gridRow: 'span 2', justifySelf: 'flex-end' },
  main: { gridArea: 'main' },
  // @ts-expect-error — a line is a number, a span or a pair, never a name
  named: { gridColumn: 'content-start' },
  // @ts-expect-error — CSS's `end` is spelled `flex-end` here, as in alignSelf
  endish: { justifySelf: 'end' },
  // @ts-expect-error — a misspelt option is caught like a misspelt property
  typo: { layout: { name: 'masonry', colums: 3 } },
  // @ts-expect-error — and a position nobody registered is not one
  lost: { position: 'absolut' },
  pulse: {
    backgroundColor: '$track',
    animation: {
      backgroundColor: {
        from: '$track',
        to: '$accent',
        duration: 900,
        easing: 'ease-in-out',
        alternate: true,
      },
    },
  },
  // issue #117: the focus ring is paint, so it is legal in a state block and
  // animatable; hit slop is neither paint nor layout
  // issue #587: opacity is paint — legal in a state block, and it loops
  fade: {
    opacity: 0.5,
    transition: { opacity: 150 },
    ':hover': { opacity: 1 },
  },
  // visibility is paint: legal in a state block, and the box stays laid out
  actions: {
    visibility: 'visible',
    ':disabled': { visibility: 'hidden' },
  },
  // @ts-expect-error — no `'collapse'`: a box that gives up its space is display: 'none'
  collapsed: { visibility: 'collapse' },
  halo: {
    animation: {
      opacity: { from: 1, to: 0.5, duration: 800, alternate: true },
    },
  },
  ring: {
    outlineOffset: 2,
    transition: { outlineWidth: 80 },
    ':focus-visible': { outlineWidth: 3, outlineColor: '$accent' },
  },
  // issue #345: the two decorations that are not a colour. Paint properties,
  // so a state block may set either — which is what a card that lifts on
  // hover is written as.
  header: {
    backgroundImage: 'linear-gradient(135deg, $accent, $accentActive)',
    boxShadow: '0 2px 8px rgba(0, 0, 0, .4)',
    ':hover': {
      boxShadow: '0 4px 16px rgba(0, 0, 0, .4), 0 1px 2px #0003',
      backgroundImage: 'none',
    },
  },
  target: { hitSlop: 4 },
  perSide: { hitSlop: { top: 4, bottom: 4 } },
  // issue #262: per-side borders — a side width overrides the shorthand the
  // way paddingLeft overrides padding; a side colour is paint, so it may
  // change in a state block
  quote: {
    borderLeftWidth: 3,
    borderLeftColor: '$border',
    ':hover': { borderLeftColor: '$accent' },
  },
  rule: { borderWidth: 1, borderBottomWidth: 0, borderTopColor: '#ddd' },
  // issue #271: the logical edges and the direction that decides what they
  // mean. `direction` is layout, so it is not legal in a state block; the
  // logical border *colours* are paint, like the physical ones.
  mirrored: {
    direction: 'rtl',
    paddingStart: 12,
    paddingEnd: 4,
    marginStart: 8,
    marginEnd: 0,
    start: 0,
    borderStartWidth: 3,
    borderStartColor: '$accent',
    ':hover': { borderEndColor: '$border' },
  },
  // the text cascade: `color` on a container is how the labels inside it are
  // dimmed, and `:focus-within` is how the row follows the field in it
  field: {
    color: '$text',
    fontSize: 13,
    ':focus-within': { borderColor: '$borderFocus' },
    ':hover': { color: '$accent' },
  },
});

// @ts-expect-error — the size a container sets is layout, state blocks are not
createStyles({ bad: { ':focus-within': { fontSize: 12 } } });

// arrays, falsy entries, nesting
const composed: StyleProp = [s.root, false, null, [s.row, { padding: 4 }]];
const flat: Style = flattenStyle(composed);
const grow: number | undefined = flat.flexGrow;

// the `flex` shorthand: a share of what is left, or one of CSS's two keywords
createStyles({
  fill: { flex: 1 },
  sized: { flex: 'auto' },
  rigid: { flex: 'none', flexShrink: 0 },
});

// …and CSS's long form, a grow, a shrink and a basis
createStyles({
  basis: { flex: '0 0 240px' },
  shares: { flex: '2 1' },
  sizedShare: { flex: '1 200px' },
});

// @ts-expect-error — 'fill' is not one of them
createStyles({ bad: { flex: 'fill' } });

// CSS's shorthands: the one-to-four rule, a line, the logical pairs, and a
// length in px wherever a length goes
createStyles({
  card: {
    padding: '8px 16px',
    margin: '0 auto',
    border: '1px solid $border',
    borderBottom: '2px solid $accent',
    borderWidth: '1px 2px',
    borderColor: '$border transparent',
    borderRadius: '6px',
    background: 'linear-gradient($accent, $accentActive) $accent',
    gap: '4px 8px',
    paddingInline: 12,
    marginBlock: '4px 0',
    width: '240px',
    ':hover': { background: '$surfaceHover', outline: '2px solid $accent' },
    ':focus-visible': { outline: 'none' },
  },
  pinned: { position: 'absolute', inset: 0 },
});

// @ts-expect-error — a border's width is layout, so it may not go in a state block
createStyles({ bad: { ':hover': { border: '1px solid red' } } });

// currentColor, the ink, wherever a style takes a colour — and a line with
// no colour of its own is drawn in it
const ink: StyleColor = 'currentColor';
createStyles({
  tab: {
    color: '$textMuted',
    borderBottom: '2px solid',
    ':hover': { color: '$accent', borderBottomColor: 'currentColor' },
  },
  swatch: {
    backgroundColor: ink,
    borderColor: '#ccc currentColor',
    outline: '2px currentColor',
    boxShadow: '0 1px 2px currentColor',
    backgroundImage: 'linear-gradient(currentColor, transparent)',
  },
  inherits: { color: 'currentColor' },
});

// @ts-expect-error — a print unit is not a length here
createStyles({ bad: { width: '10pt' } });

// @ts-expect-error — 'sideways' is not a flexDirection
createStyles({ bad: { flexDirection: 'sideways' } });

// @ts-expect-error — layout properties may not go in a state block
createStyles({ bad: { ':hover': { padding: 4 } } });

// @ts-expect-error — unknown style property
createStyles({ bad: { colour: 'red' } });

// @ts-expect-error — hit slop is not paint, so it cannot go in a state block
createStyles({ bad: { ':focus-visible': { hitSlop: 4 } } });

// @ts-expect-error — a side width is layout, so it may not go in a state block
createStyles({ bad: { ':hover': { borderLeftWidth: 3 } } });

createStyles({
  bad: {
    // @ts-expect-error — a loop's delay is a number of ms, not a CSS time
    animation: { left: { to: 1, duration: 9, delay: '1s' } },
  },
});

// @ts-expect-error — the keyword is 'tabular-nums'
createStyles({ bad: { fontVariantNumeric: 'tabular' } });

// letter spacing is a length like any other: pixels, written either way
createStyles({ spaced: { letterSpacing: '0.5px', fontSize: '15px' } });

// …and relative to the font it spaces
createStyles({ tracked: { letterSpacing: '0.02em' } });

// @ts-expect-error — ex is not a unit a length reads
createStyles({ bad: { letterSpacing: '0.5ex' } });

// the relative units, and the length functions over them
createStyles({
  fluid: {
    fontSize: 'clamp(14px, 1rem + 0.5vw, 20px)',
    lineHeight: '24px',
    padding: '0.5em 1em',
    width: '50vw',
    maxHeight: '80vh',
    marginInline: 'calc(1rem + 2px)',
    borderRadius: '50%',
    gap: '1rem',
  },
  heading: { fontSize: '1.5em', lineHeight: '120%' },
  label: { fontSize: '90%', lineHeight: 'normal' },
});

// @ts-expect-error — a container's size is not a unit a length reads
createStyles({ bad: { width: '50cqw' } });

// @ts-expect-error — a radius per corner is not one radius
createStyles({ bad: { borderRadius: '4px 8px' } });

// @ts-expect-error — a feature's value is on, off or an alternate
createStyles({ bad: { fontFeatureSettings: { tnum: 'on' } } });

// @ts-expect-error — spacing moves glyphs, so it may not go in a state block
createStyles({ bad: { ':hover': { letterSpacing: 1 } } });

// issue #592: what the app remembers between launches, typed by its defaults
const settings = createSettings({
  appId: 'com.example.hush',
  defaults: { volume: 0.5, dark: false, noiseType: 'brown' },
});
function VolumeSetting() {
  const [volume, setVolume] = settings.use('volume');
  setVolume(volume + 0.1);
  setVolume((previous) => previous / 2);
  const [custom] = settings.use('lastTab', 'general');
  const tab: string = custom;
  settings.set('dark', true);
  void settings.flush();
  return null;
}
// @ts-expect-error — the volume is a number, as its default says
settings.set('volume', 'loud');

// @ts-expect-error — 'rtol' is not a direction
createStyles({ bad: { direction: 'rtol' } });

// @ts-expect-error — direction is layout, so it may not go in a state block
createStyles({ bad: { ':hover': { direction: 'rtl' } } });

// --- elements --------------------------------------------------------------

function Elements() {
  const boxRef = useRef<DrawnNode>(null);
  const scrollRef = useRef<ScrollableNode>(null);
  const winRef = useRef<NtkWindow>(null);
  const inputRef = useRef<TextInputNode>(null);
  const [text, setText] = useState('');

  // issue #252: what a ref hands back, without a cast. The element name is
  // `kind` — the name the element was registered under, which is what paint
  // order and the harness queries match on.
  const _kind: string | undefined = boxRef.current?.kind;
  const _focused: boolean | undefined = boxRef.current?.focused;
  const _within: boolean | undefined = boxRef.current?.focusWithin;
  // issue #271: the resolved direction, which is what a widget measuring a
  // pointer against this box has to read
  const _dir: 'ltr' | 'rtl' | undefined = boxRef.current?.direction;
  // the unit `abs` is in, for a pointer measured against it: without this a
  // component reads `ev.x` against a device-pixel box and the gesture comes
  // out at half speed on a retina panel
  const _scale: number | undefined = boxRef.current?.scale;
  const _box: number | undefined = boxRef.current?.abs.width;
  const _holds = () => boxRef.current?.contains(inputRef.current);
  // issue #253: the question the wheel asks a scroller on its way out
  const _room: boolean | undefined = scrollRef.current?.canScroll(0, 48);
  // focus() hands the node back, so an imperative handle can forward it
  const _refocus = () => inputRef.current?.blur().focus();
  // @ts-expect-error — the element name is `kind`; no node has a `type`
  const _noType = () => boxRef.current?.type;

  return (
    <window
      ref={winRef}
      title="types"
      width={480}
      height={320}
      minWidth={320}
      resizable={false}
      windowType="dialog"
      wmClass={['app', 'App']}
      states={['skip_taskbar', 'maximized']}
      fullscreen={false}
      decorations={false}
      onStatesChange={(states) => void states.includes('fullscreen')}
      style={s.root}
      onCloseRequest={() => {}}
      onResize={(ev) => void (ev.resized && ev.width + ev.height)}
      onClientMessage={(ev) => {
        // the name is what a handler branches on; null only for an atom the
        // server itself does not know
        if (ev.messageType === '_NET_SYSTEM_TRAY_OPCODE') {
          void (ev.data[1] + ev.data[2]);
          ev.preventDefault();
        }
        void (ev.atom + ev.format + Number(ev.defaultPrevented));
      }}
    >
      <box
        ref={boxRef}
        style={[s.row, s.card]}
        onClick={(ev) => void ev.detail}
      >
        <text style={s.title}>hello</text>
        <text>{text}</text>
        <text>{42}</text>
      </box>

      <box
        ref={scrollRef}
        scrollbar
        scrollbarColor="#ccc"
        style={[s.responsive, { overflow: 'scroll' }]}
        onScroll={(ev: ScrollEvent) => void ev.scrollY}
        onViewport={(ev) => void ev.contentHeight}
        onLayout={(ev) => void (ev.x + ev.y + ev.width + ev.height)}
      >
        <box style={{ height: 800 }} />
      </box>

      <textinput
        ref={inputRef}
        value={text}
        name="subject"
        // issue #115: both idioms have to type-check — `ev.target.value` is
        // what every DOM form library reads, `ev.value` is the short form
        onChange={(ev) => setText(ev.target.value || ev.value)}
        onSubmit={(ev) => void (ev.value.length + (ev.name?.length ?? 0))}
        placeholder="type"
        maxLength={40}
        focusable
        tabIndex={0}
      />
      <textarea
        name="body"
        onChange={(ev: ChangeEvent<TextInputNode>) => {
          ev.preventDefault();
          void (ev.type === 'change' && ev.target.value);
          // null for an edit with no single X event behind it
          void ev.nativeEvent?.keycode;
        }}
      />
      <Button
        label="Undo"
        disabled={!inputRef.current?.canUndo}
        onPress={() => void inputRef.current?.undo()}
      />
      <Button
        label="Copy link"
        onPress={() => {
          const field = inputRef.current;
          if (!field) return;
          // the DOM's selection API, in UTF-16 code units into `value`
          field.select();
          field.setSelectionRange(0, field.value.length, 'backward');
          field.setSelectionRange(2, 2);
          field.selectionStart = 1;
          field.selectionEnd = field.selectionStart + 1;
          field.selectionDirection = 'forward';
          const direction: TextSelectionDirection = field.selectionDirection;
          void field.value.slice(field.selectionStart, field.selectionEnd);
          void direction;
          // @ts-expect-error — a direction is one of the DOM's three words
          field.setSelectionRange(0, 1, 'left');
        }}
      />
      <textinput
        contextMenu={false}
        onContextMenu={(ev: MouseEvent<TextInputNode>) => {
          if (ev.button === 3) ev.preventDefault();
        }}
      />
      <textarea rows={4} defaultValue="multi" />
      <textarea
        scrollbar="x"
        onScroll={(ev) => void (ev.scrollX + ev.contentWidth)}
        style={{
          textAlign: 'justify',
          whiteSpaceCollapse: 'break-spaces',
          overflowWrap: 'normal',
        }}
      />
      {/* ranges of the value painted besides the selection, in UTF-16 units */}
      <textinput
        defaultValue="find me"
        highlights={[
          { start: 0, end: 4, backgroundColor: '#ffe08a' },
          { start: 5, end: 7, color: '#c00000' },
        ]}
      />
      <textarea
        defaultValue="multi"
        highlights={[] as readonly FieldHighlight[]}
      />
      {/* @ts-expect-error — the fill is `backgroundColor`, as in a style */}
      <textinput highlights={[{ start: 0, end: 1, background: '#ff0' }]} />
      <image src="./logo.png" style={{ width: 32, height: 32 }} />
      {/* a WHATWG URL matches FileUrl structurally — these declarations use
          only ES lib types, so the global URL cannot be named here */}
      <image
        src={{ href: 'file:///tmp/logo.png', protocol: 'file:' }}
        alt="logo"
      />
      {/* in-memory sources (issue #367): encoded bytes, raw RGBA, an ntk
          Image-like — no temp file, and identity is the caller's */}
      <image src={new Uint8Array(8)} cacheKey="stream:42" />
      <image
        src={{ width: 2, height: 2, data: new Uint8Array(16) }}
        cacheKey={7}
      />
      <image src={{ width: 2, height: 2, data: new Uint8ClampedArray(16) }} />
      <image
        src={{ width: 8, height: 8, picture: (app: unknown) => app }}
        alt="an ntk Image or Surface satisfies DirectImageSource"
      />
      {/* issue #591: the platform's own icon by name, in the text colour */}
      <image src={{ symbol: 'speaker.wave.3.fill' }} />
      <image
        src={{ symbol: 'play.fill', weight: 600, scale: 'large' }}
        alt="play"
      />
      <image src={{ symbol: 'speaker.wave.3.fill', variableValue: 0.66 }} />
      {/* pixels already on the server: composite, never re-upload */}
      <image picture={{ id: 0x2c0001, width: 64, height: 64 }} />
      <image
        drawable={{ id: 0x2c0002, width: 128, height: 96, depth: 32 }}
        style={{ width: 32 }}
      />
      <canvas
        style={{ flexGrow: 1 }}
        onDraw={(ctx, { width, height, x, y }) => {
          ctx.fillStyle = 'tomato';
          ctx.fillRect(0, 0, width / 2, height);
          // putImageData addresses the drawable, not the node — the origin
          // in DrawInfo is what makes the offset expressible
          const dx: number = x;
          const dy: number = y;
          ctx.putImageData({ width: 1, height: 1, data: [0, 0, 0, 0] }, dx, dy);
        }}
      />
      <svg source="<svg/>" />
    </window>
  );
}

// --- events ----------------------------------------------------------------

function Events() {
  return (
    <box
      onMouseDown={(ev: MouseEvent) => {
        ev.capturePointer();
        ev.stopPropagation();
        void ev.nativeEvent.rootx;
        void ev.button;
      }}
      onWheel={(ev: WheelEvent) => {
        ev.preventDefault();
        void (ev.deltaX + ev.deltaY);
      }}
      onKeyDown={(ev: KeyboardEvent) => {
        void ev.key;
        void ev.codepoint;
        void ev.shiftKey;
        // Mod1 and Mod4, under the names the DOM gives them
        const chord: boolean = ev.altKey || ev.metaKey;
        void chord;
        // the Latin keysym, and which layout typed the character
        const layout: number = ev.group;
        void layout;
        // a key an open composition took types nothing of its own
        if (ev.composing) return;
      }}
      onCompositionStart={(ev: CompositionEvent) => void ev.data}
      onCompositionUpdate={(ev: CompositionEvent) => void ev.data}
      onCompositionEnd={(ev: CompositionEvent) => {
        void ev.data;
        ev.preventDefault();
      }}
      onMouseEnter={() => {}}
      onFocus={() => {}}
    />
  );
}

// The DOM is not the host here, so its elements are not in scope at all.
// This is what owning the JSX namespace buys over augmenting React's, where
// `@types/react` would keep declaring every HTML and SVG tag.
// @ts-expect-error — 'div' is not a react-x11 element
const _div = <div />;
// @ts-expect-error — 'img' is not one either, despite <image> existing
const _img = <img />;
// @ts-expect-error — <box> has no 'className'
const _classy = <box className="nope" />;
// `scale` zooms a subtree (docs/scale.md): a number on any drawn element,
// never on a window, which is its own scale root.
const _zoomed = (
  <box scale={1.5}>
    <text scale={2}>zoomed</text>
  </box>
);
// @ts-expect-error — a subtree scale is a number, not a CSS-ish string
const _badZoom = <box scale="150%" />;
// @ts-expect-error — <window> takes no scale; createRoot({ scale }) is that
const _zoomedWindow = <window title="t" scale={2} />;
// Size is style everywhere except <window>, so the elements that measure
// themselves do not get to take it flat either (issue #118).
// @ts-expect-error — <image> is sized by style, not by a width prop
const _sized = <image src="./logo.png" width={40} />;
// …including the server-side sources: the width in the descriptor is the
// source's own geometry, and the box is still styled.
const pictureDesc = { id: 1, width: 8, height: 8 };
// @ts-expect-error — <image picture> is sized by style too
const _sizedPicture = <image picture={pictureDesc} width={40} />;
// @ts-expect-error — a picture descriptor states its size; id alone is not enough
const _bareId = <image picture={{ id: 1 }} />;
// @ts-expect-error — depth 16 has no RENDER standard format
const _depth = <image drawable={{ id: 1, width: 8, height: 8, depth: 16 }} />;
// @ts-expect-error — raw pixels state their size; bytes alone could be anything
const _bareData = <image src={{ data: new Uint8Array(16) }} />;
// @ts-expect-error — nor is <svg>
const _svg = <svg source="<svg/>" height={40} />;
// @ts-expect-error — and <svg>'s ink is style={{ color }}, not a prop
const _inked = <svg source="<svg/>" color="#222" />;

// A <window> size is pixels or 'auto', and leaving it out is the same
// request as 'auto' — the two axes are independent.
const _natural = <window title="natural" />;
const _autoBoth = <window width="auto" height="auto" />;
const _heightForWidth = <window width={600} height="auto" maxHeight={800} />;
// @ts-expect-error — 'fit-content' is what 'auto' already means here
const _fitContent = <window width="fit-content" />;
// @ts-expect-error — there is no containing block to be a percentage of
const _percent = <window height="100%" />;

// Attention: the handler takes an AttentionEvent with an `eta`, the style
// block is a state block like any other, and neither propagates.
const _attention = (
  <box
    unstable_onAttention={(ev) => {
      const ms: number = ev.eta;
      void ms;
    }}
    style={{ ':attention': { backgroundColor: '#333' } }}
  />
);
// @ts-expect-error — a state block may only set paint properties
const _attentionLayout = <box style={{ ':attention': { padding: 4 } }} />;

// `xi2` is a three-way choice, not a boolean: 'auto' (the default) selects
// XI2 on the first wheel, `true` at creation, `false` never.
const _xi2Auto = <window xi2="auto" />;
const _xi2Eager = <window xi2 />;
const _xi2Never = <window xi2={false} />;
// @ts-expect-error — 'auto' is the only string the selection understands
const _xi2Bogus = <window xi2="lazy" />;
// frameRate: a preset, a ceiling, or the three numbers — on a window, a
// popup and a GL surface alike (docs/elements.md "frameRate")
const _paceDefault = <window frameRate="display" />;
const _paceAdaptive = <window frameRate="adaptive" />;
const _paceThroughput = <popup frameRate="throughput" />;
const _paceCap = <window frameRate={60} />;
const _paceNumbers = <window frameRate={{ budget: 0.25, minFps: 20 }} />;
const _paceCeilingOnly = <window frameRate={{ maxFps: 30 }} />;
const _paceScene = <glarea frameRate="display" onDraw={() => {}} />;
const _paceValue: FrameRate = { budget: 0.1, minFps: 10, maxFps: 30 };
void _paceValue;
// @ts-expect-error — not a preset
const _paceBogus = <window frameRate="fast" />;
// @ts-expect-error — the three numbers are budget, minFps and maxFps
const _paceUnknown = <window frameRate={{ fps: 60 }} />;

// --- popups ----------------------------------------------------------------

function Popup() {
  return (
    <popup
      x={40}
      y={40}
      width={120}
      height={80}
      grab
      onDismiss={(ev) => {
        const why: 'press' | 'focus' = ev.reason;
        void why;
      }}
    >
      <box />
    </popup>
  );
}
// @ts-expect-error — a dismissal is a press or a focus loss, nothing else
const _dismissBogus = (ev: DismissEvent) => ev.reason === 'escape';

// issue #259: selection over read-only text — the geometry every drawn node
// answers, and the surface a `selectable` element becomes
function Document() {
  const doc = useRef<DrawnNode>(null);
  const para = useRef<DrawnNode>(null);
  const copy = () => {
    const node = doc.current;
    if (!node) return '';
    const snapshot = node.textSelection;
    if (!snapshot || snapshot.isCollapsed) return '';
    const first: { node: DrawnNode; start: number; end: number } | undefined =
      snapshot.ranges[0];
    void first;
    return snapshot.text;
  };
  const measure = () => {
    const node = para.current;
    if (!node) return;
    const text: string | null = node.textContent();
    const index: number = node.textIndexAt(12, 40);
    const caret: Rect | null = node.textCaretRect(index);
    const bands: Rect[] = node.textRangeRects(0, index);
    const lit: { start: number; end: number } | null = node.selectionRange;
    const ink: string | null = node.selectionColor;
    void [text, caret, bands, lit, ink];
    // both ends by hand, and either of the two shorthands
    node.setSelection({ node, index: 0 }, { node, index: 4 });
    doc.current?.selectAll().clearSelection();
    const selected: string = doc.current?.selectedText() ?? '';
    void selected;
  };
  return (
    <window title="reader">
      <box
        ref={doc}
        selectable
        tabIndex={-1}
        selectionColor="#cfe4ff"
        onSelectionChange={(ev) => {
          const text: string = ev.text;
          const empty: boolean = ev.isCollapsed;
          void [text, empty, ev.target, copy(), measure()];
        }}
      >
        <text ref={para}>the paragraph</text>
        {/* CSS's user-select: none, for the chrome around a document */}
        <text selectable={false}>1.</text>
      </box>
    </window>
  );
}

// @ts-expect-error — `selectable` is a boolean, not CSS's keyword
const _badSelectable = <box selectable="text" />;

const _badSelectionHandler = (
  <box
    selectable
    // @ts-expect-error — the selection reports state, not a pointer position
    onSelectionChange={(ev) => void ev.clientX}
  />
);

// issue #255: a popup that hangs off a node — or off a rect inside one —
// and sizes itself from its content, so it never states a position at all
function AnchoredPopup() {
  const editor = useRef<DrawnNode>(null);
  const [caret, setCaret] = useState({ x: 0, y: 0, width: 1, height: 16 });
  return (
    <window title="editor">
      <box
        ref={editor}
        onClick={() => setCaret({ ...caret, x: caret.x + 7 })}
      />
      <popup
        anchor={{ to: editor, at: caret, placement: 'bottom', align: 'start' }}
        maxHeight={220}
      >
        <box />
      </popup>
      {/* the node itself is a target too, and so is the alignment's */}
      <popup anchor={{ to: editor.current, alignTo: editor, offset: 6 }}>
        <box />
      </popup>
    </window>
  );
}

// @ts-expect-error — `at` is a rect, not a pair of screen coordinates
const _badAt = <popup anchor={{ to: null, at: { left: 1, top: 2 } }} />;

// @ts-expect-error — a symbol's scale is small, medium or large
const _hugeSymbol = <image src={{ symbol: 'star', scale: 'huge' }} />;

// @ts-expect-error — the anchor has to name what it hangs off
const _noTarget = <popup anchor={{ placement: 'bottom' }} />;

// issue #590: a popover under a tray item — a rect on the screen, which a
// tray click reports, and the keyboard for an app with no window of its own
const _popover = (
  <popup
    anchor={{
      rect: { x: 1380, y: 0, width: 30, height: 22 },
      placement: 'bottom',
      align: 'center',
    }}
    grab
    grabKeyboard
    onBlur={() => {}}
  />
);
const _atPoint = <popup anchor={{ rect: { x: 400, y: 300 } }} />;
// issue #940: centred over a rect — a dialog over its owner window — at a
// height that is the content's
const _centred = (
  <popup
    anchor={{
      rect: { x: 100, y: 50, width: 800, height: 600 },
      placement: 'center',
    }}
    width={360}
    height="auto"
  />
);
const _placed = anchorScreenRect(null, { x: 1, y: 2 }, { scale: 2 });

// @ts-expect-error — a node or a rect on the screen, not both
const _both = <popup anchor={{ to: null, rect: { x: 0, y: 0 } }} />;

// issue #130: transientFor takes a ref to a window, a ref to a drawn node, a
// raw XID or 'root'; a <popup> can opt out of override-redirect to become a
// WM-managed dialog
function TransientWindows() {
  const owner = useRef<NtkWindow>(null);
  const anchor = useRef<DrawnNode>(null);
  const windowId = useWindowId(anchor);
  const parentWindow = () => `x11:${(windowId() ?? 0).toString(16)}`;
  return (
    <>
      <window ref={owner} title="editor">
        <box ref={anchor} />
      </window>
      <window transientFor={owner} windowType="dialog" title="Preferences" />
      <window transientFor={anchor} />
      <window transientFor={windowIdOf(owner) ?? 0} />
      <window transientFor="root" />
      <window transientFor={null} onExpose={() => void parentWindow()} />
      <popup
        x={0}
        y={0}
        width={200}
        height={120}
        overrideRedirect={false}
        transientFor={anchor}
        windowType="dialog"
      >
        <box />
      </popup>
    </>
  );
}

// @ts-expect-error — a string is not a window, a node, an XID or 'root'
const _badTransient = <window transientFor="mainWindow" />;

function RawGl() {
  return (
    <glarea
      style={{ flexGrow: 1 }}
      clearColor={[0, 0, 0, 1]}
      frameLoop="always"
      glx={{ DEPTH_SIZE: 24 }}
      onCreated={(gl) => gl.Enable(gl.DEPTH_TEST)}
      onDraw={(gl, { width }) => gl.Viewport(0, 0, width, width)}
      onError={(err) => void err.message}
      // the pointer over a GL surface is the tree's, as over any node: the
      // wheel carries pixels, a press a button and a click count, and a
      // drag can hold on to the surface
      onWheel={(ev) => void (ev.deltaY + ev.deltaX)}
      onMouseDown={(ev) => {
        ev.capturePointer();
        void (ev.button + ev.detail + ev.localX);
      }}
      onClick={(ev) => void ev.detail}
    />
  );
}

// what an element built on <glarea> asks before listening on `node.window`
// for the pointer itself — true wherever core delivers it to the tree
declare const surfaceNode: GlAreaNode;
const _forwardsPointer: true = surfaceNode.forwardsPointer;
void _forwardsPointer;

// a surface's children are 2D content drawn above it: laid out in its box
// like a box's, and taking the pointer before it
function Hud({ overlay }: { overlay: boolean }) {
  return (
    <glarea style={{ flexGrow: 1, padding: 12 }} onDraw={() => {}}>
      {overlay && (
        <box
          style={{ position: 'absolute', left: 12, top: 12 }}
          onMouseDown={(ev) => void ev.localX}
        >
          <text>Legend</text>
        </box>
      )}
    </glarea>
  );
}
void Hud;

function Embedded({ id }: { id: number }) {
  return (
    <foreign
      windowId={id}
      style={{ flexGrow: 1, backgroundColor: '#101014' }}
      focusable
      onEmbedded={({ id: wid, xembed, version }) => {
        const _id: number = wid;
        const _mode: boolean = xembed;
        const _v: number = version;
      }}
      onClientGone={() => {}}
      onRequestFocus={() => {}}
      onError={(err) => void err.message}
    />
  );
}

function Adopting() {
  // no windowId: the container's id is what a program is spawned into
  return (
    <foreign
      style={{ flexGrow: 1 }}
      onReady={({ windowId }) => {
        const _id: number = windowId;
      }}
    />
  );
}

// --- components ------------------------------------------------------------

function Themed() {
  // a complete palette, whatever the provider above set
  const theme = useTheme();
  const _radius: number = theme.radius;
  const _focus: string = theme.borderFocus;
  // the type the palette sets: what unstyled text takes, and the face code
  // surfaces ask for by name
  const _face: string = theme.fontFamily;
  const _mono: string = theme.monoFamily;
  const _size: number = theme.fontSize;
  // issue #271: the direction the palette carries, and the hook the widget
  // set reads it through
  const _themeDir: 'ltr' | 'rtl' = theme.direction;
  const _dir: 'ltr' | 'rtl' = useDirection();
  // issue #252: a component that reads a token by a name it was handed —
  // a code palette, a `$token` it is resolving itself — indexes the palette
  // instead of casting it. Unknown names are `unknown`, so they narrow.
  const pick = (token: string): string =>
    typeof theme[token] === 'string' ? (theme[token] as string) : theme.text;
  void pick('textMuted');
  // issue #258: the ground and what is raised off it are two tokens, and the
  // status family is what a screen says with colour
  const _ground: string = theme.background;
  const _card: string = theme.surface;
  const _muted: string = theme.textMuted;
  const _danger: string = theme.danger;
  const _dangerInk: string = theme.dangerText;
  const _statuses: string[] = [theme.success, theme.warning, theme.info];
  return (
    <box
      style={{
        backgroundColor: theme.accent,
        fontFamily: theme.monoFamily,
        ':hover': { backgroundColor: theme.accentHover },
        // the pressed step: derived from the hover unless a palette names it
        ':active': { backgroundColor: theme.accentActive },
      }}
    />
  );
}

// @ts-expect-error — the palette is Partial<Theme>, not arbitrary keys
const _badTheme = <ThemeProvider value={{ accnet: '#fff' }} />;

// @ts-expect-error — `borderActive` was the focus border and is `borderFocus`
const _oldName = <ThemeProvider value={{ borderActive: '#fff' }} />;

// @ts-expect-error — issue #258: `dim` is `textMuted`, named for the text it is
const _oldDim = <ThemeProvider value={{ dim: '#7f8c8d' }} />;

const _pressedPalette = (
  <ThemeProvider value={{ surfaceActive: '#ddd', textMutedActive: '#556' }} />
);

// a palette names the fills it cares about; the inks on them are derived
const _statusPalette = (
  <ThemeProvider
    value={{ danger: '#c0392b', success: '#1e8449', warning: '#9a6700' }}
  />
);

function Widgets() {
  const anchorRef = useRef<DrawnNode>(null);
  const anchor = useAnchor(anchorRef);
  const [checked, setChecked] = useState(false);

  return (
    <ThemeProvider value={{ accent: '#2980b9', radius: 6 }} style={s.row}>
      <Themed />
      <box ref={anchorRef} style={s.row}>
        <Button
          primary
          onPress={() => {
            // the placement options, including a rect inside the node
            const rect = anchor({
              placement: 'start',
              align: 'center',
              offset: 4,
              at: { x: 12, y: 4, height: 16 },
              width: 180,
            });
            if (rect) void (rect.placement === 'left');
          }}
        >
          press
        </Button>
        <Button label="labelled" disabled />
        {/* the two axes compose: chrome and colour are separate choices,
            and an element child needs no colour of its own — it inherits
            the resolved label ink from the button's box */}
        <Button variant="ghost" size="small" aria-label="Close">
          <Icon name="close" />
        </Button>
        <Button variant="outline" primary label="secondary" />
        {/* @ts-expect-error - not a variant */}
        <Button variant="filled" label="no" />
        {/* @ts-expect-error - not a size */}
        <Button size="tiny" label="no" />
        {/* the system icon set: a name from the union, and the drawings
            themselves for anything wanting the glyph without the component */}
        <Icon name="chevronDown" />
        <Icon name="check" size={iconSize(14)} color="$accent" />
        <Icon
          name="close"
          aria-hidden={false}
          aria-label="Close"
          onClick={() => {}}
          focusable
        />
        {/* an AT driving a hand-built slider: a value, or a step */}
        <box
          role="slider"
          aria-valuenow={4}
          onAccessibilityAction={({ action, value }) => {
            const next: 'setValue' | 'increment' | 'decrement' = action;
            void next;
            void (value ?? 0);
          }}
        />
        {/* @ts-expect-error - not an action an AT sends */}
        <box onAccessibilityAction={(ev: { action: 'scroll' }) => void ev} />
        <canvas
          mono
          cacheKey={iconNames[0]}
          onDraw={icons.moreVertical}
          style={{ width: 12, height: 12, color: '$textMuted' }}
        />
        <Checkbox checked={checked} onChange={(ev) => setChecked(ev.value)}>
          check
        </Checkbox>
        {/* one signature across the library: the value widgets hand over a
            change event, exactly as <textinput> does, so a form library's
            handler can be passed straight in */}
        <Checkbox
          checked={checked}
          name="agree"
          onChange={(ev: WidgetChangeEvent<boolean>) => {
            void (ev.target.type === 'checkbox' && ev.target.checked);
            void ev.name;
            setChecked(ev.value);
          }}
        />
        <Switch
          checked={checked}
          name="notify"
          onChange={(ev) => setChecked(ev.value)}
        />
        <ProgressBar value={0.4} color="#2980b9" />
        <ProgressBar indeterminate height={6} />
        <Slider
          value={20}
          min={0}
          max={100}
          step={5}
          name="volume"
          onChange={(ev) => void (ev.value.toFixed() + ev.target.type)}
        />
        {/* issue #593: a designed slider is the widget restyled */}
        <Slider
          value={50}
          thumbStyle={{ width: 14, height: 14, borderWidth: 0 }}
          trackStyle={[{ height: 3 }, { backgroundColor: '$track' }]}
          fillStyle={{ backgroundColor: '$accent' }}
        />
        <Tooltip label="hi" placement="bottom" delay={200}>
          <box />
        </Tooltip>
        {/* an element label self-sizes; maxWidth/maxHeight cap what it
            measures out to, and one pinned axis leaves the other measured */}
        <Tooltip label={<box style={{ padding: 8 }} />} maxWidth={340}>
          <box />
        </Tooltip>
        <Tooltip label={<box />} width={340} maxHeight={200}>
          <box />
        </Tooltip>

        <RadioGroup<string>
          value="a"
          name="flavour"
          onChange={(ev) => void (ev.value.toUpperCase() + ev.name)}
        >
          <Radio value="a">A</Radio>
          <Radio value="b" label="B" />
          {/* the focus moving, heard on the radio itself */}
          <Radio
            value="c"
            onFocus={(ev) => void ev.target.focus}
            onBlur={(ev) => void ev.target}
          />
        </RadioGroup>
        <Checkbox onFocus={(ev) => void ev.target} onBlur={() => {}} />

        <Select<number>
          value={1}
          name="qty"
          options={[{ value: 1, label: 'one' }]}
          onChange={(ev) => void ev.value.toFixed()}
        />
        <Select options={['plain', 'values']} />
        {/* a select in someone else's look is the widget restyled */}
        <Select
          options={['a', 'b']}
          style={{ borderWidth: 0, paddingLeft: 0, paddingRight: 0 }}
          labelStyle={[
            { color: '#222222', fontSize: 13 },
            { fontWeight: 'bold' },
          ]}
          chevronStyle={{ display: 'none' }}
        />
      </box>

      <PasswordInput
        name="password"
        value=""
        placeholder="Passphrase"
        maxLength={64}
        onChange={(ev) => void ev.value.length}
        onSubmit={(secret) => void secret.length}
        onRevealChange={(on) => void on}
        drawMask={(ctx, { width, height, color }) => {
          ctx.fillStyle = color;
          ctx.fillRect(0, height / 2, width, 2);
        }}
      />
      {/* @ts-expect-error the value is a string, not a number */}
      <PasswordInput value={42} />
      <textinput sensitive value="s3cret" onChange={() => {}} />

      <Tabs
        items={[
          { id: 'a', label: 'A', content: <box /> },
          // a function is the lazy form, built only while its tab is selected
          { id: 'b', label: 'B', content: () => <box /> },
          { id: 'c', label: 'C' },
        ]}
        defaultValue="a"
        orientation="vertical"
        manual
        onChange={(id) => void id.length}
      />
      <Table<{ id: string; size: number }>
        columns={[
          { id: 'id', label: 'Name' },
          {
            id: 'size',
            label: 'Size',
            align: 'right',
            value: (row) => row.size,
            render: (row, { selected }) => (
              <text style={{ color: selected ? '$hoverText' : '$text' }}>
                {row.size}
              </text>
            ),
          },
        ]}
        rows={[{ id: 'a', size: 1 }]}
        defaultSort={{ column: 'size', direction: 'desc' }}
        onSelect={(id) => void id}
        onActivate={(id, row) => void `${id}${row.size}`}
      />
      <SplitPane direction="row" defaultSize={200} min={80}>
        <box />
        <box />
      </SplitPane>
      {/* The item vocabulary is dbusmenu's, so the same array both draws and
          exports to the desktop's panel. */}
      <MenuBar
        menus={[
          {
            label: 'File',
            items: [
              {
                label: 'Open',
                shortcut: [['Control', 'O']],
                iconName: 'document-open',
              },
              { type: 'separator' },
              { label: 'Save As…', enabled: false },
              { label: 'Hidden', visible: false },
              {
                label: 'Wrap lines',
                toggleType: 'checkmark',
                toggleState: 1,
              },
              { label: 'Discard', disposition: 'warning' },
              {
                label: 'Recent',
                items: [
                  { key: 'r1', label: 'notes.md', onSelect: (i) => void i },
                ],
              },
            ],
          },
        ]}
        onSelect={(item) => void item.label}
      />
      <MenuBar
        menus={[]}
        globalMenu={false}
        accelerators={false}
        onGlobalMenuChange={(exported: boolean) => void exported}
      />
      <ContextMenu
        items={[{ label: 'Copy', shortcut: [['Control', 'C']] }]}
        accelerators
      >
        <box />
      </ContextMenu>
      <Dialog
        open
        title="Sure?"
        onClose={() => {}}
        actions={<Button label="OK" />}
      >
        <text>body</text>
      </Dialog>
      {/* the 1.x shape: override-redirect, dismissed by a press outside */}
      <Dialog open managed={false} onClose={() => {}}>
        <text>unmanaged</text>
      </Dialog>
      {/* sized to its content (the default, spelled out), or a fixed size */}
      <Dialog open height="auto" width="auto">
        <text>natural</text>
      </Dialog>
      <Dialog open width={420} height={170}>
        <text>fixed</text>
      </Dialog>
      {/* @ts-expect-error — a size is a number or 'auto' */}
      <Dialog open height="tall">
        <text>no</text>
      </Dialog>
    </ThemeProvider>
  );
}

// @ts-expect-error — Slider takes a number, not a string
const _badSlider = <Slider value="20" />;

// @ts-expect-error — Tabs items need an id
const _badTabs = <Tabs items={[{ label: 'A' }]} />;

const _badTabContent = (
  <Tabs
    items={[
      // @ts-expect-error — a content function is called with no arguments
      { id: 'a', label: 'A', content: (id: string) => <text>{id}</text> },
    ]}
  />
);

// --- entry points ----------------------------------------------------------

async function main() {
  const root = await createRoot();
  root.render(<Elements />);
  root.render(<Widgets />, () => {});
  void root.app.X;
  await root.unmount();

  // the option bag, and a root that borrows a connection rather than owning
  const other = await createRoot({
    display: ':1',
    onXError: (err) => void err.message,
    onUncaughtError: (error, info) => void [error, info.componentStack],
    onDisconnect: (reason, err) => void [reason, err?.message],
  });
  await other.unmount();
  const borrowing = await createRoot({ app: root.app });
  await borrowing.unmount();

  // the backend ladder: auto (the default), or one by name
  const native = await createRoot({ backend: 'cocoa' });
  await native.unmount();
  await (
    await createRoot({
      backend: 'cocoa',
      cocoa: {
        presenter: 'surface',
        promote: false,
        frameInterval: 8,
        pumpInterval: 4,
        resizeWait: 0,
        paneStretch: 'never',
        screenPoll: 0,
        exitOnQuit: false,
      },
    })
  ).unmount();
  // @ts-expect-error -- not a presenter
  await createRoot({ cocoa: { presenter: 'metal' } });
  // @ts-expect-error -- when, not whether
  await createRoot({ cocoa: { paneStretch: false } });
  // @ts-expect-error -- milliseconds, and 0 for no clock at all
  await createRoot({ cocoa: { screenPoll: 'never' } });
  // the pacing default for every window of a root, both backends
  await (await createRoot({ frameRate: 'adaptive' })).unmount();
  await (
    await createRoot({ frameRate: { budget: 0.2, minFps: 15 } })
  ).unmount();
  // @ts-expect-error -- a preset name, a number or the three numbers
  await createRoot({ frameRate: true });
  await (await createRoot({ backend: 'auto' })).unmount();
  await (await createRoot({ backend: 'x11', display: ':1' })).unmount();
  // @ts-expect-error -- not a backend
  await createRoot({ backend: 'wayland' });

  // startup notification: on by default, three ways to say otherwise
  const off = await createRoot({ startupNotification: false });
  await off.unmount();
  const withId = await createRoot({ startupNotification: 'x_TIME1' });
  await withId.unmount();
  const manual = await createRoot({
    startupNotification: { id: 'x_TIME1', completeOn: 'manual' },
  });
  const when: number | null = launchTimestamp();
  void when;
  notifyStartupComplete();
  await manual.unmount();

  // @ts-expect-error — completeOn is a closed set
  await createRoot({ startupNotification: { completeOn: 'someday' } });

  // composition: the built-in table by default, and four ways to say
  // otherwise
  const composes: boolean = isDeadKeysym(0xfe51);
  void composes;
  const noCompose = await createRoot({ compose: false });
  await noCompose.unmount();
  const systemCompose = await createRoot({ compose: 'system' });
  await systemCompose.unmount();
  const ownCompose = await createRoot({
    compose: {
      file: '/usr/share/X11/locale/en_US.UTF-8/Compose',
      sequences: [[[XK_MULTI_KEY, 'l', 'd'], '\u{1F986}']],
    },
  });
  await ownCompose.unmount();

  // @ts-expect-error — compose takes a table, not a boolean either way
  await createRoot({ compose: true });

  // an offscreen surface, on whichever backend the app is: ntk's pixmap on
  // X11, a CG bitmap on cocoa, one shape
  const surface: Surface = new Surface(ownCompose.app, {
    width: 64,
    height: 32,
  });
  const sctx: Context2D = surface.getContext('2d');
  void sctx;
  // where a group faded on a surface is the cheap way to fade one
  const cheap: boolean | undefined = sctx.fadesSurfacesCheaply;
  const projected: boolean | undefined = sctx.drawImageProjected?.(
    null,
    [1, 0, 0, 0, 1, 0, 0.001, 0, 1],
  );
  void cheap;
  void projected;
  // an SVG filter graph run by the context, where it runs one
  const runs: ReadonlySet<string> | undefined = sctx.filterGraph?.primitives;
  const graph: FilterGraph = {
    width: 64,
    height: 32,
    matrix: [1, 0, 0, 1, 0, 0],
    primitives: [
      {
        kind: 'feturbulence',
        inputs: [],
        sub: [0, 0, 64, 32],
        space: 'linear',
        params: { bx: 0.05, by: 0.05, octaves: 2, fractal: true, seed: 7 },
      },
      {
        kind: 'fedisplacementmap',
        inputs: ['SourceGraphic', 0],
        sub: [0, 0, 64, 32],
        space: 'linear',
        params: { scale: 3.2, xc: 'R', yc: 'G' },
      },
      {
        kind: 'fecomponenttransfer',
        inputs: [null],
        sub: [0, 0, 64, 32],
        space: 'srgb',
        params: {
          funcs: [null, { type: 'linear', slope: 2 }, null, null],
        },
      },
      {
        kind: 'fespecularlighting',
        inputs: [2],
        sub: [0, 0, 64, 32],
        space: 'linear',
        params: {
          rgba: [1, 1, 1, 1],
          light: { kind: 'point', x: 10, y: 10, z: 40 },
        },
      },
    ],
    precision: 'float',
  };
  const node: FilterNode = graph.primitives[0];
  const support: FilterGraphSupport | undefined = sctx.filterGraph;
  const ran: boolean | undefined = sctx.drawFilterGraph?.(
    surface,
    graph,
    0,
    0,
    [surface],
  );
  // @ts-expect-error — the source is a Surface, not a context
  sctx.drawFilterGraph?.(sctx, graph, 0, 0);
  // @ts-expect-error — a colour space is srgb or linear
  const badSpace: FilterNode = { ...node, space: 'p3' };
  void runs;
  void support;
  void ran;
  void badSpace;
  surface.render((c: Context2D) => void c).clear();
  const survived: boolean = surface.copyWithin(
    { x: 0, y: 0, width: surface.width, height: surface.height },
    0,
    -8,
  );
  void survived;
  const budget: number = surface.bytes;
  void budget;
  surface.destroy();
  // @ts-expect-error — two formats, and a8 is one of them by name
  new Surface(ownCompose.app, { width: 1, height: 1, format: 'rgb24' });
  // @ts-expect-error — a size is not optional
  new Surface(ownCompose.app, { width: 1 });

  // the decoder <image> reads bytes with, for an element that draws its own
  // images: an Image, or a promise of one where the decode is not synchronous
  const decoded: DecodedImage = await decodeImageBytes(new Uint8Array(8));
  const rgba: Uint8Array = decoded.data;
  void [decoded.width, decoded.height, rgba];
  // @ts-expect-error — bytes, not a path: a file goes to <image src>
  decodeImageBytes('./logo.webp');

  // accelerators: the Latin keysym by default, and two ways to say otherwise
  const byLayout = await createRoot({ accelerators: 'layout' });
  await byLayout.unmount();
  const ownKeycodes = await createRoot({ accelerators: { 52: 'z', 54: 0x63 } });
  await ownKeycodes.unmount();
  // (a third name is caught at runtime rather than here: a string satisfies
  // `Record<number, string>`, since indexing one gives a string back)

  // focus comes back with a subtree that was hidden, unless an app says not
  const noRestore = await createRoot({ restoreFocusOnReveal: false });
  await noRestore.unmount();

  // @ts-expect-error — it is on or off, not a moment
  await createRoot({ restoreFocusOnReveal: 'reveal' });

  // StrictMode on the root itself, over REACT_X11_STRICT_MODE
  const strict = await createRoot({ strictMode: true });
  await strict.unmount();
  // @ts-expect-error — on or off, as the variable's 1 and 0 are spelled here
  await createRoot({ strictMode: 1 });

  // the desktop integrations, as a group and one at a time
  const noDesktop = await createRoot({ desktop: false });
  await noDesktop.unmount();
  const noAppearance = await createRoot({
    desktop: { appearance: false, a11y: true, globalMenu: false },
  });
  await noAppearance.unmount();

  // @ts-expect-error — no such integration
  await createRoot({ desktop: { notifications: false } });

  // @ts-expect-error — each one is on or off
  await createRoot({ desktop: { appearance: 'portal' } });

  root.render(<RawGl />);
  root.render(<Popup />, () => {});
  root.render(<AnchoredPopup />);
  root.render(<Events />);
  await root.unmount();

  // react-x11/debug — the protocol tracer
  const trace = startTrace({ sink: 'chrome', path: '/tmp/t.json' });
  const everything = startTrace();
  const one = startTrace({ app: root.app, seq2stack: true });
  const stats = trace.stop();
  const n: number = stats.requests + stats.bytesOut + stats.replies;
  const perOpcode: Map<string, number> = everything.stop().byOpcode;
  // @ts-expect-error — not a sink
  startTrace({ sink: 'xml' });
  void [n, perOpcode, one.stats.errors, one.stop()];
}

// the things a display can be asked about, all plain booleans — about the
// machine and the compositor, the backend this connection got, what that
// backend draws controls with, whether it can host another app's window and
// whether a <glarea>'s children are drawn above its surface
function _Supports() {
  const canBlend: boolean = useSupports('transparency');
  const shaders: boolean = useSupports('shaders');
  const bezels: boolean = useSupports('nativeControls');
  const embedding: boolean = useSupports('embedding');
  const overlay: boolean = useSupports('glOverlay');
  const playback: boolean = useSupports('mediaPlayback');
  // @ts-expect-error — not a feature useSupports knows
  useSupports('webgpu');
  // @ts-expect-error — a taskbar surface is a *desktop* capability, not a
  // property of the display: useDesktopCapability('launcher').features
  useSupports('thumbnailToolbar');
  void [canBlend, shaders, bezels, embedding, overlay, playback];
  return null;
}

// <video>: a sink the application decodes into, everywhere; a file the
// platform plays, where useSupports('mediaPlayback') says so
function _Video() {
  const app = useApp();
  const frames = useVideoFrames({ width: 1280, height: 720, format: 'NV12' });
  const formats: readonly ('NV12' | 'I420' | 'BGRA')[] =
    frames.preferredFormats;
  frames.push([new Uint8Array(1280 * 720), new Uint8Array(1280 * 360)], {
    time: 0.04,
  });
  frames.push(new Uint8Array(1280 * 720 * 1.5), { strides: [1280, 1280] });
  const bgra: VideoFrames = createVideoFrames(app, {
    width: 320,
    height: 180,
    colorSpace: 'bt601',
    range: 'full',
  });
  const version: number = bgra.version;
  const time: number | null | undefined = frames.frame?.time;
  // @ts-expect-error — YUY2 is not a format a sink takes
  useVideoFrames({ width: 2, height: 2, format: 'YUY2' });
  // @ts-expect-error — a sink's size is not optional
  createVideoFrames(app, { format: 'BGRA' });
  void [formats, version, time, VIDEO_FORMATS];
  return (
    <box>
      <video
        frames={frames}
        poster="./poster.png"
        style={{ width: '100%', aspectRatio: 16 / 9, objectFit: 'cover' }}
        onLoadedMetadata={({ width, height, duration }) =>
          void [width, height, duration]
        }
        aria-label="preview"
      />
      <video
        src="file:///tmp/clip.mp4"
        autoPlay
        muted
        loop
        volume={0.5}
        playbackRate={1.5}
        paused={false}
        onTimeUpdate={({ currentTime }) => void currentTime}
        onEnded={() => {}}
        onError={(err) => {
          if (err instanceof NoMediaPlaybackError) void err.code;
        }}
      />
      <image src="./logo.png" style={{ objectFit: 'contain' }} />
      {/* @ts-expect-error — 'stretch' is CSS's background-size, not object-fit */}
      <video frames={frames} style={{ objectFit: 'stretch' }} />
      {/* @ts-expect-error — frames is a sink, not raw bytes */}
      <video frames={new Uint8Array(4)} />
    </box>
  );
}

// <audio>: the platform's player without a picture, and no style to give it
function _Audio() {
  const voice = useRef<AudioElementNode>(null);
  voice.current?.seek(voice.current.duration / 2);
  return (
    <box>
      <audio
        ref={voice}
        src="https://example.com/read-aloud.mp3"
        paused={false}
        volume={0.8}
        onLoadedMetadata={({ duration }) => void duration}
        onTimeUpdate={({ currentTime, node }) =>
          void [currentTime, node.paused]
        }
        onEnded={() => {}}
        onError={(err) => {
          if (err instanceof NoMediaPlaybackError) void err.code;
        }}
      />
      {/* @ts-expect-error — it takes no room, and no style */}
      <audio src="./blip.wav" style={{ width: 10 }} />
      {/* @ts-expect-error — no poster: there is nothing to see */}
      <audio src="./blip.wav" poster="./x.png" />
    </box>
  );
}

// the clipboard facade: groups, options, and the two read contracts
function _Clip() {
  const app = useApp();
  const clipboard = useClipboard();
  async function go() {
    await clipboard.writeText('hi');
    await clipboard.write({ 'text/html': '<b>hi</b>', 'text/plain': 'hi' });
    await clipboard.writeText('sel', { selection: 'PRIMARY', time: 12 });
    const text: string = await clipboard.readText();
    const rich: string | Uint8Array | null = await clipboard.read('text');
    const png = await clipboard.read('image/png', { timeout: 500 });
    const files = await clipboard.readFiles();
    const first: string | undefined = files[0]?.path;
    const offered: string[] = await clipboard.targets();
    const stop = await clipboard.watch((ev) => {
      const empty: boolean = ev.owner === 0;
      const count: number | undefined = ev.changeCount;
      void [empty, count];
    });
    const stop2 = await clipboard.watch('PRIMARY', () => {});
    stop();
    stop2();
    await clipboard.clear('PRIMARY');
    void [app, text, rich, png, first, offered];
  }
  void go;
  return null;
}

// the two selection timestamps, straight off what useApp() hands back
function _SelectionTime() {
  const app = useApp();
  async function own(wid: number, selection: number) {
    // there was a user action, so ICCCM wants that event's own time
    const when: number | undefined = lastInputTime(app);
    app.X.SetSelectionOwner(wid, selection, when);
    // and there was not, so ask the server rather than writing CurrentTime
    const now: number = await serverTime(app);
    app.X.SetSelectionOwner(wid, selection, now);
  }
  void own;
  return null;
}

// the global menu: a component drawing its own bar, delegating like MenuBar
function _GlobalMenu() {
  const menus = [{ label: 'File', items: [{ label: 'Quit' }] }];
  const exported: boolean = useGlobalMenu(menus, {
    onSelect: (item) => void item.label,
    onAboutToShow: (item) => void item.items,
  });
  if (exported) return null; // the panel has it
  return <MenuBar menus={menus} globalMenu={false} />;
}

// custom URI schemes: registration, the two inbound events, and the raise
function _DeepLinks() {
  const win = useRef<NtkWindow | null>(null);

  useAppOpen((uris, ctx) => {
    const first: string = uris[0];
    // `null` is a real answer, and it is what activateWindow takes
    const when: number | null = ctx.timestamp;
    const raw: unknown = ctx.platformData['desktop-startup-id'];
    activateWindow(win, { timestamp: when });
    void [first, raw, ctx.startupId, ctx.activationToken];
  });
  useAppActivate(
    (ctx) => void activateWindow(win, { timestamp: ctx.timestamp }),
  );

  async function go() {
    const app = await registerApplication({
      appId: 'com.example.myapp',
      schemes: ['com.example.myapp'],
      onOpen: (uris) => void uris,
      onAction: (name, params) => void [name, params],
    });
    // null until it is checked — there may be no session bus
    if (app?.role === 'secondary') return;
    const path: string | undefined = app?.objectPath;
    await app?.release();

    // @ts-expect-error — role is a closed set
    void (app?.role === 'tertiary');
    // @ts-expect-error — appId is required
    await registerApplication({ schemes: ['com.example.myapp'] });

    const stop = onAppOpen(() => {});
    stop();

    const issued: boolean = activateWindow();
    const badged: boolean = await setBadge(3);
    await setBadge('•', { app: undefined });
    await setBadge(null);
    useBadge(badged ? 2 : 0);
    useLauncherMenu([
      { label: 'New', onSelect: () => {} },
      { type: 'separator' },
    ]);
    useLauncherMenu(null);
    // the deprecated alias is still typed, because an app on it still compiles
    useDockMenu([{ label: 'New', onSelect: () => {} }]);
    const tray: { available: boolean } = useTray({
      icon: 'bell.badge',
      tooltip: 'Notifications',
      menu: [{ label: 'Open', onSelect: () => {} }],
    });
    useTray({ title: '3', onClick: (ev) => void ev.x, template: false });
    useTray(null);
    // @ts-expect-error — an icon is a symbol name or PNG bytes
    useTray({ icon: 42 });
    void tray.available;
    // issue #594: whether `available` is an answer yet
    const settled: boolean = useTray({ icon: 'waveform' }).settled;
    const probed: boolean = useDesktopCapability('tray').settled;
    void settled;
    void probed;
    const status: PermissionStatus = await permissionStatus('camera');
    await requestPermission('automation', { target: 'com.apple.finder' });
    const opened: boolean = await openPrivacySettings('full-disk-access');
    const rung: 'cocoa' | null = permissionBackend();
    const mic = usePermission('microphone');
    mic.request().then((s: PermissionStatus) => s);
    void mic.available;
    const calendarGrant = usePermission('calendars', { access: 'write-only' });
    const granted: PermissionStatus = calendarGrant.status;
    void granted;
    // @ts-expect-error — the two levels are the only ones
    usePermission('calendars', { access: 'read-only' });
    void opened;
    void rung;
    void status;
    void NoPermissionServiceError;
    // @ts-expect-error — not a kind
    await permissionStatus('bluetooth');
    const banner: NotificationHandle = await notify({
      summary: 'Export finished',
      body: 'report.pdf',
      urgency: 'normal',
      actions: [{ key: 'open', label: 'Open' }],
      onAction: (key: string) => void key,
      onClose: (reason: NotificationCloseReason) => void reason,
    });
    await banner.update({ body: 'opened' });
    await banner.close();
    const notifRung: NotificationBackend | null = await notificationBackend();

    // --- the desktop's calendar ---------------------------------------
    const rungHere: CalendarBackend | null = await calendarBackend();
    void rungHere;
    const desktop: DesktopCalendar | null = await desktopCalendar();
    if (desktop) {
      const found: DesktopCalendarInfo[] = await desktop.listCalendars();
      const result: EventsResult = await desktop.eventsBetween(
        new Date(),
        new Date(),
        { calendars: found },
      );
      const days: Map<string, DesktopEvent[]> = byDay(result.events);
      void days.get(dayKey(new Date()));
      const stop = await desktop.watch(
        new Date(),
        new Date(),
        (change: CalendarChange) => void change.kind,
      );
      await stop();
      const grant: PermissionStatus = await desktop.access();
      void grant;
      await desktop.close();
    }
    const week = useDesktopCalendarEvents({
      from: new Date(),
      to: new Date(),
      watch: true,
    });
    const state: DesktopCalendarStatus = week.status;
    void state;
    void week.byDay.get('2026-09-08');
    void week.openSettings();
    void CalendarAccessError;
    void NoCalendarServiceError;
    // @ts-expect-error — a range is two dates, and both are required
    useDesktopCalendarEvents({ from: new Date() });
    const notifier = useNotifier({ urgency: 'low' });
    void notifier.available;
    void notifier.backend;
    void notifRung;
    void NoNotificationServiceError;
    // @ts-expect-error — a summary is required
    await notify({ body: 'no summary' });
    // @ts-expect-error — not an urgency
    await notify({ summary: 'x', urgency: 'loud' });
    activateWindow(0x1a00007, { timestamp: null, source: 2 });
    // @ts-expect-error — EWMH names two source indications
    activateWindow(win, { source: 3 });
    void [path, issued];
  }
  void go;
  return null;
}

// the bus floor: the hooks, the imperative pair, and the `required` overload
function _Bus() {
  const session: BusHandle = useSessionBus();
  const system = useSystemBus();

  // The terse path has to type-check on its own — no `status` in sight.
  if (!session.bus) return null;

  const status: BusStatus = session.status;
  const name: string | null = session.uniqueName;
  const why: BusUnavailableError | undefined = system.cause;
  const kind: BusKind | undefined = why?.kind;
  session.retry();

  async function go() {
    // The default answers null, so the null check is not optional.
    const ref = await sessionBus();
    if (ref) {
      const bus: MessageBus = ref.bus;
      const unique: string = ref.uniqueName;
      const names: string[] = await bus.listNames();
      // Anything else on the dbus-native surface stays reachable.
      await bus.exportInterface({}, '/org/example', {});
      await ref.release();
      void [unique, names];
    }
    // @ts-expect-error — null until it is checked
    (await systemBus()).release();

    // `required` narrows away the null.
    const required: BusRef = await sessionBus({ required: true });
    await required[Symbol.asyncDispose]();

    await closeBus('session');
    // @ts-expect-error — not a bus
    await closeBus('accessibility');
  }
  void go;
  return null;
}

// the file dialog: the ladder, the options, and what cancel looks like
function _Files() {
  const win = useRef<NtkWindow | null>(null);
  const {
    openFile: open,
    saveFile: save,
    selectFolder,
  } = useFileDialog({
    parentWindow: win,
  });

  async function go() {
    const files: string[] | null = await open({
      multiple: true,
      filters: [
        { name: 'Text', extensions: ['txt', 'md'] },
        { name: 'Images', mimeTypes: ['image/png'] },
      ],
      defaultFolder: '/tmp',
      acceptLabel: 'Import',
    });
    // Cancelling is `null`, not a throw — the terse path has to type-check.
    if (!files) return;
    const target: string | null = await save({ defaultName: 'out.md' });
    const dirs: string[] | null = await selectFolder();

    // The bare functions, for host-side code with no component to hang off.
    const bare: string[] | null = await openFile({ backend: 'builtin' });
    await openFile({ backend: 'cocoa', parentWindow: null });
    const backend: FileDialogBackend = await fileDialogBackend();
    // @ts-expect-error — not a rung
    await openFile({ backend: 'zenity' });
    // @ts-expect-error — a filter needs a name
    await openFile({ filters: [{ extensions: ['txt'] }] });

    try {
      await saveFile();
    } catch (err) {
      if (err instanceof NoFileDialogError) {
        const why: unknown = err.cause;
        void why;
      }
    }
    void [target, dirs, bare, backend];
  }
  void go;
  return null;
}

// the eyedropper: hex-or-null, the rung report, and the hook's render state
function _Eyedropper() {
  const win = useRef<NtkWindow | null>(null);
  const { pick, supported, picking } = useEyedropper({
    parentWindow: win,
    backend: 'x11',
  });

  async function go() {
    // Cancelling is `null`, not a throw — same contract as the file dialog.
    const hex: string | null = await pick();
    if (hex) hex.toUpperCase();

    // The bare function for host-side code; `app` is how the X11 rung is
    // reached without a tree.
    const signal: AbortSignalLike = {
      aborted: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    const bare: string | null = await pickScreenColor({
      parentWindow: 0x1a00007,
      signal,
    });
    const rung: ScreenColorBackend | null = await screenColorBackend();
    // macOS's system sampler is a rung like the others, nameable for a kiosk
    await pickScreenColor({ backend: 'cocoa' });
    // @ts-expect-error — not a rung: the screen is the one thing an app
    // cannot draw itself, so there is no built-in picker to fall back to
    await pickScreenColor({ backend: 'builtin' });
    // @ts-expect-error — the hook binds the tree's connection itself
    pick({ app: undefined });

    const version: number = await portalVersion(
      'org.freedesktop.portal.Screenshot',
    );

    try {
      await pickScreenColor({ backend: 'portal' });
    } catch (err) {
      if (err instanceof NoScreenColorError) {
        const why: unknown = err.cause;
        void why;
      }
    }
    void [bare, rung, supported, picking, version];
  }
  void go;
  return null;
}

/** The system hooks: the machine around the app. */
function _System() {
  const win = useRef(null);

  const { screens, primary, workArea, virtual, source }: Screens = useScreens();
  const first: Screen | undefined = screens[0];
  // `name` is null until RandR answers, so it is not assignable to `string`.
  const name: string | null = first?.name ?? null;
  const hz: number | null = first?.refreshRate ?? null;
  const turned: 0 | 90 | 180 | 270 = first?.rotation ?? 0;
  // @ts-expect-error — the screen list is read-only
  screens.push(first!);
  void [primary, workArea, virtual, source, name, hz, turned];

  // No argument infers the window; a ref is the exact form.
  const state: WindowState = useWindowState();
  const exact: WindowState = useWindowState(win);
  const states: readonly WindowStateName[] = state.states;
  const desktop: number | null = state.desktop;
  // Wayland's frame-callback liveness; true everywhere else.
  const presenting: boolean = state.presenting;
  void presenting;
  // @ts-expect-error — `visible` is a boolean, not a rect
  const bad: object = exact.visible;
  void [states, desktop, bad];

  // The same two forms, and all zeros where the system keeps its title bar.
  const bar: TitleBar = useTitleBar();
  const inRef: TitleBar = useTitleBar(win);
  const inset: number = bar.insetLeft + bar.insetRight + inRef.height;
  void [inset, bar.overlay];
  void (
    <window titleBar="overlay" titleBarHeight={46}>
      <box style={{ windowDrag: 'drag' }}>
        <box style={{ windowDrag: 'no-drag' }} />
      </box>
    </window>
  );
  // @ts-expect-error — 'system' or 'overlay'
  void (<window titleBar="hidden" />);
  // @ts-expect-error — 'drag' or 'no-drag'
  void (<box style={{ windowDrag: 'none' }} />);

  const away: boolean = useIdle(5 * 60_000);
  useKeepAwake(away, 'Rendering');
  // The reason is optional.
  useKeepAwake(false);
  // @ts-expect-error — a timeout is required, and is a number
  useIdle();

  // an accelerator that is not in a menu, on the menus' chord vocabulary
  useAccelerator([['Control', 'K']], (ev) => void ev.keysym);
  useAccelerator([['F2'], ['Control', 'Shift', 'P']], () => {}, {
    enabled: false,
  });
  const paletteScope = useRef<DrawnNode | null>(null);
  useAccelerator([['Control', 'K']], () => {}, { scope: paletteScope });
  const chord: boolean = matchesShortcut(
    { keysym: keysymFromName('s'), ctrlKey: true },
    [['Control', 'S']],
  );
  void chord;
  // …matched the way the menus match it: `Control` is ⌘ on the Cocoa backend
  const asTheMenusDo: boolean = matchesShortcut(
    { keysym: keysymFromName('s'), metaKey: true },
    [['Control', 'S']],
    { primary: primaryModifier(useApp()) },
  );
  void asTheMenusDo;
  matchesShortcut({ keysym: 0x73 }, [['Control', 'S']], { primary: 'Super' });
  // @ts-expect-error — the primary is a modifier token, and only these two
  matchesShortcut({ keysym: 0x73 }, [['Control', 'S']], { primary: 'Meta' });

  const keys: KeyboardState = useKeyboardState();
  const layout: string | null = keys.layout;
  const layouts: readonly string[] = keys.layouts;
  void [keys.capsLock, keys.numLock, keys.group, layout, layouts];

  const feel: DesktopSettings = useDesktopSettings();
  const blinkFor: number = feel.caretBlink ? feel.caretBlinkMs : 0;
  // where the numbers came from: a settings daemon, the settings portal
  // (Wayland), the macOS accessibility panel (reduce motion only), a test,
  // or nobody
  const feelSource: 'xsettings' | 'portal' | 'macos' | 'test' | null =
    feel.source;
  void feelSource;
  // whether anything should move at all
  const moving: boolean = feel.animations;
  void [
    feel.doubleClickMs,
    feel.doubleClickDistance,
    feel.dragThreshold,
    blinkFor,
    moving,
  ];

  const { locale, direction, weekStartsOn, timeZone }: SystemLocale =
    useLocale();
  const rtl: boolean = direction === 'rtl';
  void [locale, weekStartsOn, timeZone, rtl];

  return <window ref={win} width={400} height={300} />;
}

/** Fonts an app opens for itself (#346). */
function _Fonts({ path }: { path: string | null }) {
  const app = useApp();

  // reading one: nothing about the app changes
  const face: Font = openFont(app, '/usr/share/fonts/Inter.ttf');
  const cap: number | null = face.metrics(30).capHeight;
  const variable: boolean = Object.keys(face.variationAxes).length > 0;
  const covered: boolean = face.hasGlyph(0x20b8);
  void [cap, variable, covered, face.familyName, face.fk.namedVariations];

  // loading one: the family comes back rather than being invented
  const { family }: LoadedFont = loadFont(app, '/usr/share/fonts/Inter.ttf');
  const aliased = loadFont(app, new Uint8Array(), {
    family: 'preview',
    weight: 700,
    style: 'italic',
    postscriptName: 'Inter-Bold',
  });
  void aliased.font.postscriptName;

  // and from a component, where a null source is an answer
  const picked: LoadedFont | null = useFont(path);
  // @ts-expect-error — null when nothing is picked, so it has to be checked
  const bad: string = picked.family;
  void bad;

  return (
    <text style={{ fontFamily: picked?.family ?? family }}>Handgloves</text>
  );
}

/** The imperative twins, for host-side code with no component to hang off. */
async function _SystemImperative() {
  const release: () => void = await keepAwake({ reason: 'Exporting' });
  release();
  await keepAwake();
  const here: SystemLocale = systemLocale();
  // @ts-expect-error — the snapshot is read-only
  here.locale = 'fr-FR';
}

// react-x11/refresh — the hot-reload pair
async function _Refresh() {
  const unsubscribe = onReload((event: ReloadEvent) => {
    const urls: string[] = event.urls;
    const applied: boolean = event.refreshed;
    void [urls, applied];
  });
  unsubscribe();
  performReactRefresh();

  const options: RefreshOptions = {
    extensions: ['.jsx'],
    ignore: (path) => path.includes('/stores/'),
    jsxRuntime: 'classic',
    prelude: ['globalThis.__TOOL__ = true'],
  };
  await registerRefresh(options);
  // @ts-expect-error — only the classic runtime is supported
  await registerRefresh({ jsxRuntime: 'automatic' });
  const transformer = await createTransformer(options);
  const hot: boolean = transformer.matches('/app/App.jsx');
  const { code } = transformer.transform('export {}', '/app/App.jsx');
  void [hot, code, transformer.preludeLineCount];

  const stop = onTransform(({ filename, error }: TransformEvent) => {
    const failed: string | null = error
      ? `${filename}: ${error.message}`
      : null;
    void failed;
  });
  stop();
}

void _Refresh;
void _System;
void _SystemImperative;
void _Files;
void _Bus;
void _DeepLinks;
void _Clip;
void main;
void grow;
void _div;
void _img;
void _classy;
void Document;
void _badSelectable;
void _badSelectionHandler;
void _badSlider;
void _badTabs;
void _badTabContent;

// `react-x11/yoga` — the engine, for a package that implements a layout
// algorithm of its own (@react-x11/components' <Html> and its `display: flex`).
// An *element* never needs this: measureContent speaks in words.
import { Yoga as LayoutYoga, loadLayout } from 'react-x11/yoga';
const _engine: Promise<unknown> = loadLayout().then(() => {
  const node = LayoutYoga.Node.create();
  node.setWidth(120);
  node.calculateLayout(120, 40, LayoutYoga.DIRECTION_LTR);
  const w: number = node.getComputedWidth();
  node.freeRecursive();
  return w;
});
// the flat enum constants are numbers
const _edge: number = LayoutYoga.EDGE_LEFT;

// `<Frame>` — a pane in its own process (docs/frame.md), and the context
// that follows the app into it.
import { Frame, createFrameContext, isFramed, useFrameClose } from 'react-x11';
import type {
  FrameError,
  FrameHandle,
  FrameTransport,
  FrameTransportOptions,
} from 'react-x11';

const Session = createFrameContext('session', { user: null as string | null });
const _sessionValue: { user: string | null } = Session.use();

function _Panes() {
  const handle = useRef<FrameHandle>(null);
  useFrameClose(async () => {});
  const framed: boolean = isFramed();
  return (
    <Session.Provider value={{ user: 'me' }}>
      <window>
        <Frame
          ref={handle}
          src="/abs/path/to/pane.js"
          props={{ rows: [1, 2, 3], onPick: (row: number) => void row }}
          style={{ flexGrow: 1 }}
          bridge={['react-x11:theme', 'session']}
          // the pane's process: its heap bounded, a variable set and one
          // taken away
          execArgv={['--max-old-space-size=256']}
          env={{ PANE_MODE: 'sandbox', HOME: undefined }}
          // a pane stuck for 5 s is ended; `false` watches none
          watchdog={5000}
          fallback={({ error, restart }) => (
            <text onMouseDown={restart}>
              {error?.message ?? String(framed)}
            </text>
          )}
          onStarted={({ pid, windowId }) => void [pid, windowId]}
          onExit={({ code, signal, expected }) => void [code, signal, expected]}
        />
        {/* an embeddable window never maps itself */}
        <window embeddable width={200} height={100} />
        {/* hidden: realized and laid out, never mapped while true */}
        <window hidden width={200} height={100} />
        <popup hidden x={0} y={0} />
      </window>
    </Session.Provider>
  );
}
// a custom transport is the test seam; the shape is public
const _loopback: FrameTransport = {
  send: () => {},
  onMessage: () => () => {},
  onExit: () => () => {},
};
const _err: FrameError = Object.assign(new Error('x'), { phase: 'load' });
// a transport is handed the flags and the environment to start the pane with
const _forkYourOwn = (options: FrameTransportOptions): FrameTransport => {
  const flags: readonly string[] = options.execArgv;
  const home: string | undefined = options.env.HOME;
  void [flags, home, options.src, options.display];
  return _loopback;
};
const _withTransport = <Frame src="/abs/pane.js" transport={_forkYourOwn} />;
// @ts-expect-error — an environment variable is a string, or undefined
const _badEnv = <Frame src="/abs/pane.js" env={{ PORT: 8080 }} />;
// @ts-expect-error — src is required
const _badFrame = <Frame props={{}} />;
void _Panes;
void _loopback;
void _err;
void _badFrame;
void _withTransport;
void _badEnv;
void _sessionValue;

import {
  noteRecentDocument,
  useJumpList,
  useRecentDocument,
  useThumbnailToolbar,
} from '../../src/index.js';
import type { DesktopBackend } from '../../src/index.js';

// ---------------------------------------------------------------------------
// The Windows taskbar's surfaces, and the capability that reports them. The
// hooks are called unconditionally — they do nothing where the backend has
// none — so the branch is on a feature and never on a platform.
function _Taskbar() {
  const launcher = useDesktopCapability('launcher');
  const backend: DesktopBackend | null = launcher.backend;
  const canToolbar: boolean | undefined = launcher.features.thumbnailToolbar;
  const canTasks: boolean | undefined = launcher.features.tasks;
  const canRecent: boolean | undefined = launcher.features.recentDocuments;

  useThumbnailToolbar(
    canToolbar
      ? [
          { id: 'prev', tooltip: 'Previous', enabled: false },
          {
            id: 'play',
            label: 'Play',
            icon: { data: new Uint8Array(4), width: 1, height: 1 },
            dismissOnClick: true,
          },
          { id: 'next', tooltip: 'Next', icon: 'C:/icons/next.ico' },
        ]
      : null,
    (id: string) => void id,
  );
  useJumpList(canTasks ? [{ title: 'New window', arguments: '--new' }] : null);
  useRecentDocument(canRecent ? 'C:/Music/a.flac' : null);
  const noted: boolean = noteRecentDocument('C:/Music/a.flac');

  // @ts-expect-error — a button is reported by its own id, which is required
  useThumbnailToolbar([{ tooltip: 'Previous' }]);
  // @ts-expect-error — a task is a title and arguments, never a callback
  useJumpList([{ title: 'New window', onSelect: () => {} }]);

  void [backend, noted];
  return null;
}
void _Taskbar;

// ---- react-x11/create: the scaffolder behind `npm create react-x11` ----
import { CreateError, createApp, runCreate } from 'react-x11/create';
{
  const dir: string = createApp('my-app', { install: false, manager: 'pnpm' });
  const code: number = runCreate(['my-app'], { command: 'create-react-x11' });
  void [dir, code, CreateError];
  // @ts-expect-error — not a package manager this knows how to run
  createApp('my-app', { manager: 'cargo' });
}

// ---- media capture: devices, tracks, the screen, audio out ----
import {
  captureScreenshot,
  createAudioFrames,
  displaySources,
  enumerateDevices,
  getDisplayMedia,
  getUserMedia,
  MediaStream,
  MediaStreamTrack,
  NoAudioOutputError,
  OverconstrainedError,
  useDisplayMedia,
  useMediaDevices,
  useUserMedia,
  watchDevices,
} from 'react-x11';
import type { MediaDeviceInfo, MediaStatus, Screenshot } from 'react-x11';
function _Media() {
  const { cameras, settled } = useMediaDevices();
  const first: MediaDeviceInfo | undefined = cameras[0];
  const call = useUserMedia({
    video: {
      deviceId: first?.deviceId,
      width: 1280,
      frameRate: { ideal: 30, max: 60 },
    },
    audio: { echoCancellation: true, sampleRate: 16000, channelCount: 1 },
  });
  const status: MediaStatus = call.status;
  const share = useDisplayMedia({ video: { frameRate: 30 }, audio: 'system' });
  const caps = useDesktopCapability('screenCapture');
  const enumerate: boolean | undefined = caps.features.enumerate;
  const camera = useDesktopCapability('camera');
  const preview: boolean | undefined = camera.features.nativePreview;
  // other applications' sound: a device of its own kind, opened as a
  // microphone is
  const { systemAudio } = useMediaDevices();
  const zoom = systemAudio.find((s) => s.appId === 'us.zoom.xos');
  const playing: boolean | undefined = zoom?.playing;
  const notes = useUserMedia(
    { audio: { deviceId: 'system-audio', sampleRate: 16000, channelCount: 1 } },
    { start: false },
  );
  const loopback = useDesktopCapability('systemAudio');
  const perApp: boolean | undefined = loopback.features.applications;
  const meeting = useDisplayMedia({ audio: { appId: 'us.zoom.xos' } });
  const sound = usePermission('system-audio-recording');
  // @ts-expect-error — one application is named by its appId
  useDisplayMedia({ audio: { bundleId: 'us.zoom.xos' } });
  // @ts-expect-error — a constraint is a number or a range, not a CSS length
  useUserMedia({ video: { width: '1280px' } });
  // @ts-expect-error — not a capability
  useDesktopCapability('webcam');
  void [settled, status, enumerate, preview, playing, notes, perApp, meeting];
  void sound;
  return (
    <box>
      <video srcObject={call.stream} style={{ objectFit: 'cover' }} />
      <video srcObject={share.stream} />
      <audio srcObject={call.stream} muted volume={0.5} sinkId="default" />
      <box onClick={share.start}>
        <text>Share</text>
      </box>
      {/* @ts-expect-error — srcObject is a MediaStream, not a URL */}
      <video srcObject="camera://0" />
    </box>
  );
}
void _Media;
async function _MediaPromises(app: unknown) {
  const devices: MediaDeviceInfo[] = await enumerateDevices({ app });
  const off: () => void = watchDevices(() => {}, { app });
  const stream: MediaStream = await getUserMedia({ video: true }, { app });
  const [track]: MediaStreamTrack[] = stream.getVideoTracks();
  track.enabled = false;
  await track.applyConstraints({ width: { exact: 640 } });
  const stop: () => void = track.onFrame((frame) => {
    void [frame.planes, frame.strides, frame.format, frame.time];
  });
  const width: number | undefined = track.getSettings().width;
  const both = new MediaStream([...stream.getTracks(), track.clone()]);
  const screen = await getDisplayMedia({ source: 'screen:0' }, { app });
  const sources = await displaySources({
    app,
    thumbnail: { width: 160, height: 90 },
  });
  const windowTitle: string | undefined = sources.find(
    (s) => s.kind === 'window',
  )?.title;
  const appOfWindow: string | undefined = sources[0]?.appId;
  const window = await getDisplayMedia({
    source: 'window:42',
    video: { width: 1280, frameRate: 15, cursor: 'never' },
  });
  void [windowTitle, appOfWindow, window];
  const shot: Screenshot = await captureScreenshot({
    app,
    source: sources[0]?.id,
    region: { x: 0, y: 0, width: 100, height: 100 },
  });
  const png: Uint8Array = shot.png();
  const sink = createAudioFrames(app, { sampleRate: 16000, channels: 1 });
  sink.push([new Float32Array(160)]);
  const queued: number = sink.queued;
  try {
    await getUserMedia({ video: { width: { min: 8000 } } });
  } catch (err) {
    if (err instanceof OverconstrainedError) void err.constraint;
    if (err instanceof NoAudioOutputError) void err.code;
  }
  // @ts-expect-error — a track is made by getUserMedia, not constructed
  new MediaStreamTrack();
  void [devices, off, stop, width, both, screen, png, queued];
}
void _MediaPromises;

// Draw lists — canvas commands run by a context in one call
// (docs/elements.md, "Draw lists").
import {
  DRAW_OP,
  batchesDrawLists,
  createDrawList,
  drawList as runDrawList,
} from 'react-x11';
const _drawListScene = (
  <canvas
    onDraw={(ctx) => {
      if (!batchesDrawLists(ctx)) return;
      const list = createDrawList(4096);
      list.beginPath();
      list.arc(10, 10, 4, 0, Math.PI * 2);
      list.setFillColor(1, 0, 0, 0.5);
      list.fill('evenodd');
      list.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      list.lineCap = 'round';
      list.stroke();
      const ran: number = runDrawList(ctx, list);
      const raw: number | undefined = ctx.drawList?.(
        new Float64Array([DRAW_OP.FILL_RECT, 0, 0, 1, 1]),
      );
      // @ts-expect-error — a cap the format has no number for
      list.lineCap = 'nub';
      void [ran, raw];
    }}
  />
);
void _drawListScene;
