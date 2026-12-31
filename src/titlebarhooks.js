// `useTitleBar()` — how much of a window's title bar the app is drawing, and
// what of it is taken.

import {
  useCallback,
  useLayoutEffect,
  useReducer,
  useSyncExternalStore,
} from 'react';

import { useAppOrNull } from './appcontext.js';
import { NO_TITLE_BAR } from './titlebar.js';
import { useTopLevelWindow } from './windowid.js';
import { nodeOf } from './windowstate.js';

const none = () => NO_TITLE_BAR;

/**
 * The window's title bar, where the app draws in it.
 *
 * ```jsx
 * const bar = useTitleBar();
 *
 * <window titleBar="overlay" titleBarHeight={40}>
 *   <box style={{ height: bar.height, paddingLeft: bar.insetLeft }}>…</box>
 * </window>
 * ```
 *
 * | | |
 * | --- | --- |
 * | `overlay` | the app is drawing in the title bar; false wherever it cannot |
 * | `height` | the bar's, to draw into; 0 without an overlay |
 * | `insetLeft`, `insetRight` | to keep clear of the window buttons; 0 in full screen, where there are none |
 *
 * Without an overlay every number is 0, so a tree written for one renders
 * under the system's title bar unchanged.
 *
 * With no argument it reads the window the component is in, inferred the way
 * `useTopLevelWindow()` infers it. Pass a ref to be certain.
 */
export function useTitleBar(ref = null) {
  const app = useAppOrNull();
  const owner = useTopLevelWindow();
  const windowOf = useCallback(
    () => (nodeOf(app, ref) ?? nodeOf(app, owner))?.window,
    [app, ref, owner],
  );
  const subscribe = useCallback(
    (onChange) => windowOf()?.onTitleBarChange?.(onChange) ?? (() => {}),
    [windowOf],
  );
  const read = useCallback(
    () => windowOf()?.titleBarState?.() ?? NO_TITLE_BAR,
    [windowOf],
  );
  const bar = useSyncExternalStore(subscribe, read, none);
  // The window is made in the commit, after this rendered, so the first
  // render saw none: read it again before anything is painted, or the first
  // frame draws under the window buttons.
  const [, again] = useReducer((n) => n + 1, 0);
  useLayoutEffect(() => {
    if (read() !== bar) again();
  });
  return bar;
}
