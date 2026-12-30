// Short names of real commits, compared pair by pair. Commit j stands in column
// j and is compared with each commit before it, so a column is one pair taller
// than the last.

import { LINES } from "./data.ts";

export const SIZE = 96;
export const DIGITS = [1, 2, 3];
export const BATCHES: string[][] = LINES.map((l) => l.match(/.{3}/g)!);

export interface State {
  /** How many commits have come, 1 to SIZE. */
  n: number;
  /** Digits kept of each name. */
  digits: number;
  batch: number;
}

/** A pair of equal names: commit i came before commit j. Both count from 1. */
export type Match = [i: number, j: number];

export const pairs = (n: number): number => (n * (n - 1)) / 2;
export const names = (digits: number): number => 16 ** digits;

/** Every pair of equal names in a batch, in the order in which the later one comes. */
export function matches({ digits, batch }: State): Match[] {
  const cut = BATCHES[batch].map((x) => x.slice(0, digits));
  const out: Match[] = [];
  for (let j = 1; j < SIZE; j++) for (let i = 0; i < j; i++) if (cut[i] === cut[j]) out.push([i + 1, j + 1]);
  return out;
}

/** Where a name first came a second time, for each batch, or nothing if all differ. */
export const firsts = (digits: number): (number | undefined)[] => BATCHES.map((_, batch) => matches({ n: SIZE, digits, batch })[0]?.[1]);

/** The chance of at least one equal pair among n names that are equally likely. */
export function chance(n: number, digits: number): number {
  let none = 1;
  for (let i = 1; i < n; i++) none *= Math.max(0, 1 - i / names(digits));
  return 1 - none;
}
