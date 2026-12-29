// 1,800 recorded leader crashes: three variants, six ranges of timeouts, 100 crashes each.

import data from "./data.json" with { type: "json" };

export const VARIANTS = [
  ["stock", "library as it comes"],
  ["paper", "voter’s timer as in the paper"],
  ["prevote", "Pre-Vote"],
] as const;
export const RANGES = ["150", "151", "155", "175", "200", "300"] as const;
export type Range = (typeof RANGES)[number];
export type Variant = (typeof VARIANTS)[number][0];
export const LONG = 500;
export const MAX = 3100;

export const downtimes = (v: Variant, r: Range): number[] => data[v][r];
/** Nearest rank, as in summarize.py. */
export const median = (xs: number[]) => xs[Math.ceil(xs.length / 2) - 1];
export const long = (xs: number[]) => xs.filter((x) => x > LONG).length;
