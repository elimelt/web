// Fits a line to three points one coefficient at a time: the best height with
// the slope held, then the best slope with the height held. The line is
// h + s (t - p), so h is its height at the pivot p.

export const T = [0, 1, 2];
export const B = [6, 0, 0];

export interface Line { h: number; s: number; p: number }
export type Kind = "height" | "slope";

export const at = (l: Line, t: number): number => l.h + l.s * (t - l.p);
export const errors = (l: Line): number[] => T.map((t, i) => B[i] - at(l, t));
export const squares = (l: Line): number => errors(l).reduce((sum, e) => sum + e * e, 0);

/** The best multiple of a column a for what is left of b: a·r / a·a. */
const cover = (a: number[], r: number[]): number => a.reduce((sum, v, i) => sum + v * r[i], 0) / a.reduce((sum, v) => sum + v * v, 0);

export function improve(l: Line, kind: Kind): Line {
  const ones = T.map(() => 1);
  const tilt = T.map((t) => t - l.p);
  return kind === "height" ? { ...l, h: cover(ones, tilt.map((u, i) => B[i] - l.s * u)) } : { ...l, s: cover(tilt, B.map((y) => y - l.h)) };
}

/** The start and the lines after 1, 2, ... moves, height first. */
export function inTurn(p: number, moves: number): Line[] {
  const lines: Line[] = [{ h: 0, s: 0, p }];
  for (let i = 0; i < moves; i++) lines.push(improve(lines[i], i % 2 ? "slope" : "height"));
  return lines;
}

/** Moves until the slope is within 1% of the best one, which is -3. */
export function movesNeeded(p: number): number {
  let l: Line = { h: 0, s: 0, p };
  for (let i = 0; i < 1000; i++) {
    if (Math.abs(l.s + 3) <= 0.03 + 1e-12) return i;
    l = improve(l, i % 2 ? "slope" : "height");
  }
  return Infinity;
}

/** The angle in degrees between (1, 1, 1) and t - p. */
export function angle(p: number): number {
  const u = T.map((t) => t - p);
  const sum = u.reduce((a, b) => a + b, 0);
  return (Math.acos(sum / Math.sqrt(T.length * u.reduce((a, v) => a + v * v, 0))) * 180) / Math.PI;
}

export type Vec = [number, number, number];

/** Lengths along (1,1,1), along (-1,0,1), and along (1,-2,1), which is perpendicular to every line's values. */
export const inPlane = ([x, y, z]: Vec): Vec => [(x + y + z) / Math.sqrt(3), (z - x) / Math.sqrt(2), (x - 2 * y + z) / Math.sqrt(6)];
export const values = (l: Line): Vec => [at(l, 0), at(l, 1), at(l, 2)];
