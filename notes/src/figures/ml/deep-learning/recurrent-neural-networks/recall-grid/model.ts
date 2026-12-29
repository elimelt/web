// The grid of starting biases against distances: what the keeping gate leaves
// of the first letter before any training, and what training made of it.

export const BIASES = [0, 1, 2, 3, 4, 5];
export const DISTANCES = [10, 30, 50, 100];

export interface Run {
  learned: number;
  seeds: number;
}
/** Runs by bias, then distance, as recall.py's table has them. */
export type Runs = Record<string, Record<string, Run>>;

export const gate = (bias: number): number => 1 / (1 + Math.exp(-bias));
export const left = (bias: number, n: number): number => gate(bias) ** n;
/** Most of the runs got it. */
export const learned = (r: Run): boolean => r.learned * 2 > r.seeds;

const SUP = [..."⁰¹²³⁴⁵⁶⁷⁸⁹"];
/** A share as a reader would say it: 78%, 0.6%, or a power of ten when smaller. */
export function percent(v: number): string {
  if (v >= 0.0095) return `${Math.round(v * 100)}%`;
  if (v >= 0.00095) return `${(v * 100).toFixed(1)}%`;
  return `10⁻${[...String(Math.round(-Math.log10(v)))].map((c) => SUP[Number(c)]).join("")}`;
}

/** How many cells the reader called right. */
export function score(runs: Runs, marked: Set<string>): number {
  let right = 0;
  for (const b of BIASES) for (const n of DISTANCES) right += Number(learned(runs[b][n]) === marked.has(`${b}-${n}`));
  return right;
}
