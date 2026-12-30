// One 5x5 filter of the network at one place: the patch under it, the
// weights, and the sum that becomes one value of the map.

import { B1, DIGITS, K, N, run, W1 } from "../slide/model.ts";

export const FILTER = 5; // answers to a stroke with nothing under it
export const IMAGE = DIGITS[9].image;
export const WEIGHTS = W1.subarray(FILTER * K * K, (FILTER + 1) * K * K);
export const CONSTANT = B1[FILTER];
export const MAP = run(IMAGE).map1.subarray(FILTER * N * N, (FILTER + 1) * N * N);

export interface Place {
  y: number;
  x: number;
}
export const OPENING: Place = { y: 15, x: 12 };

export const inside = (p: Place): Place => ({ y: Math.max(0, Math.min(N - 1, p.y)), x: Math.max(0, Math.min(N - 1, p.x)) });

export function apply({ y, x }: Place): { patch: number[]; sum: number } {
  const patch = Array.from({ length: K * K }, (_, i) => {
    const row = y - 2 + Math.floor(i / K);
    const col = x - 2 + (i % K);
    return row >= 0 && row < N && col >= 0 && col < N ? IMAGE[row * N + col] : 0;
  });
  return { patch, sum: patch.reduce((s, v, i) => s + v * WEIGHTS[i], CONSTANT) };
}
