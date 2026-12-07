/**
 * Media capture: cameras, microphones, the screen, and audio out
 * (docs/media.md). The web's nouns — constraint dictionaries, `kind`
 * strings, error names, a minimal `MediaStream` — with React's verbs:
 * acquisition is hook state, frames come off a track by callback.
 */

import type { VideoColorSpace, VideoFormat, VideoRange } from './video.js';

/** What `enumerateDevices` lists a device as. `'systemaudio'` is other
 * applications' sound, which the web has no kind for: `system-audio` (every
 * application but this one) and `system-audio:<appId>` (one), opened with
 * `getUserMedia({ audio: { deviceId } })`. */
export type MediaDeviceKind =
  'videoinput' | 'audioinput' | 'audiooutput' | 'systemaudio';

/** A range a setting can take, both ends known. */
export interface MediaRange {
  min: number;
  max: number;
}

/** What a device can run at: a range per number, a list per choice. A
 * field left out is a setting the device does not have. */
export interface MediaTrackCapabilities {
  deviceId?: string;
  groupId?: string;
  width?: MediaRange;
  height?: MediaRange;
  aspectRatio?: MediaRange;
  frameRate?: MediaRange;
  facingMode?: string[];
  resizeMode?: string[];
  sampleRate?: MediaRange;
  sampleSize?: MediaRange;
  channelCount?: MediaRange;
  latency?: MediaRange;
  echoCancellation?: boolean[];
  autoGainControl?: boolean[];
  noiseSuppression?: boolean[];
}

/** What a track runs at: the size and rate a camera actually delivers, the
 * rate samples arrive at, whether echo cancellation engaged. */
export interface MediaTrackSettings {
  deviceId?: string;
  groupId?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  frameRate?: number;
  facingMode?: string;
  resizeMode?: string;
  sampleRate?: number;
  sampleSize?: number;
  channelCount?: number;
  latency?: number;
  echoCancellation?: boolean;
  autoGainControl?: boolean;
  noiseSuppression?: boolean;
  /** A screen track's: what it captures. */
  displaySurface?: 'monitor' | 'window';
  /** A screen track's: whether the pointer is drawn in. */
  cursor?: 'always' | 'never';
}

/** A preference (a bare value, `ideal`) or a requirement (`exact`, `min`,
 * `max`). */
export type ConstrainNumber =
  number | { exact?: number; ideal?: number; min?: number; max?: number };
export type ConstrainString =
  string | string[] | { exact?: string | string[]; ideal?: string | string[] };
export type ConstrainBoolean = boolean | { exact?: boolean; ideal?: boolean };

/** A camera's constraints: Media Capture and Streams' names and forms. */
export interface VideoTrackConstraints {
  deviceId?: ConstrainString;
  groupId?: ConstrainString;
  width?: ConstrainNumber;
  height?: ConstrainNumber;
  aspectRatio?: ConstrainNumber;
  frameRate?: ConstrainNumber;
  facingMode?: ConstrainString;
  resizeMode?: ConstrainString;
}

/** A microphone's constraints. `sampleRate` and `channelCount` are
 * delivered as asked where `audioInput`'s `resample` feature is true —
 * `{ sampleRate: 16000, channelCount: 1 }` for a speech model. A `deviceId`
 * of `'system-audio'`, or `'system-audio:<appId>'`, asks for other
 * applications' sound instead: only a `'systemaudio'` device answers it, and
 * a microphone never stands in. */
export interface AudioTrackConstraints {
  deviceId?: ConstrainString;
  groupId?: ConstrainString;
  sampleRate?: ConstrainNumber;
  sampleSize?: ConstrainNumber;
  channelCount?: ConstrainNumber;
  latency?: ConstrainNumber;
  echoCancellation?: ConstrainBoolean;
  autoGainControl?: ConstrainBoolean;
  noiseSuppression?: ConstrainBoolean;
}

export type MediaTrackConstraints = VideoTrackConstraints &
  AudioTrackConstraints;

/** What `getUserMedia` asks for: `true` for a kind at its defaults. */
export interface MediaStreamConstraints {
  video?: boolean | VideoTrackConstraints;
  audio?: boolean | AudioTrackConstraints;
}

/** A device, as `enumerateDevices` and `useMediaDevices` list it. Names are
 * there before any permission, and ids are the same next launch. */
export interface MediaDeviceInfo {
  readonly deviceId: string;
  /** Shared by the devices of one piece of hardware, where the platform
   * says; `''` otherwise. */
  readonly groupId: string;
  readonly kind: MediaDeviceKind;
  readonly label: string;
  readonly isDefault: boolean;
  readonly capabilities: MediaTrackCapabilities;
  /** A `'systemaudio'` device's application — a bundle id on macOS. */
  readonly appId?: string;
  /** A `'systemaudio'` device's: whether it is making a sound now. */
  readonly playing?: boolean;
}

