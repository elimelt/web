// The walks a kernel took through one small program, as its log records them:
// where each walk began, how many instructions it processed, where it ended.

import recorded from "./walks.json" with { type: "json" };

export type Last = "store" | "index";
export const SIZES = [1, 2, 3, 4, 5];

interface Recorded {
  /** The branch this walk left another walk at; null for the first. */
  from: number | null;
  first: number;
  /** The last instruction walked, or null if it stopped before walking any. */
  last: number | null;
  /** Where it met notes that an earlier walk had covered; null if it ran to the end. */
  joins: number | null;
  r5: number | null;
  n: number;
}

export interface Walk extends Recorded {
  row: number;
  parent: number;
  /** Places of the processed instructions along the program. */
  dots: number[];
  ring: number | null;
}

/** The 64-bit load takes two slots of the program and one step of the walk. */
const place = (at: number, k: number): number => (at > 7 + 3 * k ? at - 1 : at);
/** The instructions a walk passes from first to last, without the additions it jumped over. */
export const LENGTH = (k: number): number => 3 * k + 11;

export function walks(k: number, last: Last): Walk[] {
  const rows = (recorded as unknown as Record<string, Recorded[]>)[`${k}:${last}`];
  const out: Walk[] = [];
  rows.forEach((r, row) => {
    const parent = r.from === null ? -1 : out.findLastIndex((w) => w.last !== null && w.first <= r.from! && r.from! <= w.last);
    const dots: number[] = [];
    if (r.last !== null) for (let p = place(r.first, k); p <= place(r.last, k); p++) dots.push(p);
    out.push({ ...r, row, parent, dots, ring: r.joins === null ? null : place(r.joins, k) });
  });
  return out;
}

export const processed = (k: number, last: Last): number => walks(k, last).reduce((n, w) => n + w.n, 0);
/** Where byte b is read, tested and maybe added; the three places it takes. */
export const bytePlace = (b: number): number => 7 + 3 * b;
