// The legacy text properties of an X11 window — `WM_NAME`, the title every
// pre-EWMH tool reads (`xprop`, `xdotool search --name`, `wmctrl -l`, an old
// window manager) — encoded the way Xlib's `Xutf8TextListToTextProperty`
// encodes them under `XStdICCTextStyle`, which is what GTK does:
//
//  - **`STRING`** when every character is in Latin-1, which ICCCM defines
//    `STRING` as;
//  - **`COMPOUND_TEXT`** otherwise, with each run of characters past Latin-1
//    in a UTF-8 segment (`ESC % G` … `ESC % @`, ISO 2022's switch to UTF-8 and
//    back, which Xlib, GTK and Qt all decode).
//
// Pure: a string in, the property's type name and bytes out.
//
// ntk's `setTitle` writes `WM_NAME` as `STRING` whatever the title holds, and
// a JavaScript string written as Latin-1 keeps each UTF-16 unit's low byte:
// an em dash, U+2014, became 0x14, so "Counter.tsx — error" read back as
// "Counter.tsx \024 error" and a search by title found only the frame the
// window manager had named from `_NET_WM_NAME`. The node writes the property
// again where ntk got it wrong (nodes/window/hints.js, `_writeWmName`).

const ESC = 0x1b;
// ESC % G and ESC % @: into UTF-8, and back to the ISO 2022 state compound
// text starts in, where GL is ASCII and GR is Latin-1's upper half
const INTO_UTF8 = [ESC, 0x25, 0x47];
const OUT_OF_UTF8 = [ESC, 0x25, 0x40];
const REPLACEMENT = 0x3f; // '?'

/**
 * Whether ICCCM lets a byte stand in `STRING` and in compound text's
 * Latin-1 state: the graphic characters, tab and newline. The other
 * controls — and C1, which Latin-1 leaves unassigned — are replaced.
 */
function graphic(code) {
  return (
    code === 0x09 ||
    code === 0x0a ||
    (code >= 0x20 && code <= 0x7e) ||
    (code >= 0xa0 && code <= 0xff)
  );
}

/** Whether `text` fits `STRING`, which is Latin-1. */
export function isLatin1(text) {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0xff) return false;
  }
  return true;
}

/**
 * `text` as a legacy X text property: `{ type, data }`, `type` the name of
 * the property type's atom (`'STRING'` or `'COMPOUND_TEXT'`) and `data` the
 * bytes, format 8.
 */
export function textProperty(text) {
  const value = String(text ?? '');
  if (isLatin1(value)) {
    const data = Buffer.alloc(value.length);
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      data[i] = graphic(code) ? code : REPLACEMENT;
    }
    return { type: 'STRING', data };
  }
  const bytes = [];
  let inUtf8 = false;
  // by code point, so a pair of surrogates is one character in the segment
  for (const char of value) {
    const code = char.codePointAt(0);
    if (code <= 0xff) {
      if (inUtf8) bytes.push(...OUT_OF_UTF8);
      inUtf8 = false;
      bytes.push(graphic(code) ? code : REPLACEMENT);
    } else {
      if (!inUtf8) bytes.push(...INTO_UTF8);
      inUtf8 = true;
      // a lone surrogate comes out as U+FFFD, which is still a character
      bytes.push(...Buffer.from(char, 'utf8'));
    }
  }
  if (inUtf8) bytes.push(...OUT_OF_UTF8);
  return { type: 'COMPOUND_TEXT', data: Buffer.from(bytes) };
}
