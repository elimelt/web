// 1,500 recorded leader crashes: three variants, five widths of the random part
// of the election timeout in ms, 100 crashes each.

import data from "./data.json" with { type: "json" };

export const VARIANTS = [
  ["stock", "Library as it comes"],
  ["paper", "Timer as in the paper"],
  ["prevote", "Pre-Vote"],
] as const;
export const RANGES = ["0", "5", "25", "50", "150"] as const;
export type Range = (typeof RANGES)[number];
export type Variant = (typeof VARIANTS)[number][0];
export const LONG = 500;
export const MAX = 3100;

export const downtimes = (v: Variant, r: Range): number[] => data[v][r];
/** Nearest rank, as in summarize.py. */
export const median = (xs: number[]) => xs[Math.ceil(xs.length / 2) - 1];
export const long = (xs: number[]) => xs.filter((x) => x > LONG).length;