/** One frame of video off a track: `VideoFrames.push`'s shape. The planes
 * are the source's until the next frame; what keeps one copies it. */
export interface MediaVideoFrame {
  format: VideoFormat;
  width: number;
  height: number;
  planes: Uint8Array[];
  strides: number[];
  /** Seconds, on the source's clock. */
  time: number;
  colorSpace: VideoColorSpace;
  range: VideoRange;
}

/** A chunk of audio off a track: planar floats from -1 to 1, a channel an
 * array. Read until the next chunk. */
export interface MediaAudioData {
  sampleRate: number;
  channels: Float32Array[];
  frames: number;
  /** Seconds, on the source's clock. */
  time: number;
}

/** One kind of media from one source. Made by `getUserMedia`,
 * `getDisplayMedia` and `clone()`, never constructed by an app. */
export class MediaStreamTrack {
  private constructor();
  readonly id: string;
  readonly kind: 'video' | 'audio';
  readonly label: string;
  readonly readyState: 'live' | 'ended';
  /** The source gives nothing for now — the camera taken by another app,
   * the lid closed. Not the app's to set. */
  readonly muted: boolean;
  /** False: no frames reach `onFrame`, and an element showing it shows
   * nothing. The source keeps running. */
  enabled: boolean;
  getSettings(): MediaTrackSettings;
  getCapabilities(): MediaTrackCapabilities;
  getConstraints(): MediaTrackConstraints;
  /** Moves the track to the source that runs at these settings. Rejects
   * with `OverconstrainedError` and changes nothing where a requirement
   * cannot be met. */
  applyConstraints(constraints?: MediaTrackConstraints): Promise<void>;
  /** Ends it, and the source with it where this was the last track over
   * it. */
  stop(): void;
  /** Another track over the same source. */
  clone(): MediaStreamTrack;
  /** Frames while it is live, enabled and not muted — the newest video
   * frame, every audio chunk. Answers the unsubscribe. */
  onFrame(fn: (frame: MediaVideoFrame & MediaAudioData) => void): () => void;
  /** `readyState`, `muted`, `enabled` or the settings changed. Answers the
   * unsubscribe. */
  onChange(fn: () => void): () => void;
}

/** A set of tracks: what `getUserMedia` resolves with, and what
 * `<video srcObject>` and `<audio srcObject>` take. */
export class MediaStream {
  constructor(tracks?: MediaStreamTrack[] | MediaStream);
  readonly id: string;
  /** Whether any track is live. */
  readonly active: boolean;
  getTracks(): MediaStreamTrack[];
  getVideoTracks(): MediaStreamTrack[];
  getAudioTracks(): MediaStreamTrack[];
  getTrackById(id: string): MediaStreamTrack | null;
  addTrack(track: MediaStreamTrack): void;
  removeTrack(track: MediaStreamTrack): void;
  clone(): MediaStream;
  /** A track added or removed, or one of them changed. Answers the
   * unsubscribe. */
  onChange(fn: () => void): () => void;
}

/** A required constraint no device can meet, named by `constraint`. A
 * `DOMException` at runtime, as a browser's is. */
export class OverconstrainedError extends Error {
  readonly name: 'OverconstrainedError';
  readonly constraint: string;
}

/** Which app to ask, where a process has more than one. */
export interface MediaCaptureOptions {
  app?: unknown;
  /** Aborts a request still waiting: it rejects with `AbortError`. */
  signal?: { readonly aborted: boolean };
}

/** The cameras, microphones and speakers there are now; `[]` where nothing
 * can list them. */
export declare function enumerateDevices(options?: {
  app?: unknown;
}): Promise<MediaDeviceInfo[]>;

/** `fn` whenever a device comes or goes; answers the unsubscribe. */
export declare function watchDevices(
  fn: () => void,
  options?: { app?: unknown },
): () => void;

/**
 * A camera, a microphone or both. Rejects with a `DOMException` named as a
 * browser's: `NotFoundError`, `NotAllowedError`, `NotReadableError`,
 * `AbortError` — or an {@link OverconstrainedError}.
 */
export declare function getUserMedia(
  constraints: MediaStreamConstraints,
  options?: MediaCaptureOptions,
): Promise<MediaStream>;

