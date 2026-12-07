// Video coded a frame at a time (src/media/videocodecs.js): the ladder
// answers null on an app with no codecs and the app's rung where it has one;
// the Cocoa rung (src/cocoa/videocodecs.js) over a recording bridge — present
// only where the bridge has VideoToolbox's verbs, its capabilities copied,
// one answer a frame in order, a dropped frame null, a frame refused at the
// call rejected alone, a closed codec's frames an AbortError — and over the
// real bridge, where it has the verbs, an encode and a decode that come back
// as they went in; and react-x11/test's fake, whose bytes are shaped like the
// codec's.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { videoCodecs } from '../src/index.js';
import { createMockApp, fakeVideoCodecs } from '../src/testing/index.js';
import { CocoaVideoCodecs, canCodeVideo } from '../src/cocoa/videocodecs.js';
import { loadNative } from '../src/cocoa/native.js';
import { fakeCocoaApp, fakeCocoaBridge } from './helpers/cocoa-bridge.js';

/** An I420 frame of one grey. */
function grey(width, height, y = 128) {
  const cw = (width + 1) >> 1;
  const ch = (height + 1) >> 1;
  return {
    format: 'I420',
    width,
    height,
    planes: [
      new Uint8Array(width * height).fill(y),
      new Uint8Array(cw * ch).fill(128),
      new Uint8Array(cw * ch).fill(128),
    ],
    strides: [width, cw, cw],
  };
}

const naluTypes = (data, hevc = false) => {
  const types = [];
  for (let i = 0; i + 4 < data.length; i++) {
    if (!data[i] && !data[i + 1] && !data[i + 2] && data[i + 3] === 1) {
      types.push(hevc ? (data[i + 4] >> 1) & 0x3f : data[i + 4] & 0x1f);
      i += 3;
    }
  }
  return types;
};

/** The bridge's VideoToolbox verbs, recording what they are told and
 *  answering a frame a turn later, in order, as the real ones do. */
function codecVerbs() {
  const codecs = new Map();
  let seq = 0;
  const verbs = {
    calls: [],
    /** what the next frame handed in comes to: 'frame', 'dropped', 'error',
     *  'throw' (refused at the call) */
    next: [],
    videoCodecSupport: () => ({
      encode: [
        {
          codec: 'h264',
          profiles: ['constrained-baseline', 'high'],
          hardware: true,
        },
      ],
      decode: [
        {
          codec: 'h264',
          profiles: ['constrained-baseline', 'high'],
          hardware: true,
        },
        { codec: 'hevc', profiles: ['main'], hardware: true },
      ],
    }),
    createVideoEncoder(config, cb) {
      const id = ++seq;
      codecs.set(id, { cb, config, open: true });
      verbs.calls.push(['createVideoEncoder', config]);
      return id;
    },
    createVideoDecoder(config, cb) {
      const id = ++seq;
      codecs.set(id, { cb, config, open: true });
      verbs.calls.push(['createVideoDecoder', config]);
      return id;
    },
    videoEncode(id, frame, time, options) {
      return verbs._take(id, time, () => ({
        data: new Uint8Array([0, 0, 0, 1, 0x65, time & 0xff]),
        key: !!options?.key,
        time,
      }));
    },
    videoDecode(id, data, time) {
      return verbs._take(id, time, () => ({
        ...grey(4, 2),
        format: 'I420',
        time,
      }));
    },
    _take(id, time, make) {
      const c = codecs.get(id);
      if (!c?.open) return false;
      const what = verbs.next.shift() ?? 'frame';
      if (what === 'throw') throw new Error('refused at the call');
      setImmediate(() => {
        if (!c.open) return;
        if (what === 'error') c.cb(new Error(`frame ${time} failed`));
        else if (what === 'dropped') c.cb(null, { dropped: true, time });
        else c.cb(null, make());
      });
      return true;
    },
    videoEncoderConfigure(id, rates) {
      verbs.calls.push(['videoEncoderConfigure', rates]);
    },
    closeVideoEncoder(id) {
      const c = codecs.get(id);
      if (c) c.open = false;
      verbs.calls.push(['closeVideoEncoder', id]);
    },
    closeVideoDecoder(id) {
      const c = codecs.get(id);
      if (c) c.open = false;
      verbs.calls.push(['closeVideoDecoder', id]);
    },
  };
  return verbs;
}

