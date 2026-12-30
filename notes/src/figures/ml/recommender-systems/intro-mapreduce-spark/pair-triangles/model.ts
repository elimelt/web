// 400 real sessions as triangles whose area is the records each sends: the
// pairs of n books are half of an n by n table without its diagonal.

import data from "./sizes.json" with { type: "json" };

/** Distinct books in each of the 400 sessions, longest first. */
export const SIZES: number[] = data.sizes;
export const CAPS = [5, 10, 15, 20, 30, 50, 75, 100, 150, 200];
/** Sessions of more books than this are drawn apart from the rest. */
export const LONG = 20;
/** Length of one book's side in the drawing. One scale for every session and cap. */
export const SCALE = 0.45;

export const pairs = (n: number): number => (n * (n - 1)) / 2;
export const records = (cap: number, sizes = SIZES): number => sizes.reduce((t, n) => t + pairs(Math.min(n, cap)), 0);

/** The side of a right triangle whose area is the pairs of n books, times SCALE squared. */
export const side = (n: number): number => SCALE * Math.sqrt(n * (n - 1));

export interface Placed {
  n: number;
  x: number;
  y: number;
}

/** Sessions on shelves, in the order given. */
export function layout(sizes: number[], width: number, gap: number): { placed: Placed[]; height: number } {
  const placed: Placed[] = [];
  let [x, y, shelf] = [0, 0, 0];
  for (const n of sizes) {
    if (x + side(n) > width) {
      y += shelf + gap;
      [x, shelf] = [0, 0];
    }
    placed.push({ n, x, y });
    x += side(n) + gap;
    shelf = Math.max(shelf, side(n));
  }
  return { placed, height: y + shelf };
}
