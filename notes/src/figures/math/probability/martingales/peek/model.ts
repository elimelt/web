// When does a test of two identical versions first show p < 0.05?

import { EVERY, RUNS, SALES, eachSale } from "../walk.ts";

/** Two-sided 5% point of the normal distribution. */
export const Z = 1.959963984540054;

/** Looks in 10,000 sales, and the exact chance of p < 0.05 at one of them (check.py, part 1). */
export const PLANS = [
  { every: 10_000, words: "once, at the end", chance: 0.0512 },
  { every: 1000, words: "every 1,000 sales", chance: 0.1984 },
  { every: 500, words: "every 500", chance: 0.2554 },
  { every: 100, words: "every 100", chance: 0.3836 },
] as const;
export const START = 100;

/** Per experiment, for sales 100, 200, ... 10,000: is p below 0.05 now? */
export const low: boolean[][] = (() => {
  const all = Array.from({ length: RUNS }, (_, run) => {
    const row: boolean[] = [];
    eachSale(run, 0.5, (n, a) => {
      if (n % EVERY === 0) row.push(Math.abs(2 * a - n) >= Z * Math.sqrt(n));
    });
    return row;
  });
  const first = (row: boolean[]) => (row.includes(true) ? row.indexOf(true) : 1000);
  return all.sort((p, q) => first(p) - first(q));
})();

/** Number of the 100-sale step at which this experiment stops, or -1. */
export const stop = (row: boolean[], every: number): number => {
  const step = every / EVERY;
  for (let i = step - 1; i < SALES / EVERY; i += step) if (row[i]) return i;
  return -1;
};