/** A screen or a window `displaySources` listed. */
export interface DisplaySource {
  id: string;
  kind: 'screen' | 'window';
  /** A screen's name, or a window's as a picker shows it: its application's
   * and its title. */
  name: string;
  primary?: boolean;
  /** A window's own title, its application's id and its process, where the
   * display says (macOS). */
  title?: string;
  appId?: string;
  pid?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Straight RGBA, no larger than asked; where `thumbnail` was asked and
   * `features.thumbnails` is true. */
  thumbnail?: { width: number; height: number; data: Uint8ClampedArray } | null;
}

/** The screens and windows there are to capture, where the display lets
 * them be listed (`features.enumerate`); `[]` otherwise. */
export declare function displaySources(options?: {
  app?: unknown;
  types?: ('screen' | 'window')[];
  thumbnail?: { width: number; height: number };
}): Promise<DisplaySource[]>;

/** What `getDisplayMedia` asks for. */
export interface DisplayMediaRequest {
  /** The rate at most and the size to fit in, the aspect kept — a width or a
   * height alone sets the other — and whether the pointer is drawn. */
  video?:
    | true
    | {
        frameRate?: number;
        width?: number;
        height?: number;
        cursor?: 'always' | 'never';
      };
  /** The system's sound (`true` is the same), or one application's, best
   * effort: a stream without an audio track is the answer where the display
   * cannot give it. Sound alone is `getUserMedia({ audio: { deviceId:
   * 'system-audio' } })`. */
  audio?: boolean | 'system' | { appId: string };
  /** A `displaySources()` id: no picker. */
  source?: string;
}

/** A screen or a window. Shows the system picker where there is one; a
 * user who chooses nothing rejects it with `NotAllowedError`. */
export declare function getDisplayMedia(
  request?: DisplayMediaRequest,
  options?: { app?: unknown },
): Promise<MediaStream>;

/** One picture of the screen. */
export interface Screenshot {
  width: number;
  height: number;
  /** Straight RGBA, `getImageData`'s shape. */
  data: Uint8ClampedArray;
  /** The same, as a PNG file's bytes (a `Buffer`). */
  png(): Uint8Array;
}

/** A screen, a window or a part of one, read once. */
export declare function captureScreenshot(options?: {
  app?: unknown;
  /** A `displaySources()` id; the primary screen when left out. */
  source?: string;
  /** Within the source, in its own pixels. */
  region?: { x: number; y: number; width: number; height: number };
  /** Draw the pointer in, where the display can. */
  cursor?: boolean;
}): Promise<Screenshot>;

/** Nothing on this display can play audio. */
export class NoAudioOutputError extends Error {
  readonly name: 'NoAudioOutputError';
  readonly code: 'ENOAUDIOOUTPUT';
}

export interface AudioFramesOptions {
  /** Samples a second; 48000 when left out. A sink does not resample. */
  sampleRate?: number;
  /** 2 when left out. */
  channels?: number;
  /** An `audiooutput` device's id; the default output when left out. */
  deviceId?: string;
}

/** Where audio goes to be heard: planar floats, queued, nothing dropped. */
export class AudioFrames {
  readonly sampleRate: number;
  readonly channels: number;
  readonly closed: boolean;
  /** Seconds the device has played, by its own clock. */
  readonly currentTime: number;
  /** Seconds from leaving the queue to being heard. */
  readonly latency: number;
  /** Seconds pushed and not yet played. */
  readonly queued: number;
  /** One `Float32Array` a channel, or `{ channels, frames, sampleRate }` as
   * a microphone's chunks arrive. Copied before it returns. */
  push(
    data:
      | Float32Array[]
      | { channels: Float32Array[]; frames?: number; sampleRate?: number },
  ): void;
  close(): void;
}

/** A sink on the system's output. Throws {@link NoAudioOutputError} where
 * there is none. */
export declare function createAudioFrames(
  app: unknown,
  options?: AudioFramesOptions,
): AudioFrames;

/** {@link useMediaDevices}' answer. */
export interface MediaDevicesState {
  readonly devices: readonly MediaDeviceInfo[];
  readonly cameras: readonly MediaDeviceInfo[];
  readonly microphones: readonly MediaDeviceInfo[];
  readonly speakers: readonly MediaDeviceInfo[];
  /** Other applications' sound: `system-audio` first, then one per
   * application, kept current as they start, quit and make a sound. */
  readonly systemAudio: readonly MediaDeviceInfo[];
  /** False on the first frame, until the list has been read. */
  readonly settled: boolean;
}

/** The devices there are, kept current as they come and go. */
export declare function useMediaDevices(): MediaDevicesState;

