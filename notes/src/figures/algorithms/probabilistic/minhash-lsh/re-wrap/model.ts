// 256 recorded coins per pair of pages (1: the two minima agree), cut into bands.

import data from "./data.json" with { type: "json" };

export const COINS = 256;
export const WIDTHS = data.found.length;
export type PairId = keyof typeof data.pairs;
export const isPair = (id: string): id is PairId => id in data.pairs;
export const pair = (id: PairId) => data.pairs[id];

export const bandsOf = (r: number): number => Math.floor(COINS / r);

/** The bands of r coins that are all heads. Coins left over at the end don't count. */
export function fullBands(coins: string, r: number): number[] {
  const full: number[] = [];
  for (let i = 0; i < bandsOf(r); i++) if (!coins.slice(i * r, (i + 1) * r).includes("0")) full.push(i);
  return full;
}

/** Chance that at least one of b bands of r coins is all heads, if a coin is heads with chance J. */
export const chance = (J: number, b: number, r: number): number => 1 - (1 - J ** r) ** b;

/** Of the recorded pairs around each similarity, the share with a full band. */
export const measured = (r: number): [number, number][] => data.found[r - 1].map((n, q) => [data.binJ[q], n / 100]);
