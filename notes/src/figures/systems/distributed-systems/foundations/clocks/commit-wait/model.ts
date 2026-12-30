// Spanner's commit wait at its worst. The first transaction runs on a server
// whose clock is as fast as the bound allows, the second on one that is as slow.
// Times are true ms after the first transaction picks its timestamp.

export const EPS = 4;

/** TrueTime's answer on a server whose clock is off by `error`. */
export const interval = (t: number, error: number, eps = EPS): [number, number] => [t + error - eps, t + error + eps];

export interface Pair {
  first: [number, number];
  /** The first transaction's timestamp: the latest time it could be. */
  s1: number;
  second: [number, number];
  s2: number;
}

/** The second transaction starts the moment the first is reported done. */
export function pair(wait: number, error1 = EPS, error2 = -EPS, eps = EPS): Pair {
  const first = interval(0, error1, eps);
  const second = interval(wait, error2, eps);
  return { first, s1: first[1], second, s2: second[1] };
}
