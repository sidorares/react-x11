// The files the hot loader compiles, by extension: a leaf both the loader
// and `react-x11 dev` read, so the command's "is this file compiled" and the
// loader's own answer are one list. TypeScript is only stripped — babel
// checks no types, `tsc --noEmit` stays the project's — and `.ts`/`.mts`
// parse without JSX, as tsc parses them, so `<T>value` is a cast there.
export const HOT_EXTENSIONS = ['.jsx', '.tsx', '.ts', '.mts'];

/** The TypeScript dialect of each TypeScript extension. */
export const TS_DIALECTS = new Map([
  ['.tsx', { isTSX: true }],
  ['.ts', { isTSX: false }],
  ['.mts', { isTSX: false }],
]);
