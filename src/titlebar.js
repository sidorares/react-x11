// What a window says of its title bar, shared by the hook and the backends
// that can draw in one.

/** No overlay: the system's title bar, or none to speak of. */
export const NO_TITLE_BAR = Object.freeze({
  overlay: false,
  height: 0,
  insetLeft: 0,
  insetRight: 0,
});

/**
 * `{ overlay, height, insetLeft, insetRight }` in logical pixels, from the
 * bar's height and the rectangle of the window buttons in a window `width`
 * across. `buttons` is null where there are none (full screen). Each inset
 * holds the buttons and, beyond them, the margin they have before them.
 */
export function titleBarState({ height, buttons }, width) {
  let insetLeft = 0;
  let insetRight = 0;
  if (buttons) {
    const right = width - buttons.x - buttons.width;
    if (buttons.x <= right) insetLeft = buttons.x * 2 + buttons.width;
    else insetRight = right * 2 + buttons.width;
  }
  return Object.freeze({ overlay: true, height, insetLeft, insetRight });
}

export const sameTitleBar = (a, b) =>
  a.overlay === b.overlay &&
  a.height === b.height &&
  a.insetLeft === b.insetLeft &&
  a.insetRight === b.insetRight;