test('an app with no codecs answers null, and a fake once installed', () => {
  const app = createMockApp();
  assert.equal(videoCodecs(app), null);
  const fake = fakeVideoCodecs(app);
  assert.equal(videoCodecs(app), fake);
  assert.deepEqual(
    fake.capabilities().encode.map((r) => r.codec),
    ['h264', 'hevc'],
  );
});

test('a Cocoa app has codecs only where its bridge has the verbs', () => {
  // the fake answers every name; this one is a bridge from before the verbs
  const bare = new Proxy(fakeCocoaBridge(), {
    get: (target, name) =>
      [
        'videoCodecSupport',
        'createVideoEncoder',
        'createVideoDecoder',
      ].includes(name)
        ? undefined
        : target[name],
  });
  const { app: old } = fakeCocoaApp({}, { native: bare });
  assert.equal(videoCodecs(old), null, 'a bridge from before the verbs');
  const native = Object.assign(fakeCocoaBridge(), codecVerbs());
  const { app } = fakeCocoaApp({}, { native });
  assert.ok(videoCodecs(app) instanceof CocoaVideoCodecs);
  assert.equal(videoCodecs(app).name, 'VideoToolbox');
});

test('the Cocoa rung: capabilities copied, one answer a frame in order', async () => {
  const verbs = codecVerbs();
  const codecs = new CocoaVideoCodecs(verbs);
  const caps = codecs.capabilities();
  assert.deepEqual(
    caps.decode.map((r) => r.codec),
    ['h264', 'hevc'],
  );
  caps.encode[0].profiles.push('nonsense');
  assert.deepEqual(
    codecs.capabilities().encode[0].profiles,
    ['constrained-baseline', 'high'],
    'a caller changing what it was handed changes nothing',
  );
  assert.throws(
    () => codecs.encoder({ codec: 'hevc', width: 8, height: 8 }),
    TypeError,
  );
  assert.throws(
    () => codecs.encoder({ codec: 'vp8', width: 8, height: 8 }),
    TypeError,
  );

  const enc = codecs.encoder({
    codec: 'h264',
    width: 4,
    height: 2,
    bitRate: 1e6,
  });
  verbs.next.push('frame', 'dropped', 'error', 'frame');
  const answers = [0, 1, 2, 3].map((t) =>
    enc.encode(grey(4, 2), t, { key: t === 3 }).then(
      (v) => v,
      (e) => e,
    ),
  );
  const [a, b, c, d] = await Promise.all(answers);
  assert.equal(a.time, 0);
  assert.equal(a.key, false);
  assert.equal(b, null, 'a frame the encoder let go');
  assert.ok(c instanceof Error && /frame 2/.test(c.message));
  assert.equal(d.time, 3);
  assert.equal(d.key, true);

  // refused at the call: that frame alone rejects, and the next is answered
  verbs.next.push('throw');
  await assert.rejects(enc.encode(grey(4, 2), 4), /refused at the call/);
  assert.equal((await enc.encode(grey(4, 2), 5)).time, 5);

  enc.configure({ bitRate: 2e6, frameRate: 15 });
  assert.deepEqual(verbs.calls.at(-1), [
    'videoEncoderConfigure',
    { bitRate: 2e6, frameRate: 15 },
  ]);
  assert.equal(enc.config.bitRate, 2e6);

  // closed with a frame on its way: an AbortError, and nothing after
  const pending = enc.encode(grey(4, 2), 6);
  enc.close();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(enc.encode(grey(4, 2), 7), { name: 'AbortError' });
  enc.close(); // twice is nothing
  assert.equal(
    verbs.calls.filter(([n]) => n === 'closeVideoEncoder').length,
    1,
  );
});

