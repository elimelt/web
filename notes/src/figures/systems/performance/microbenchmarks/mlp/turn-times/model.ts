// One turn of a loop that takes a step in each of k linked lists, on a core
// that can wait for a limited number of cache lines at once.

import data from "./data.json" with { type: "json" };

export type Pages = "2m" | "4k";
/** Lists in the loop, then the median, lowest and highest turn in ns. */
export type Dot = [lists: number, ns: number, low: number, high: number];

export const DOTS = data as unknown as Record<Pages, Dot[]>;
export const MOST = 32;

/** While every list has a slot, a turn lasts as long as a miss. After that the lists share the slots. */
export const turn = (lists: number, slots: number, miss: number): number => miss * Math.max(1, lists / slots);

export const measured = (pages: Pages, lists: number): number => DOTS[pages].find(([k]) => k === lists)![1];

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** How long a miss is taken to be: a turn of one list, or the usual turn of 2 to 8. */
export type Basis = "one" | "few";
export const miss = (pages: Pages, basis: Basis): number =>
  basis === "one" ? measured(pages, 1) : median(DOTS[pages].filter(([k]) => k >= 2 && k <= 8).map(([, ns]) => ns));
