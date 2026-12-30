// 537 hits on 24 by 24 squares, the size of Clarke's count. A share of them is aimed at a few squares. No DOM.

import { generator } from "../scatter/model.ts";

export const SIDE = 24;
export const SQUARES = SIDE * SIDE;
export const HITS = 537;
export const TARGETS = 12;
/** The most that the slider can aim, in percent. */
export const MOST = 15;

export const EXPECTED = (HITS * (HITS - 1)) / 2 / SQUARES;
export const DEVIATION = Math.sqrt(EXPECTED * (1 - 1 / SQUARES));

export interface Hit {
  x: number;
  y: number;
  aimed: boolean;
}

/**
 * Every hit gets the same random numbers whatever the share, so moving the slider
 * redirects a few hits and leaves the others where they are.
 */
export function raid(seed: number, percent: number): Hit[] {
  const random = generator(seed);
  const targets: number[] = [];
  while (targets.length < TARGETS) {
    const t = Math.floor(random() * SQUARES);
    if (!targets.includes(t)) targets.push(t);
  }
  const aimed = Math.round((HITS * percent) / 100);
  return Array.from({ length: HITS }, (_, i) => {
    const x = random() * SIDE;
    const y = random() * SIDE;
    const t = targets[Math.floor(random() * TARGETS)];
    return i < aimed ? { x: (t % SIDE) + (x % 1), y: Math.floor(t / SIDE) + (y % 1), aimed: true } : { x, y, aimed: false };
  });
}

export function counts(hits: readonly Hit[]): number[] {
  const held = new Array<number>(SQUARES).fill(0);
  for (const { x, y } of hits) held[Math.floor(y) * SIDE + Math.floor(x)]++;
  return held;
}

/** How many of `maps` draws at this share have more pairs than two standard deviations above the average. */
export function flagged(percent: number, maps: number): number {
  let n = 0;
  for (let s = 0; s < maps; s++) n += Number(pairs(counts(raid(1e6 + s, percent))) > EXPECTED + 2 * DEVIATION);
  return n;
}

export const pairs = (held: readonly number[]): number => held.reduce((s, k) => s + (k * (k - 1)) / 2, 0);
