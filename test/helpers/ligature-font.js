// A font made here, table by table: no font the suite ships has a rule in it.
// Its glyphs are 'a', 'b' and 'c' (ids 1 to 3), 0.6 em each, and one ligature
// (id 4) that 'ab' becomes. Empty outlines, no name and no space: enough to be
// shaped and measured, not to be seen. `variable` adds one axis, `wght` 100
// to 900, that moves nothing.

const u16 = (...values) => values.flatMap((v) => [(v >> 8) & 0xff, v & 0xff]);
const u32 = (...values) => values.flatMap((v) => u16(v >>> 16, v & 0xffff));
const tag = (name) => [...name].map((c) => c.charCodeAt(0));

export function ligatureFont({ rules = true, variable = false } = {}) {
  const glyphs = 5;
  // one DFLT script, one feature, `liga`, naming one ligature lookup
  const script = [...u16(1), ...tag('DFLT'), ...u16(8, 4, 0, 0, 0xffff, 1, 0)];
  const features = [...u16(1), ...tag('liga'), ...u16(8, 0, 1, 0)];
  const lookups = [
    ...u16(1, 4, 4, 0, 1, 8),
    // coverage of 'a', then the set of ligatures that start with it
    ...u16(1, 8, 1, 14),
    ...u16(1, 1, 1),
    ...u16(1, 4, 4, 2, 2),
  ];
  const tables = {
    cmap: [
      ...u16(0, 1, 3, 10),
      ...u32(12),
      ...u16(12, 0),
      ...u32(28, 0, 1, 97, 99, 1),
    ],
    head: [
      ...u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5),
      ...u16(0, 1000),
      ...u32(0, 0, 0, 0),
      ...u16(0, 0, 1000, 1000, 0, 8, 2, 0, 0),
    ],
    hhea: [
      ...u32(0x00010000),
      ...u16(800, -200, 0, 600, 0, 0, 600, 1, 0, 0, 0, 0, 0, 0, 0, glyphs),
    ],
    hmtx: Array.from({ length: glyphs }, () => u16(600, 0)).flat(),
    // every glyph is empty, but ntk draws only from a face with outlines
    loca: Array.from({ length: glyphs + 1 }, () => u16(0)).flat(),
    glyf: u32(0),
    maxp: [
      ...u32(0x00010000),
      ...u16(glyphs, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
    ],
  };
  if (rules) {
    tables.GSUB = [
      ...u16(1, 0, 10, 10 + script.length),
      ...u16(10 + script.length + features.length),
      ...script,
      ...features,
      ...lookups,
    ];
  }

  if (variable) {
    // the axis's own name, without which fontkit reads no axes
    const axisName = u16(...tag('Weight'));
    tables.name = [
      ...u16(0, 1, 18),
      ...u16(3, 1, 0x409, 256, axisName.length, 0),
      ...axisName,
    ];
    tables.fvar = [
      ...u16(1, 0, 16, 2, 1, 20, 0, 8),
      ...tag('wght'),
      ...u32(100 * 0x10000, 400 * 0x10000, 900 * 0x10000),
      ...u16(0, 256),
    ];
    // no shared tuples, and no glyph with any data
    const offsets = Array(glyphs + 1).fill(0);
    const end = 20 + offsets.length * 2;
    tables.gvar = [
      ...u16(1, 0, 1, 0),
      ...u32(end),
      ...u16(glyphs, 0),
      ...u32(end),
      ...u16(...offsets),
    ];
  }

  const names = Object.keys(tables).sort();
  let offset = 12 + names.length * 16;
  const records = [];
  const data = [];
  for (const name of names) {
    const padded = [...tables[name]];
    while (padded.length % 4) padded.push(0);
    records.push(...tag(name), ...u32(0, offset, tables[name].length));
    offset += padded.length;
    data.push(...padded);
  }
  return Buffer.from([
    ...u32(0x00010000),
    ...u16(names.length, 0, 0, 0),
    ...records,
    ...data,
  ]);
}
