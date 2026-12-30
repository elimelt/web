// Points in a disc at a random angle and at distance random() ** power. Ten
// equal slices of random() become ten rings that hold a tenth of the points each.

import { uniform } from "../uniform.ts";

export const POINTS = 1000;
export const SLICES = 10;
export const POWER = { min: 0.3, max: 1.2, step: 0.05, start: 1 };

export interface Point {
  /** The random number the distance is made from. */
  u: number;
  angle: number;
}
export const points: Point[] = (() => {
  const next = uniform(312);
  return Array.from({ length: POINTS }, () => ({ angle: 2 * Math.PI * next(), u: next() }));
})();

/** Where the boundaries between slices land: 11 distances from 0 to 1. */
export const edges = (power: number): number[] => Array.from({ length: SLICES + 1 }, (_, k) => (k / SLICES) ** power);

/** Mass per length in each ring: a tenth over its width. */
export const heights = (power: number): number[] => edges(power).slice(1).map((e, k) => 1 / SLICES / (e - (k / SLICES) ** power));

/** Exact density of the distance. */
export const density = (power: number, r: number): number => r ** (1 / power - 1) / power;

/** Points per area in the innermost ring over points per area in the outermost. */
export function crowding(power: number): number {
  const e = edges(power);
  return (1 - e[SLICES - 1] ** 2) / e[1] ** 2;
}
