// Recorded times of the toy login server's refusals, and how well a time tells the names with an account from the others.

import { MIDDLE, STEPS } from "./data.ts";

export type Version = "first" | "second" | "third";
export const VERSIONS: Version[] = ["first", "second", "third"];
export const TRIES = STEPS;
export const HALF = 20;

export interface Dot {
  /** Microseconds, the middle of this name's first n tries. */
  us: number;
  account: boolean;
}

export const dots = (version: Version, step: number): Dot[] => MIDDLE[version][step].map((us, i) => ({ us, account: i < HALF }));

/** Of all pairs of a name with an account and one without: in how many the first took longer. */
export function slower(all: Dot[]): number {
  const without = all.filter((d) => !d.account).map((d) => d.us);
  return all.filter((d) => d.account).reduce((sum, d) => sum + without.filter((us) => us < d.us).length, 0);
}

export const middle = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/** Puts dots of one row side by side: the lowest level at which each keeps `gap` from the dots already there. */
export function stack(xs: number[], gap: number): number[] {
  const level: number[] = [];
  const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
  const ends: number[] = [];
  for (const i of order) {
    let l = 0;
    while (l < ends.length && xs[i] - ends[l] < gap) l++;
    ends[l] = xs[i];
    level[i] = l;
  }
  return level;
}
