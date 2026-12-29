// (0, 1) under [0.9 20; 0 0.5], with the two pieces that A only scales.

export type Vec = [number, number];
export const A: [Vec, Vec] = [[0.9, 20], [0, 0.5]];
export const START: Vec = [0, 1];
export const PIECES: { factor: number; at0: Vec }[] = [
  { factor: 0.9, at0: [50, 0] },
  { factor: 0.5, at0: [-50, 1] },
];

export const times = ([[a, b], [c, d]]: [Vec, Vec], [x, y]: Vec): Vec => [a * x + b * y, c * x + d * y];

/** The vector itself, by multiplying k times. */
export function after(k: number): Vec {
  let x = START;
  for (let i = 0; i < k; i++) x = times(A, x);
  return x;
}

/** The two pieces, each by its own factor. */
export const pieces = (k: number): Vec[] => PIECES.map((p) => [p.at0[0] * p.factor ** k, p.at0[1] * p.factor ** k]);
