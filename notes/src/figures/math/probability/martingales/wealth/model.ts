// The wealth of wealth.py over 10,000 sales, stopped when it reaches 20.

import { RUNS, eachSale } from "../walk.ts";

export const LIMIT = 20;
/** A point of each path is kept after so many sales: 1 to 10,000, evenly spaced on a logarithmic scale. */
export const AT: number[] = [...new Set(Array.from({ length: 73 }, (_, i) => Math.round(10 ** (i / 18))))];

/** Exact numbers (check.py, parts 6 and 7): chance of 20 by 10,000 sales, the
 *  number of sales by which half have stopped, and the chance that a test at
 *  sale 3,140 has p < 0.05. */
export const SHARES = [
  { share: 0.5, name: "50%, no difference", reach: 0.0387, half: null, fixed: 0.0517 },
  { share: 0.525, name: "52.5%", reach: 0.9264, half: 4456, fixed: 0.8045 },
  { share: 0.55, name: "55%", reach: 1, half: 970, fixed: 0.9999 },
  { share: 0.6, name: "60%", reach: 1, half: 210, fixed: 1 },
] as const;
export const START = 0.5;
export const FIXED = 3140;

export interface Path {
  /** log10 of the wealth after each number of sales in AT, up to the stop. */
  points: number[];
  /** Sale at which the wealth reached 20, or 0. */
  stop: number;
}

export function paths(share: number): Path[] {
  return Array.from({ length: RUNS }, (_, run) => {
    const points: number[] = [];
    let log = 0;
    let before = 0;
    let stop = 0;
    eachSale(run, share, (n, a) => {
      // The stake was set from the sales before this one.
      const right = a > before ? a : n - a;
      log += Math.log10((2 * right) / (n + 1));
      before = a;
      if (log >= Math.log10(LIMIT)) {
        stop = n;
        return true;
      }
      if (n === AT[points.length]) points.push(log);
    });
    return { points, stop };
  });
}
