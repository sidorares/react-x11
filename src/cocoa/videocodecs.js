// Video coded a frame at a time on macOS: the rung src/media/videocodecs.js
// asks, over @windowkit/appkit's VideoToolbox verbs (appkit's
// src/videocodec.mm) — H.264 and HEVC, encoded and decoded one frame at a
// time for real-time video, where a player (src/cocoa/player.js) plays a
// whole file. `CocoaApp.videoCodecs` is this object, and it is there only
// where the bridge has the verbs, so an older bridge answers no codecs rather
// than failing at the first frame.
//
// Three things worth knowing:
//
//   - **No AppKit, no UI thread.** VideoToolbox needs no window server and
//     no NSApplication, so the verbs run on the calling thread — a worker's
//     in threaded mode — and a `<Frame>` pane has its own codecs, where its
//     capture and its players have to ask the host. Frames never cross a
//     process.
//   - **One answer a frame, in order.** The bridge answers each frame once,
//     in the order they went in (a call's streams have no frames out of
//     order), so each `encode` and `decode` is a promise taken off the front
//     of a queue as the answers come.
//   - **Annex-B in and out**, with the parameter sets in front of every key
//     frame: what an RTP packetizer and an encoded transform take, so nothing
//     downstream converts.

/** Has `native` the verbs to code video a frame at a time? */
export function canCodeVideo(native) {
  return (
    typeof native?.videoCodecSupport === 'function' &&
    typeof native.createVideoEncoder === 'function' &&
    typeof native.createVideoDecoder === 'function'
  );
}

const CODECS = new Set(['h264', 'hevc']);

function closedError() {
  const err = new Error('the codec is closed');
  err.name = 'AbortError';
  return err;
}

/**
 * Answers taken off the front as the bridge sends them. The bridge's
 * callback holds no reference to the queue's owner beyond this, and a codec
 * closed with frames on their way rejects them.
 */
class Answers {
  constructor() {
    this._pending = [];
    this.closed = false;
  }

  /** A promise for the next frame handed over. */
  push() {
    return new Promise((resolve, reject) => {
      this._pending.push({ resolve, reject });
    });
  }

  /** The bridge's answer to the oldest frame still waiting. */
  answer(err, value, shape) {
    const next = this._pending.shift();
    if (!next) return;
    if (err) next.reject(err);
    else if (!value || value.dropped) next.resolve(null);
    else next.resolve(shape(value));
  }

  /** The frame just pushed was refused at the call: its promise goes. */
  refused(err) {
    const last = this._pending.pop();
    last?.reject(err);
  }

  close() {
    this.closed = true;
    const pending = this._pending;
    this._pending = [];
    for (const p of pending) p.reject(closedError());
  }
}

class CocoaVideoEncoder {
  constructor(native, config) {
    this._native = native;
    this._answers = new Answers();
    this.config = { ...config };
    this._id = native.createVideoEncoder(this.config, (err, out) =>
      this._answers.answer(err, out, (o) => ({
        data: o.data,
        key: !!o.key,
        time: o.time,
      })),
    );
  }

  /**
   * One frame: `{ format: 'I420' | 'NV12', width, height, planes, strides }`
   * at the encoder's size, copied before this returns. Resolves to `{ data,
   * key, time }`, or null for a frame the encoder let go.
   */
  encode(frame, time, { key = false } = {}) {
    if (this._answers.closed) return Promise.reject(closedError());
    const answer = this._answers.push();
    let took;
    try {
      took = this._native.videoEncode(this._id, frame, time, { key });
    } catch (err) {
      this._answers.refused(err);
      return answer;
    }
    // false: closed underneath, and no answer comes; a refusal throws above
    if (!took) this._answers.refused(closedError());
    return answer;
  }

  /** New rates, for the frames after this. */
  configure({ bitRate, maxBitRate, frameRate } = {}) {
    if (this._answers.closed) return;
    const rates = {};
    if (bitRate != null) rates.bitRate = bitRate;
    if (maxBitRate != null) rates.maxBitRate = maxBitRate;
    if (frameRate != null) rates.frameRate = frameRate;
    this._native.videoEncoderConfigure(this._id, rates);
    Object.assign(this.config, rates);
  }

  close() {
    if (this._answers.closed) return;
    this._native.closeVideoEncoder(this._id);
    this._answers.close();
  }
}

class CocoaVideoDecoder {
  constructor(native, config) {
    this._native = native;
    this._answers = new Answers();
    this.config = { ...config };
    this._id = native.createVideoDecoder(this.config, (err, pic) =>
      this._answers.answer(err, pic, (p) => ({
        format: p.format,
        width: p.width,
        height: p.height,
        planes: p.planes,
        strides: p.strides,
        time: p.time,
      })),
    );
  }

  /**
   * One access unit, Annex-B. Resolves to the picture, I420, or null for a
   * frame the decoder let go; rejects where it did not decode, which is the
   * caller's cue to ask its sender for a key frame.
   */
  decode(data, time) {
    if (this._answers.closed) return Promise.reject(closedError());
    const answer = this._answers.push();
    let took;
    try {
      took = this._native.videoDecode(this._id, data, time);
    } catch (err) {
      this._answers.refused(err);
      return answer;
    }
    if (!took) this._answers.refused(closedError());
    return answer;
  }

  close() {
    if (this._answers.closed) return;
    this._native.closeVideoDecoder(this._id);
    this._answers.close();
  }
}

/** `CocoaApp.videoCodecs`: VideoToolbox's H.264 and HEVC. */
export class CocoaVideoCodecs {
  constructor(native) {
    this._native = native;
    this._support = null;
  }

  /** The bridge's backend name, for a caller's stats. */
  get name() {
    return 'VideoToolbox';
  }

  /**
   * What can be encoded and decoded, synchronously: `{ encode, decode }`,
   * each `[{ codec, profiles, hardware }]`. Asked of the bridge once: the
   * machine's codecs do not change while it runs.
   */
  capabilities() {
    this._support ??= this._native.videoCodecSupport() ?? {};
    const copy = (rows) =>
      (rows ?? []).map((r) => ({
        codec: r.codec,
        profiles: [...(r.profiles ?? [])],
        hardware: !!r.hardware,
      }));
    return {
      encode: copy(this._support.encode),
      decode: copy(this._support.decode),
    };
  }

  /** An encoder, or a TypeError for a codec this has not. */
  encoder(config) {
    checkCodec(config, 'encoder', this.capabilities().encode);
    return new CocoaVideoEncoder(this._native, config);
  }

  decoder(config) {
    checkCodec(config, 'decoder', this.capabilities().decode);
    return new CocoaVideoDecoder(this._native, config);
  }
}

function checkCodec(config, what, rows) {
  const codec = config?.codec;
  if (!CODECS.has(codec) || !rows.some((r) => r.codec === codec)) {
    throw new TypeError(
      `videoCodecs: no ${codec ?? 'codec'} ${what} here (has ${
        rows.map((r) => r.codec).join(', ') || 'none'
      })`,
    );
  }
}
