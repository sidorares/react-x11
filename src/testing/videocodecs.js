// Video codecs for a test: what `videoCodecs(app)` answers on an app that
// has none — the mock, the in-process X server — so a caller's negotiation,
// packetization and key frame requests run in CI with no VideoToolbox.
//
// The bitstream is Annex-B and shaped like the codec's, so a packetizer and
// a parser of NAL headers take it: an SPS and a PPS (or a VPS, an SPS and a
// PPS) in front of each key frame, then one slice of the right type. The
// parameter set and the slice carry the size and the frame's time in their
// payload, which only this fake's decoder reads; no real decoder does.

const NAL = {
  h264: { vps: null, sps: 0x67, pps: 0x68, idr: 0x65, slice: 0x41 },
  // HEVC's two-byte headers: type << 1, then a layer and a temporal id of 1
  hevc: {
    vps: [0x40, 0x01],
    sps: [0x42, 0x01],
    pps: [0x44, 0x01],
    idr: [0x26, 0x01],
    slice: [0x02, 0x01],
  },
};

const START = [0, 0, 0, 1];

function u16(n) {
  return [(n >> 8) & 0xff, n & 0xff];
}

function closed() {
  const err = new Error('the codec is closed');
  err.name = 'AbortError';
  return err;
}

/** One frame's bytes. */
function encodeFrame(codec, width, height, index, key) {
  const head = NAL[codec];
  const h = (v) => (Array.isArray(v) ? v : [v]);
  const out = [];
  if (key) {
    if (head.vps) out.push(...START, ...h(head.vps), 0xff);
    out.push(...START, ...h(head.sps), ...u16(width), ...u16(height));
    out.push(...START, ...h(head.pps), 0xff);
  }
  out.push(
    ...START,
    ...h(key ? head.idr : head.slice),
    ...u16(index & 0xffff),
    0x80,
  );
  return new Uint8Array(out);
}

/** The size a fake SPS names, and whether the unit holds a picture. */
function readFrame(codec, data) {
  let size = null;
  let picture = false;
  for (let i = 0; i + 4 < data.length; i++) {
    if (data[i] || data[i + 1] || data[i + 2] || data[i + 3] !== 1) continue;
    const b = data[i + 4];
    const type = codec === 'hevc' ? (b >> 1) & 0x3f : b & 0x1f;
    const at = i + (codec === 'hevc' ? 6 : 5);
    if (codec === 'hevc' ? type === 33 : type === 7) {
      size = {
        width: (data[at] << 8) | data[at + 1],
        height: (data[at + 2] << 8) | data[at + 3],
      };
    } else if (codec === 'hevc' ? type < 32 : type === 1 || type === 5) {
      picture = true;
    }
    i += 3;
  }
  return { size, picture };
}

class FakeEncoder {
  constructor(codecs, config) {
    this._codecs = codecs;
    this.config = { ...config };
    this.frames = 0;
    this.closed = false;
    /** Each frame handed over: `{ time, key, width, height }`. */
    this.calls = [];
  }

  encode(frame, time, { key = false } = {}) {
    if (this.closed) return Promise.reject(closed());
    const { width, height } = this.config;
    if (frame.width !== width || frame.height !== height) {
      return Promise.reject(
        new RangeError(
          `the frame is ${frame.width}x${frame.height}, the encoder ${width}x${height}`,
        ),
      );
    }
    const isKey = key || this.frames === 0;
    this.calls.push({ time, key, width, height });
    const data = encodeFrame(
      this.config.codec,
      width,
      height,
      this.frames++,
      isKey,
    );
    if (this._codecs.dropNext) {
      this._codecs.dropNext = false;
      return Promise.resolve(null);
    }
    return Promise.resolve({ data, key: isKey, time });
  }

  configure(rates = {}) {
    if (this.closed) return;
    Object.assign(this.config, rates);
  }

  close() {
    this.closed = true;
  }
}

class FakeDecoder {
  constructor(codecs, config) {
    this._codecs = codecs;
    this.config = { ...config };
    this.closed = false;
    this._size = null;
    /** Each access unit handed over, as its time. */
    this.calls = [];
  }

  decode(data, time) {
    if (this.closed) return Promise.reject(closed());
    this.calls.push(time);
    const { size, picture } = readFrame(this.config.codec, data);
    if (size) this._size = size;
    if (!this._size) return Promise.reject(new Error('no parameter sets yet'));
    if (!picture)
      return Promise.reject(new Error('no picture in the access unit'));
    const { width, height } = this._size;
    const cw = (width + 1) >> 1;
    const ch = (height + 1) >> 1;
    return Promise.resolve({
      format: 'I420',
      width,
      height,
      planes: [
        new Uint8Array(width * height).fill(128),
        new Uint8Array(cw * ch).fill(128),
        new Uint8Array(cw * ch).fill(128),
      ],
      strides: [width, cw, cw],
      time,
    });
  }

  close() {
    this.closed = true;
  }
}

const ROWS = {
  h264: ['constrained-baseline', 'baseline', 'main', 'high'],
  hevc: ['main'],
};

/**
 * Install fake video codecs on `app`, so `videoCodecs(app)` answers them.
 * `encode` and `decode` name the codecs each direction has (both H.264 and
 * HEVC by default). Returns the codecs object, whose `encoders` and
 * `decoders` are every codec it made, and whose `dropNext` lets the next
 * encoded frame go.
 */
export function fakeVideoCodecs(
  app,
  { encode = ['h264', 'hevc'], decode = ['h264', 'hevc'] } = {},
) {
  const rows = (list) =>
    list.map((codec) => ({
      codec,
      profiles: [...ROWS[codec]],
      hardware: false,
    }));
  const codecs = {
    name: 'fake',
    encoders: [],
    decoders: [],
    dropNext: false,
    capabilities: () => ({ encode: rows(encode), decode: rows(decode) }),
    encoder(config) {
      if (!encode.includes(config?.codec))
        throw new TypeError(`videoCodecs: no ${config?.codec} encoder here`);
      const e = new FakeEncoder(codecs, config);
      codecs.encoders.push(e);
      return e;
    },
    decoder(config) {
      if (!decode.includes(config?.codec))
        throw new TypeError(`videoCodecs: no ${config?.codec} decoder here`);
      const d = new FakeDecoder(codecs, config);
      codecs.decoders.push(d);
      return d;
    },
  };
  app.videoCodecs = codecs;
  return codecs;
}
