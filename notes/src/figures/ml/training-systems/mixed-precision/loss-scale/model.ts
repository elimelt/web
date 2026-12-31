// What becomes of recorded gradients in FP16 after the loss was multiplied by a power of two. No DOM.

import { ACTIVATIONS, WEIGHTS } from "./data.ts";

/** Power of two of the first bin. */
export const FIRST = -63;
export const COUNTS: number[] = ACTIVATIONS.map((n, i) => n + WEIGHTS[i]);
export const TOTAL: number = COUNTS.reduce((a, b) => a + b, 0);

export type Fate = "zero" | "short" | "full" | "over";
export const FATES: Fate[] = ["zero", "short", "full", "over"];

/** The fate of numbers from 2^e up to 2^(e+1). Halfway to FP16's smallest number, 2^-24, is 2^-25; 2^16 is past its largest. */
export const fate = (e: number): Fate => (e < -25 ? "zero" : e < -14 ? "short" : e < 16 ? "full" : "over");

/** How many gradients meet each fate with the loss scaled by 2^k. */
export function split(k: number): Record<Fate, number> {
  const sums: Record<Fate, number> = { zero: 0, short: 0, full: 0, over: 0 };
  COUNTS.forEach((n, i) => (sums[fate(FIRST + i + k)] += n));
  return sums;
}

/** Largest power of two offered as a scale. */
export const MOST = 24;
export const START = 16;
