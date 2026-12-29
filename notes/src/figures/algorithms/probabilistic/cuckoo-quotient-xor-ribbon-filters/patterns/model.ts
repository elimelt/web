// Which cells a key may use under three designs, drawn at random by each design's rule.

import { fmix } from "../strangers/model.ts";

export const KEYS = 60;
export const CELLS = 72;
export const SEGMENT = 6;
export const RUN = 16;

export type Design = "xor" | "fuse" | "ribbon";

/** A number below n from key, use and design; no two uses share one. */
const draw = (key: number, use: number, n: number): number => Math.floor((fmix(Math.imul(key + 1, 0x9e3779b1) ^ Math.imul(use + 1, 0x85ebca77)) / 2 ** 32) * n);

export function cells(design: Design, key: number): number[] {
  if (design === "xor") return [0, 1, 2].map((block) => (block * CELLS) / 3 + draw(key, block, CELLS / 3));
  if (design === "fuse") {
    const first = draw(key, 3, CELLS / SEGMENT - 2);
    return [0, 1, 2].map((i) => (first + i) * SEGMENT + draw(key, 4 + i, SEGMENT));
  }
  const start = draw(key, 7, CELLS - RUN + 1);
  return Array.from({ length: RUN }, (_, i) => start + i).filter((_, i) => i === 0 || draw(key, 8 + i, 2));
}

/** Keys per cell, averaged over each segment. */
export function load(design: Design): number[] {
  const n = new Array(CELLS / SEGMENT).fill(0);
  for (const c of rows(design).flat()) n[Math.floor(c / SEGMENT)] += 1 / SEGMENT;
  return n;
}

/** One row per key, sorted by the first cell. */
export function rows(design: Design): number[][] {
  return Array.from({ length: KEYS }, (_, k) => cells(design, k)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
