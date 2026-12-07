// Video coded a frame at a time — H.264 and HEVC encoded and decoded one
// frame at a time, for real-time video: a WebRTC sender and receiver, a
// recorder, WebCodecs in a page. A player (src/mediaplayback.js) plays a whole
// file; this hands a codec one frame and gives its bytes back.
//
// A ladder, as every desktop service here, and found by capability: a rung
// is `app.videoCodecs`, an object with `capabilities()`, `encoder(config)`
// and `decoder(config)`. Today:
//
//   1. **Cocoa** (src/cocoa/videocodecs.js) — VideoToolbox, over
//      @windowkit/appkit's per-frame verbs: H.264 and HEVC, in hardware
//      where the machine has it, in a `<Frame>` pane as much as in a window.
//   2. **The fake** `react-x11/test` installs (src/testing/videocodecs.js).
//
// Windows' rung is Media Foundation's MFTs through @windowkit/win32, still to
// be written. X11 and Wayland have none: a codec a person installs is the
// application's to bring (react-x11-components' docs/prd-platform-codecs.md
// has OpenH264 that way), and nothing here downloads one.
//
// The platform's codec is the point. It is licensed with the platform, it
// runs in hardware, and it needs no binary in the application; a codec
// compiled into the application is the application's licence question.
//
// **Annex-B in and out.** An encoder's frames are start-code delimited, with
// the parameter sets (SPS and PPS, or VPS, SPS and PPS) in front of every key
// frame, and a decoder takes one access unit so: what an RTP packetizer, a
// WebRTC encoded transform and an MPEG-TS muxer take. Pictures are I420.
//
// **One answer a frame, in order.** `encode` and `decode` are promises: the
// coded frame or the picture, or null for a frame the codec let go. A decode
// that rejects is a receiver's cue to ask for a key frame.

import { liveApps } from '../trace-registry.js';

/** The app to ask when the caller did not say: the one there is, or the
 *  one showing a window. */
function soleApp() {
  const apps = liveApps();
  if (apps.length <= 1) return apps[0] ?? null;
  const showing = apps.filter((app) => (app._rootChildren ?? []).length > 0);
  return showing.length === 1 ? showing[0] : null;
}

/**
 * The app's video codecs: `{ name, capabilities(), encoder(config),
 * decoder(config) }`, or null where it has none — X11, Wayland, the mock, a
 * Mac whose bridge has no VideoToolbox verbs. Synchronous, so a caller can
 * say what it offers before it opens anything (WebRTC's `getCapabilities`
 * answers at once).
 */
export function videoCodecs(app = soleApp()) {
  return app?.videoCodecs ?? null;
}
