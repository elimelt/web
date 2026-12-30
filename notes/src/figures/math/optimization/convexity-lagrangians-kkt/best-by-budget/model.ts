// The best total as a function of the budget, and the lines that prices put
// above it: power that can be divided, and two jobs that run whole or not at all.

import { NOISE, bought, ceiling } from "../priced-power/model.ts";

export type Kind = "power" | "jobs";

export interface Curve {
  /** The most that a budget can earn. */
  best: (budget: number) => number;
  /** The best score at a price, when the budget is one. */
  ceiling: (price: number) => number;
  /** The amounts bought at that price: there the line meets the curve. */
  touches: (price: number) => number[];
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

/** Pour the budget over the noise, quietest channel first. */
export function bestPower(budget: number): number {
  let level = 0;
  for (let k = 1; k <= NOISE.length; k++) {
    const next = (budget + sum(NOISE.slice(0, k))) / k;
    if (next <= NOISE[k - 1]) break;
    level = next;
  }
  return sum(NOISE.map((a) => Math.max(0, Math.log(level / a))));
}

export const JOB = { value: 5, size: 0.6 };
const JOBS = 2;
const FAIR = JOB.value / JOB.size;
/** Steps of 0.6, with room for rounding at each corner. */
export const bestJobs = (budget: number): number => JOB.value * Math.min(JOBS, Math.floor(budget / JOB.size + 1e-9));

export const CURVES: Record<Kind, Curve> = {
  power: { best: bestPower, ceiling, touches: (price) => [sum(NOISE.map((_, i) => bought(i, price)))] },
  jobs: {
    best: bestJobs,
    ceiling: (price) => price + JOBS * Math.max(0, JOB.value - price * JOB.size),
    // At the fair price a job may as well run as not.
    touches: (price) => (Math.abs(price - FAIR) < 0.005 ? [0, JOB.size, JOBS * JOB.size] : [price < FAIR ? JOBS * JOB.size : 0]),
  },
};

/** The line that a price draws: its ceiling, for any budget. */
export const line = (of: Kind, price: number, budget: number): number => CURVES[of].ceiling(price) + price * (budget - 1);

/** `lowest` is the price whose line is lowest over a budget of one. */
export const PRICES: Record<Kind, { min: number; max: number; start: number; lowest: number }> = {
  power: { min: 0.5, max: 3, start: 1 / 0.95, lowest: 1 / 0.95 },
  jobs: { min: 4, max: 14, start: FAIR, lowest: FAIR },
};

export const parse = (of: Kind, text: string): number => {
  const { min, max, lowest } = PRICES[of];
  const price = Number(text);
  // The slider moves in hundredths and can't hit the lowest price itself.
  return Math.abs(price - lowest) < 0.005 ? lowest : Math.min(max, Math.max(min, price));
};