test('the Cocoa rung decodes in order, and a dropped picture is null', async () => {
  const verbs = codecVerbs();
  const dec = new CocoaVideoCodecs(verbs).decoder({ codec: 'hevc' });
  verbs.next.push('frame', 'dropped');
  const [p, q] = await Promise.all([
    dec.decode(new Uint8Array([0, 0, 0, 1, 0x26]), 1),
    dec.decode(new Uint8Array([0, 0, 0, 1, 0x02]), 2),
  ]);
  assert.equal(p.format, 'I420');
  assert.equal(p.width, 4);
  assert.equal(p.time, 1);
  assert.equal(q, null);
  dec.close();
  await assert.rejects(dec.decode(new Uint8Array(4), 3), {
    name: 'AbortError',
  });
});

test("react-x11/test's fake: bytes shaped like the codec's, decoded to its size", async () => {
  const codecs = fakeVideoCodecs(createMockApp(), {
    encode: ['h264'],
    decode: ['h264', 'hevc'],
  });
  assert.throws(
    () => codecs.encoder({ codec: 'hevc', width: 4, height: 4 }),
    TypeError,
  );
  const enc = codecs.encoder({ codec: 'h264', width: 320, height: 180 });
  const first = await enc.encode(grey(320, 180), 0);
  assert.equal(first.key, true, 'the first frame is a key frame');
  assert.deepEqual(naluTypes(first.data), [7, 8, 5]);
  const second = await enc.encode(grey(320, 180), 1);
  assert.deepEqual(naluTypes(second.data), [1]);
  const asked = await enc.encode(grey(320, 180), 2, { key: true });
  assert.deepEqual(naluTypes(asked.data), [7, 8, 5]);
  codecs.dropNext = true;
  assert.equal(await enc.encode(grey(320, 180), 3), null);
  await assert.rejects(enc.encode(grey(4, 4), 4), RangeError);

  const dec = codecs.decoder({ codec: 'h264' });
  await assert.rejects(dec.decode(second.data, 1), /no parameter sets/);
  const pic = await dec.decode(first.data, 0);
  assert.equal(pic.width, 320);
  assert.equal(pic.height, 180);
  assert.equal((await dec.decode(second.data, 1)).height, 180);
  assert.deepEqual(codecs.decoders[0].calls, [1, 0, 1]);
});

/** The real bridge, where this machine has one with the verbs. */
function realBridge() {
  if (process.platform !== 'darwin') return null;
  try {
    const native = loadNative();
    return canCodeVideo(native) ? native : null;
  } catch {
    return null;
  }
}

test(
  'over the real bridge: an encode and a decode come back as they went in',
  {
    skip: realBridge() ? false : 'no bridge with VideoToolbox verbs here',
  },
  async () => {
    const codecs = new CocoaVideoCodecs(realBridge());
    for (const { codec } of codecs.capabilities().encode) {
      if (!codecs.capabilities().decode.some((r) => r.codec === codec))
        continue;
      const enc = codecs.encoder({
        codec,
        width: 320,
        height: 240,
        bitRate: 2e6,
      });
      const dec = codecs.decoder({ codec });
      const coded = [];
      for (let i = 0; i < 6; i++) {
        coded.push(
          await enc.encode(grey(320, 240, 60 + i * 20), i, { key: i === 4 }),
        );
      }
      enc.close();
      assert.equal(
        coded[0].key,
        true,
        `${codec}: the first frame is a key frame`,
      );
      assert.equal(coded[4].key, true, `${codec}: the key frame asked for`);
      const sets = codec === 'hevc' ? [32, 33, 34] : [7, 8];
      const types = naluTypes(coded[0].data, codec === 'hevc');
      assert.ok(
        sets.every((t) => types.includes(t)),
        `${codec}: parameter sets in ${types}`,
      );
      for (let i = 0; i < coded.length; i++) {
        const pic = await dec.decode(coded[i].data, coded[i].time);
        assert.equal(pic.width, 320);
        assert.equal(pic.height, 240);
        assert.equal(pic.time, i);
        const y = pic.planes[0][120 * pic.strides[0] + 160];
        assert.ok(
          Math.abs(y - (60 + i * 20)) <= 4,
          `${codec}: frame ${i}'s grey reads ${y}`,
        );
      }
      dec.close();
    }
  },
);
