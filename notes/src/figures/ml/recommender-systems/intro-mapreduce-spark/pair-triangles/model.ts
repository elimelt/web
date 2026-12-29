// 400 real sessions as triangles whose area is the records each sends: one
// unit square for each pair of its books.

import data from "./sizes.json" with { type: "json" };

/** Distinct books in each of the 400 sessions, longest first. */
export const SIZES: number[] = data.sizes;
export const CAPS = [5, 10, 15, 20, 30, 40, 50, 75, 100, 176];

export const pairs = (n: number): number => (n * (n - 1)) / 2;
export const records = (cap: number): number => SIZES.reduce((t, n) => t + pairs(Math.min(n, cap)), 0);

/** The side of a right triangle whose area is the pairs of n books. */
export const side = (n: number): number => Math.sqrt(n * (n - 1));

export interface Placed {
  n: number;
  x: number;
  y: number;
}

/** The longest session at the left, the others on shelves in the space beside it, longest first. */
export function layout(width: number, gap: number): { placed: Placed[]; height: number } {
  const [first, ...rest] = SIZES;
  const left = side(first) + 3 * gap;
  const placed: Placed[] = [{ n: first, x: 0, y: 0 }];
  let [x, y, shelf] = [left, 0, 0];
  for (const n of rest) {
    if (x + side(n) > width) {
      y += shelf + gap;
      [x, shelf] = [left, 0];
    }
    placed.push({ n, x, y });
    x += side(n) + gap;
    shelf = Math.max(shelf, side(n));
  }
  return { placed, height: Math.max(side(first), y + shelf) };
}
