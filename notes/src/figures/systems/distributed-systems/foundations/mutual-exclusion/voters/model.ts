// Twenty-five machines in a square whose edges meet, so that row 5 is followed
// by row 1. One shape, drawn around A, decides whom every machine asks.

export const SIDE = 5;
export const N = SIDE * SIDE;
/** A stands in the middle, where its list is easiest to see. */
export const A = 12;
/** No shape of five works, and the test tries them all. */
export const LEAST = 6;

const mod = (x: number) => ((x % SIDE) + SIDE) % SIDE;
export const row = (i: number) => Math.floor(i / SIDE);
export const col = (i: number) => i % SIDE;
export const at = (r: number, c: number) => mod(r) * SIDE + mod(c);

/** The machines m asks, given the ones A asks. */
export const listOf = (shape: number[], m: number): number[] => shape.map((v) => at(row(v) + row(m) - row(A), col(v) + col(m) - col(A)));

export const shared = (shape: number[], m: number): number[] => {
  const mine = new Set(shape);
  return listOf(shape, m).filter((v) => mine.has(v));
};

const far = (m: number) => (row(m) - row(A)) ** 2 + (col(m) - col(A)) ** 2;
/** The other machines, the nearest to A first, below and to the right before above and to the left. */
const NEAREST = Array.from({ length: N }, (_, m) => m)
  .filter((m) => m !== A)
  .sort((x, y) => far(x) - far(y) || y - x);

export interface Verdict {
  /** Machines that have no voter in common with A. The square looks the same from everywhere, so this settles every pair. */
  apart: number[];
  /** The machine that shares fewest voters with A, the nearest one if several do; `keep` if it is one of those. */
  b: number;
  common: number;
}

export function judge(shape: number[], keep = -1): Verdict {
  const others = NEAREST;
  const n = others.map((m) => shared(shape, m).length);
  const common = Math.min(...n);
  const fewest = others.filter((_, i) => n[i] === common);
  return { apart: common ? [] : fewest, b: fewest.includes(keep) ? keep : fewest[0], common };
}

const cross = (r: number, c: number) => [at(row(A) + r, col(A) + c)];
export const SHAPES: Record<string, number[]> = {
  row: [10, 11, 12, 13, 14],
  cross: [2, 7, 10, 11, 12, 13, 14, 17, 22],
  six: [...cross(0, 0), ...cross(0, 1), ...cross(0, 2), ...cross(1, 0), ...cross(2, 1), ...cross(3, 3)],
};
