// A paragraph longer than CoreText shapes, laid out by ntk's engine.
//
// CoreText applies no substitution or positioning rule of a font once the
// text it is handed is longer than 10,240 UTF-16 units, counted over all of
// it: every run of the attributed string and every paragraph in it, however
// short the lines it is broken into. Nothing fails. Ligatures and kerning
// stop, Arabic comes out unjoined, and a font that draws by its rules draws
// its characters bare (moonotype.jross.dev, whose programs run in the font).
// ntk shapes with fontkit, which has no such length, and lays a paragraph
// out by the same contract this engine answers, so such a paragraph is laid
// out there from the bytes the app loaded and CoreText draws the glyphs it
// chose by their ids.
//
// Only where CoreText cannot: a shorter paragraph, a face the app did not
// load, whose bytes are CoreText's alone, a face with no rules to apply, and
// text the face lacks a glyph for, which CoreText finds in another face, all
// stay with CoreText. So do variable faces, whose instance drawn here would
// be the default one.

import { FontManager, StaticFontSource } from 'ntk';

export const CORETEXT_SHAPED_UNITS = 10240;

// what a face need have no glyph for: ntk sets a space the face lacks as a
// space, and draws nothing for the rest
const UNDRAWN = /[\s\p{Cc}\p{Default_Ignorable_Code_Point}]/u;

/** Whether the face says anything about how its glyphs are set. */
const hasRules = ({ fk }) => Boolean(fk.GSUB || fk.GPOS || fk.morx || fk.kern);

function covers(font, text) {
  for (const char of new Set(text)) {
    if (!UNDRAWN.test(char) && !font.hasGlyph(char.codePointAt(0))) {
      return false;
    }
  }
  return true;
}

/**
 * The glyph runs of each line, to `drawGlyphs`: ntk's own `draw` composites
 * through an X server. A run of no colour of its own takes the fill in
 * force, as it does in the layouts CoreText sets.
 */
function drawRuns(ctx, x = 0, y = 0) {
  for (const line of this.lines) {
    let batch = [];
    let ink;
    const flush = () => {
      if (batch.length) ctx.drawGlyphs(null, ink, batch);
      batch = [];
    };
    for (const { run, span, x: left } of line.runs) {
      const color = span.color ?? this._baseColor;
      if (color !== ink) {
        flush();
        ink = color;
      }
      batch.push({ run, x: x + line.x + left, y: y + line.baseline });
    }
    flush();
  }
}

export class LongText {
  constructor() {
    this._fonts = null;
  }

  /**
   * The paragraph as ntk lays it out, or null where CoreText keeps it.
   * `fileOf(span)` answers the ntk `Font` of the loaded file a span is set
   * in, or null for a span set in a face the app did not load. Each run is
   * marked with the index of the span it came from, `_source`, and hangs off
   * the caller's own object.
   */
  layout(sources, base, options, fileOf) {
    const fonts = [];
    let rules = false;
    for (const span of sources) {
      if (span.variations ?? base.variations) return null;
      const font = fileOf(span);
      if (!font || font.fk.fvar || !covers(font, String(span.text))) {
        return null;
      }
      rules ||= hasRules(font);
      fonts.push(font);
    }
    if (!rules) return null;
    // an empty source: every span has its face, and nothing is to be asked
    // of the system
    this._fonts ??= new FontManager({ source: new StaticFontSource() });
    const layout = this._fonts.layout(
      sources.map((span, i) => ({ ...span, font: fonts[i] })),
      { ...base, font: fonts[0] },
      options,
    );
    const ends = [];
    let at = 0;
    for (const span of sources) ends.push((at += String(span.text).length));
    for (const line of layout.lines) {
      line.runs = line.runs.map((r) => {
        let source = 0;
        while (source < ends.length - 1 && r.start >= ends[source]) source++;
        const run = { ...r, span: sources[source] };
        Object.defineProperty(run, '_source', { value: source });
        return run;
      });
    }
    layout._sources = sources;
    layout._baseColor = base.color;
    layout.draw = drawRuns;
    return layout;
  }
}
