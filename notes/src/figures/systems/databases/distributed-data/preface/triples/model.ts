// Nine machines in a 3 by 3 square hold 504 pieces, three copies of each. A
// placement is the list of triples of machines that may hold the copies of one
// piece; the pieces are dealt evenly over it. No DOM here.

export const MACHINES = "ABCDEFGHI";
export const PIECES = 504;
export const PER_MACHINE = (PIECES * 3) / 9;

export type Placement = "any" | "row" | "line" | "rack";
export const PLACEMENTS: Placement[] = ["any", "row", "line", "rack"];

/** The 12 lines of the square, going on at the opposite edge: rows, columns, both kinds of diagonal. */
export const LINES: number[][] = [];
for (const at of [(i: number, j: number) => [i, j], (i: number, j: number) => [j, i], (i: number, j: number) => [j, (i + j) % 3], (i: number, j: number) => [j, (i + 3 - j) % 3]])
  for (let i = 0; i < 3; i++)
    LINES.push(
      [0, 1, 2]
        .map((j) => at(i, j))
        .map(([r, c]) => 3 * r + c)
        .sort((a, b) => a - b),
    );

const same = (a: number[], b: number[]) => a.every((x, i) => x === b[i]);

/** All 84 triples: rows, then columns and diagonals, then the rest. */
export const TRIPLES: number[][] = [...LINES];
for (let a = 0; a < 9; a++)
  for (let b = a + 1; b < 9; b++)
    for (let c = b + 1; c < 9; c++) {
      const t = [a, b, c];
      if (!LINES.some((l) => same(l, t))) TRIPLES.push(t);
    }

/** The stretch of TRIPLES that holds pieces. "rack" leaves out the rows. */
const SPAN: Record<Placement, [number, number]> = { row: [0, 3], line: [0, 12], rack: [3, 12], any: [0, 84] };
export const holds = (p: Placement, i: number): boolean => i >= SPAN[p][0] && i < SPAN[p][1];
export const groups = (p: Placement): number[][] => TRIPLES.slice(...SPAN[p]);

export const perGroup = (p: Placement): number => PIECES / groups(p).length;

/** Pieces with exactly `gone` of their three copies on machines that are off. */
export function hit(p: Placement, off: number[], gone: number): number {
  const down = new Set(off);
  return groups(p).filter((t) => t.filter((m) => down.has(m)).length === gone).length * perGroup(p);
}

export const lost = (p: Placement, off: number[]): number => hit(p, off, 3);

/** Pieces that machines a and b both hold. */
export const shared = (p: Placement, a: number, b: number): number => groups(p).filter((t) => t.includes(a) && t.includes(b)).length * perGroup(p);

/** The machines that hold other copies of what machine a holds. */
export const helpers = (p: Placement, a: number): number[] => [...MACHINES].map((_, b) => b).filter((b) => b !== a && shared(p, a, b) > 0);
