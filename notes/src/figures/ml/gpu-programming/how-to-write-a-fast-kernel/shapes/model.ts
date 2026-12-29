// Shapes of 32 matrix elements, and the sectors that cover them. Seen on the
// input, a read sector is 8 elements of one row and a write sector, which is
// 8 elements of an output row, is 8 elements of one column.

type At = Array<[number, number]>;
export const SIDE = 32;

export const SHAPES: Array<{ name: string; at: At }> = [
  { name: "Along a row", at: Array.from({ length: 32 }, (_, i) => [8, i]) },
  { name: "Down a column", at: Array.from({ length: 32 }, (_, i) => [i, 8]) },
  { name: "8 rows by 4", at: Array.from({ length: 32 }, (_, i) => [8 + (i % 8), 8 + Math.floor(i / 8)]) },
];

export function cover(at: At): { reads: number; writes: number; readOnly: At; writeOnly: At } {
  const inShape = new Set(at.map(([r, c]) => r * SIDE + c));
  const reads = new Set(at.map(([r, c]) => r * SIDE + (c >> 3)));
  const writes = new Set(at.map(([r, c]) => (r >> 3) * SIDE + c));
  const all = Array.from({ length: SIDE * SIDE }, (_, i): [number, number] => [Math.floor(i / SIDE), i % SIDE]).filter(([r, c]) => !inShape.has(r * SIDE + c));
  return {
    reads: reads.size,
    writes: writes.size,
    readOnly: all.filter(([r, c]) => reads.has(r * SIDE + (c >> 3))),
    writeOnly: all.filter(([r, c]) => writes.has((r >> 3) * SIDE + c) && !reads.has(r * SIDE + (c >> 3))),
  };
}

/**
 * The fewest sectors, read plus written, that any 32 elements need. Inside
 * one aligned 8 x 8 square, r read sectors and w write sectors meet in at
 * most r * w elements, and squares share no sectors.
 */
export function fewest(elements: number): number {
  const best = new Array<number>(elements + 1).fill(Infinity);
  best[0] = 0;
  for (let n = 1; n <= elements; n++)
    for (let r = 1; r <= 8; r++) for (let w = 1; w <= 8; w++) best[n] = Math.min(best[n], best[Math.max(0, n - r * w)] + r + w);
  return best[elements];
}
