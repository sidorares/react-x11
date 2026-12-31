// First, before anything else in the package: on macOS it moves the app
// onto a worker before the app's own code runs (src/bootstrap.js).
import './bootstrap.js';

export { createRoot, Renderer } from './Reconciler.js';
export { createStyles, flattenStyle } from './styles.js';
export {
  BLEND_MODES,
  DRAW_OP,
  DRAW_OP_ARGS,
  DrawList,
  LINE_CAPS,
  LINE_JOINS,
  batchesDrawLists,
  createDrawList,
  drawList,
  replayDrawList,
} from './drawlist.js';
export {
  windowIdOf,
  useWindowId,
  windowHandleOf,
  useWindowHandle,
  useTopLevelWindow,
} from './windowid.js';
export { launchTimestamp, notifyStartupComplete } from './startup.js';
export { activateWindow } from './activate.js';
export { lastInputTime, serverTime } from './inputtime.js';
export {
  onAppActivate,
  onAppOpen,
  registerApplication,
} from './application.js';
export { useAppActivate, useAppOpen } from './apphooks.js';
export {
  setBadge,
  setLauncherMenu,
  setProgress,
  setQuicklist,
  setUrgent,
} from './launcher.js';
export {
  useBadge,
  useDockMenu,
  useLauncherMenu,
  useProgress,
} from './launcherhooks.js';
export { useTray } from './trayhooks.js';
// The Windows taskbar's own surfaces. Exported unconditionally and inert
// where the backend has none — `useDesktopCapability('launcher').features`
// carries `tasks`, `thumbnailToolbar` and `recentDocuments`, so an app
// branches on what this desktop has rather than on the platform.
export {
  noteRecentDocument,
  useJumpList,
  useRecentDocument,
  useThumbnailToolbar,
} from './taskbarhooks.js';
export {
  CAPABILITIES,
  NO_CAPABILITY,
  desktopCapability,
} from './capabilities.js';
export { useDesktopCapability } from './desktopcapabilityhooks.js';
export {
  NoPermissionServiceError,
  openPrivacySettings,
  permissionBackend,
  permissionStatus,
  requestPermission,
} from './permissions.js';
export { usePermission } from './permissionhooks.js';
export {
  NoNotificationServiceError,
  notificationBackend,
  notify,
} from './notifications.js';
export { useNotifier } from './notificationhooks.js';
export {
  CalendarAccessError,
  NoCalendarServiceError,
  byDay,
  calendarBackend,
  dayKey,
  desktopCalendar,
} from './desktopcalendar.js';
export { useDesktopCalendarEvents } from './desktopcalendarhooks.js';
export { parseUriList } from './transfer.js';
export { useApp, useClipboard, useSupports } from './appcontext.js';
export {
  createVideoFrames,
  VIDEO_FORMATS,
  VideoFrames,
} from './videoframes.js';
export { useVideoFrames } from './videohooks.js';
export {
  createLayerSurface,
  isLayerSurface,
  LayerSurface,
} from './layersurface.js';
export { NoMediaPlaybackError, canPlayMediaType } from './mediaplayback.js';
// Media capture: devices, tracks, the screen, and audio out
// (design/architecture/media-capture.md, docs/media.md).
export {
  captureScreenshot,
  displaySources,
  enumerateDevices,
  getDisplayMedia,
  getUserMedia,
  watchDevices,
} from './media/capture.js';
export { MediaStream, MediaStreamTrack } from './media/stream.js';
// Video coded a frame at a time by the platform (src/media/videocodecs.js).
export { videoCodecs } from './media/videocodecs.js';
export { OverconstrainedError } from './media/errors.js';
export {
  AudioFrames,
  createAudioFrames,
  NoAudioOutputError,
} from './media/audioframes.js';
export {
  useDisplayMedia,
  useMediaDevices,
  useUserMedia,
} from './media/hooks.js';
export { BusUnavailableError, closeBus, sessionBus, systemBus } from './bus.js';
export { announce } from './a11y.js';
// the standard Undo/Cut/Copy/Paste menu, for an element that edits or
// selects text of its own — `<textinput>`'s own menu is a caller of it
export {
  closeEditMenu,
  editMenuOpen,
  openEditMenu,
} from './nodes/editmenupopup.js';
export { useSessionBus, useSystemBus } from './bushooks.js';
export { REGISTRAR_NAME, useGlobalMenu } from './globalmenu.js';
export {
  NoPortalError,
  PortalCancelledError,
  hasService,
  portalRequest,
  portalVersion,
} from './portal.js';
export {
  NoFileDialogError,
  fileDialogBackend,
  openFile,
  saveFile,
  selectFolder,
} from './filedialog.js';
export { useFileDialog } from './filedialoghooks.js';
export {
  NoScreenColorError,
  pickScreenColor,
  screenColorBackend,
} from './screencolor.js';
export { useEyedropper } from './screencolorhooks.js';
export { systemAppearance } from './appearance.js';
export { useSystemAppearance } from './appearancehooks.js';
export { useScreens } from './screenshooks.js';
export { useScale } from './scalehooks.js';
export { useWindowState } from './windowstate.js';
export { useTitleBar } from './titlebarhooks.js';
export { keepAwake } from './idle.js';
export { useIdle, useKeepAwake } from './idlehooks.js';
export { useKeyboardState } from './keyboardstatehooks.js';
// menu accelerators, and the same chord vocabulary for a shortcut that is
// not in a menu (#351)
export { matchesShortcut } from './accelerators.js';
export { useAccelerator } from './acceleratorhooks.js';
export { useDesktopSettings } from './desktopsettingshooks.js';
// what the app itself remembers between launches (#592)
export { createSettings } from './settings.js';
export { loadFont, openFont } from './fonts.js';
export { useFont } from './fonthooks.js';
export { systemLocale } from './locale.js';
export { useLocale } from './localehooks.js';
export {
  useDropTarget,
  useDragSource,
  Select,
  Tabs,
  Table,
  SplitPane,
  ThemeProvider,
  useDirection,
  useTheme,
  Icon,
  icons,
  iconNames,
  iconSize,
  Button,
  PasswordInput,
  Checkbox,
  Radio,
  RadioGroup,
  Switch,
  ProgressBar,
  Slider,
  Tooltip,
  Dialog,
  MenuBar,
  ContextMenu,
  useAnchor,
  useAnchorTracking,
  anchorArea,
  anchorRect,
  anchorScreenRect,
  centerRect,
  screenRect,
} from './components/index.js';

// A pane of this application in its own process, and the context bridge
// that follows the app into it (docs/frame.md). `useFrameClose`/`isFramed`
// are the pane's side, exported here so a module can be a pane and an
// application with one import.
export { Frame } from './frame/index.js';
export { createFrameContext } from './frame/env.js';
export { isFramed, useFrameClose } from './frame/lifecycle.js';

import { createRoot } from './Reconciler.js';

export default { createRoot };
