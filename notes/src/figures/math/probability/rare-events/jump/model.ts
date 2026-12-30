// A day of 100 jobs, one after another, that average a minute each. Overloaded days are drawn exactly
// from the days that take 150 minutes or more, for two laws of the length of a job.

export const JOBS = 100;
export const LIMIT = 150;
/** Heavy tail: a job is longer than x minutes with probability (SHORTEST / x) ** POWER. */
export const POWER = 2.5;
export const SHORTEST = 0.6;

export type Law = "exponential" | "heavy";

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296;
  };
}

export const total = (day: readonly number[]): number => day.reduce((a, b) => a + b, 0);

const one = (law: Law, next: () => number): number => (law === "exponential" ? -Math.log(next()) : SHORTEST * next() ** (-1 / POWER));
export const anyDay = (law: Law, next: () => number): number[] => Array.from({ length: JOBS }, () => one(law, next));

/**
 * The total of 100 exponential jobs, given that it is at least LIMIT. The chance of more than t is the
 * chance of fewer than 100 events by time t in a Poisson process, so invert that by bisection.
 */
function longTotal(next: () => number): number {
  const above = (t: number): number => {
    // e^-t t^k / k! for k = 99 down to 0, as multiples of the last, which cancels in the ratio below.
    let term = 1;
    let sum = 0;
    for (let k = JOBS - 1; k >= 0; k--) {
      sum += term;
      term *= k / t;
    }
    return Math.log(sum) - t + (JOBS - 1) * Math.log(t);
  };
  const target = Math.log(next()) + above(LIMIT);
  let low = LIMIT;
  let high = LIMIT + 200;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (above(mid) > target) low = mid;
    else high = mid;
  }
  return low;
}

/** One day out of those that reach the limit. */
export function longDay(law: Law, next: () => number): number[] {
  if (law === "exponential") {
    // Given their total, exponential jobs split it in proportions that don't depend on it.
    const day = anyDay(law, next);
    const scale = longTotal(next) / total(day);
    return day.map((x) => x * scale);
  }
  // About one day in 590 is this long, so draw days until one is.
  for (;;) {
    const day = anyDay(law, next);
    if (total(day) >= LIMIT) return day;
  }
}

/** Time limits on offer, in minutes, 0 for none, with how often a day still takes 150 minutes (check.py). */
export const CAPS = [0, 20, 10, 5];
export const ODDS: Record<Law, string[]> = {
  exponential: ["170,000", "170,000", "180,000", "760,000"],
  heavy: ["590", "46,000", "3.9 million", "27 billion"],
};
/** The same day if every job is stopped at the limit. */
export const stopped = (day: readonly number[], cap: number): number[] => (cap ? day.map((x) => Math.min(x, cap)) : [...day]);

/** An ordinary day first, then the overloaded ones. */
export function days(law: Law, round: number, overloaded = 4): number[][] {
  const next = random(round * 65_537 + (law === "heavy" ? 1 : 2));
  return [anyDay(law, next), ...Array.from({ length: overloaded }, () => longDay(law, next))];
}
