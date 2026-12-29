// Two tasks with 3 tickets and 1. How many turns the first has had, against the
// three quarters it is due, under a lottery and under stride.

import { mulberry32 } from "../random.ts";

export const TURNS = 10_000;
export const P = 3 / 4;
/** The curves are drawn through every STEP-th turn. */
export const STEP = 20;

/** Turns ahead of its due (negative: behind) after 0, STEP, 2 STEP, ... draws. */
export function lottery(seed: number): number[] {
  const rand = mulberry32(seed);
  const ahead = [0];
  let won = 0;
  for (let k = 1; k <= TURNS; k++) {
    if (rand() < P) won++;
    if (k % STEP === 0) ahead.push(won - k * P);
  }
  return ahead;
}

/** The largest distance from its due that stride reaches at any turn. */
export function strideWorst(): number {
  let [a, b, got, worst] = [1, 3, 0, 0]; // due dates in thirds of a unit
  for (let k = 1; k <= TURNS; k++) {
    if (a <= b) {
      a += 1;
      got++;
    } else b += 3;
    worst = Math.max(worst, Math.abs(got - k * P));
  }
  return worst;
}

/** Share of the processor after k turns, in percent. */
export const shareAt = (ahead: number, k: number): number => 100 * (P + ahead / k);

/** Two standard deviations of a lottery's error after k draws. */
export const spread = (k: number): number => 2 * Math.sqrt(k * P * (1 - P));
