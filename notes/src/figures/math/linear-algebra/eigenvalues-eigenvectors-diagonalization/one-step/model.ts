// (1, 0) under [3 1; 1 3], with the two pieces that A only scales.

import { times, type Vec } from "../two-pieces/model.ts";

export const A: [Vec, Vec] = [[3, 1], [1, 3]];
export const START: Vec = [1, 0];
export const PIECES: { factor: number; at0: Vec }[] = [
  { factor: 4, at0: [0.5, 0.5] },
  { factor: 2, at0: [0.5, -0.5] },
];

export const NEXT: Vec = times(A, START);
export const nextPieces: Vec[] = PIECES.map((p) => [p.at0[0] * p.factor, p.at0[1] * p.factor]);
