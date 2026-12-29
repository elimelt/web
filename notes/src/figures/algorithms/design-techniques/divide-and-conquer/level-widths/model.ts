// The recursion tree of a call that leaves a pieces of half its size and does
// one unit of work per item: pieces on each level, and the level's work as a
// share of the first level's.

export interface Level {
  pieces: number;
  size: number;
  work: number;
}

export function levels(a: number, cuts: number): Level[] {
  return Array.from({ length: cuts + 1 }, (_, i) => ({ pieces: a ** i, size: 0.5 ** i, work: (a / 2) ** i }));
}
