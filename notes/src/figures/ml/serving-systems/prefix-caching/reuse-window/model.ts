// The recorded spread of waits, laid out on a log axis. Every shape has the
// same area for the same share of tokens, so blue area is the share reused.
// data.json comes from reuse_window.py.

import data from "./data.json" with { type: "json" };

export const SIZES = data.gib;
export const TRACES = data.traces;
export const EDGES = data.edges;
/** Size the figure opens on: 64 GiB. */
export const START = SIZES.indexOf(64);

/** Widths in units of one bin (a tenth of a decade). The first bin holds everything under 0.1 s; the last shape, text never sent before. */
const FIRST = 3;
const GAP = 1.5;
const NEW = 12;
const BINS = EDGES.length - 2;
export const AXIS = FIRST + BINS;
export const WIDTH = AXIS + GAP + NEW;

export interface Shape {
  /** Left edge and width, in units. */
  x: number;
  w: number;
  /** Share of tokens per unit of width. */
  h: number;
  reused: boolean;
}

/** Where a wait of s seconds falls on the axis. */
export const place = (s: number): number => (s <= EDGES[1] ? (s / EDGES[1]) * FIRST : Math.min(AXIS, FIRST + Math.log10(s / EDGES[1]) * 10));

/** One traffic's shapes when a block lasts so many seconds; null: nothing is dropped. */
export function shapes(trace: number, lasts: number | null): Shape[] {
  const { share } = TRACES[trace];
  const line = lasts === null ? AXIS : place(lasts);
  const out: Shape[] = [];
  let x = 0;
  share.forEach((s, i) => {
    const w = i ? 1 : FIRST;
    const cut = Math.min(w, Math.max(0, line - x));
    if (cut > 0) out.push({ x, w: cut, h: s / w, reused: true });
    if (cut < w) out.push({ x: x + cut, w: w - cut, h: s / w, reused: false });
    x += w;
  });
  const fresh = 1 - share.reduce((a, b) => a + b, 0);
  out.push({ x: AXIS + GAP, w: NEW, h: fresh / NEW, reused: false });
  return out;
}

export const TALLEST = Math.max(...TRACES.flatMap((_, i) => shapes(i, 0).map((s) => s.h)));
