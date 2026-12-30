// Seven recorded runs of the toy login server's refusals: how well a time tells the names with an account from the others.

import { PAIRS, PLACES, SPAN, STEPS } from "./data.ts";

export type Version = "first" | "second" | "third";
export const VERSIONS: Version[] = ["first", "second", "third"];
export const TRIES = STEPS;
export const RUNS = 7;
export const HALF = 20;
export const ALL = HALF * HALF;
export { SPAN };

export interface Run {
  /** Microseconds from the middle of the names without an account; beyond SPAN it is only known to be further. */
  has: number[];
  none: number[];
  /** Of all pairs of a name with an account and one without: in how many the first took longer. */
  pairs: number;
}

export const runs = (version: Version, step: number): Run[] =>
  Array.from({ length: RUNS }, (_, r) => {
    const at = r * TRIES.length + step;
    const all = PLACES[version][at];
    return { has: all.slice(0, HALF), none: all.slice(HALF), pairs: PAIRS[version][at] };
  });

/** If times said nothing, the count of pairs would lie in here in 19 runs of 20 (the rank-sum test's approximation). */
const spread = 1.96 * Math.sqrt((HALF * HALF * (2 * HALF + 1)) / 12);
export const CHANCE = [Math.ceil(ALL / 2 - spread), Math.floor(ALL / 2 + spread)] as const;
export const tells = (pairs: number): boolean => pairs < CHANCE[0] || pairs > CHANCE[1];
