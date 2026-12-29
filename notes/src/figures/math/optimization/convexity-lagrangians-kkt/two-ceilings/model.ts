// The ceiling as a function of the price, for power that can be divided and
// for two jobs that each run whole or not at all.

export { ceiling as powerCeiling } from "../priced-power/model.ts";

export const POWER_BEST = 1.6122;

const JOBS = [
  { value: 5, size: 0.6 },
  { value: 5, size: 0.6 },
];

/** One machine, for sale at a price per unit; each job runs if it is worth its cost. */
export const jobsCeiling = (price: number): number => price + JOBS.reduce((v, j) => v + Math.max(0, j.value - price * j.size), 0);

/** The best set of whole jobs that fits, by trying all. */
export function jobsBest(): number {
  let best = 0;
  for (let set = 0; set < 1 << JOBS.length; set++) {
    const run = JOBS.filter((_, i) => (set >> i) & 1);
    if (run.reduce((s, j) => s + j.size, 0) <= 1) best = Math.max(best, run.reduce((v, j) => v + j.value, 0));
  }
  return best;
}

/** The price whose ceiling is lowest: these functions fall, then rise. */
export function lowest(f: (price: number) => number, from: number, to: number): { price: number; value: number } {
  for (let k = 0; k < 200; k++) {
    const third = (to - from) / 3;
    if (f(from + third) > f(to - third)) from += third;
    else to -= third;
  }
  return { price: from, value: f(from) };
}