/** What a stream request is doing, as render state. */
export type MediaStatus =
  | 'idle'
  | 'prompt'
  | 'pending'
  | 'live'
  | 'denied'
  | 'unavailable'
  | 'error'
  | 'ended';

/** {@link useUserMedia}'s and {@link useDisplayMedia}'s answer. */
export interface MediaRequestState {
  readonly status: MediaStatus;
  /** While `'live'`, and `'ended'`. */
  readonly stream: MediaStream | null;
  /** While `'denied'`, `'unavailable'` or `'error'`. */
  readonly error: Error | null;
  start(): void;
  stop(): void;
}

/** A camera, a microphone or both, opened when the component mounts and
 * again when the constraints change; `{ start: false }` waits for
 * `start()`. The tracks stop when it unmounts. */
export declare function useUserMedia(
  constraints: MediaStreamConstraints,
  options?: { start?: boolean },
): MediaRequestState;

/** A screen or a window, opened on `start()` — or on mount with
 * `{ start: true }`. */
export declare function useDisplayMedia(
  request?: DisplayMediaRequest,
  options?: { start?: boolean },
): MediaRequestState;

// --- video coded a frame at a time (src/media/videocodecs.js) ---------------

/** A codec `videoCodecs` codes: H.264 or HEVC. */
export type VideoCodecName = 'h264' | 'hevc';

/** One codec in one direction: its profiles, and whether hardware runs it. */
export interface VideoCodecCapability {
  codec: VideoCodecName;
  /** H.264's `'constrained-baseline'`, `'baseline'`, `'main'`, `'high'`;
   *  HEVC's `'main'`. */
  profiles: string[];
  hardware: boolean;
}

export interface VideoEncoderConfig {
  codec: VideoCodecName;
  /** `'constrained-baseline'` by default for H.264, `'main'` for HEVC. */
  profile?: string;
  width: number;
  height: number;
  frameRate?: number;
  /** Bits a second, on average. */
  bitRate?: number;
  /** Bits a second, at most over any second. */
  maxBitRate?: number;
  /** Frames between key frames when none is asked for; 3600 by default. */
  keyFrameInterval?: number;
  /** H.264 slices held under this many bytes, for RTP's packetization mode
   *  0, where the encoder honours it. */
  maxSliceBytes?: number;
  /** Low-latency rate control and no frame held back; true by default. */
  realTime?: boolean;
  hardware?: 'prefer' | 'require' | 'deny';
}

/** A picture: I420, plane by plane. */
export interface VideoCodecFrame {
  format: 'I420' | 'NV12';
  width: number;
  height: number;
  planes: Uint8Array[];
  strides: number[];
}

/** A coded frame: Annex-B, with the parameter sets in front of a key frame. */
export interface EncodedVideoFrame {
  data: Uint8Array;
  key: boolean;
  /** The number the frame was handed in with. */
  time: number;
}

export interface VideoCodecEncoder {
  readonly config: VideoEncoderConfig;
  /** One frame at the encoder's size, copied before this returns: its
   *  bytes, or null where the encoder let it go. `key` asks for a key
   *  frame. */
  encode(
    frame: VideoCodecFrame,
    time: number,
    options?: { key?: boolean },
  ): Promise<EncodedVideoFrame | null>;
  configure(rates: {
    bitRate?: number;
    maxBitRate?: number;
    frameRate?: number;
  }): void;
  /** Frames still on their way reject with an `AbortError`. */
  close(): void;
}

export interface VideoCodecDecoder {
  readonly config: { codec: VideoCodecName };
  /** One access unit, Annex-B: its picture, or null where the decoder let
   *  it go. A rejection is a receiver's cue to ask for a key frame. */
  decode(
    data: Uint8Array,
    time: number,
  ): Promise<(VideoCodecFrame & { format: 'I420'; time: number }) | null>;
  close(): void;
}

/** An app's video codecs. */
export interface VideoCodecs {
  /** `'VideoToolbox'`, or a test's `'fake'`. */
  readonly name: string;
  /** What can be encoded and decoded, answered at once. */
  capabilities(): {
    encode: VideoCodecCapability[];
    decode: VideoCodecCapability[];
  };
  /** Throws a TypeError for a codec it has not. */
  encoder(config: VideoEncoderConfig): VideoCodecEncoder;
  decoder(config: { codec: VideoCodecName }): VideoCodecDecoder;
}

/** H.264 and HEVC coded a frame at a time by the platform — VideoToolbox on
 *  macOS — or null where the app has no such codecs (X11, Wayland, the
 *  mock, an older bridge). `app` defaults to the one there is. */
export declare function videoCodecs(app?: unknown): VideoCodecs | null;
