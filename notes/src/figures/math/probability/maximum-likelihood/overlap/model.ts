// Two people list bugs independently. How well does each total number of bugs
// predict the number that is on both lists?

export const FIRST = 10;
export const SECOND = 12;
/** A total is in the range if its likelihood is at least a seventh of the best. */
export const SHARE = 7;

const LOG_FACTORIAL = [0];
function logFactorial(n: number): number {
  for (let i = LOG_FACTORIAL.length; i <= n; i++) LOG_FACTORIAL.push(LOG_FACTORIAL[i - 1] + Math.log(i));
  return LOG_FACTORIAL[n];
}
const logChoose = (n: number, k: number): number => logFactorial(n) - logFactorial(k) - logFactorial(n - k);

/** Bugs found by at least one of the two. */
export const found = (both: number): number => FIRST + SECOND - both;

/** The chance that the lists share exactly `both` bugs if there are `total`. */
export function likelihood(total: number, both: number): number {
  if (total < found(both)) return 0;
  return Math.exp(logChoose(FIRST, both) + logChoose(total - FIRST, SECOND - both) - logChoose(total, SECOND));
}

export interface Estimate {
  /** Totals with the highest likelihood; none if it rises for ever. */
  best: number[];
  height: number;
  /** First and last total in the range. */
  low: number;
  high: number;
}

export function estimate(both: number): Estimate {
  const least = found(both);
  const best: number[] = [];
  let height = 1;
  if (both > 0) {
    const last = Math.floor((FIRST * SECOND) / both);
    height = likelihood(last, both);
    if (last > least && FIRST * SECOND === last * both) best.push(last - 1);
    best.push(last);
  }
  // One total has exactly a seventh of the best, so allow for rounding.
  const inside = (n: number) => likelihood(n, both) * SHARE >= height * (1 - 1e-9);
  let low = least;
  while (!inside(low)) low++;
  let high = Infinity;
  if (both > 0) {
    high = best[best.length - 1];
    while (inside(high + 1)) high++;
  }
  return { best, height, low, high };
}
