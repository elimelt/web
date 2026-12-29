// Nine machines in a 3 by 3 square hold 168 pieces, three copies of each. A
// placement is the list of triples of machines that may hold the copies of one
// piece; the pieces are dealt evenly over it. No DOM here.

export const MACHINES = "ABCDEFGHI";
export const PIECES = 168;
export const PER_MACHINE = (PIECES * 3) / 9;

export type Placement = "any" | "row" | "rowcol" | "line";
export const PLACEMENTS: Placement[] = ["any", "row", "rowcol", "line"];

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

/** All 84 triples, the lines first, so that each placement fills the front of the list. */
export const TRIPLES: number[][] = [...LINES];
for (let a = 0; a < 9; a++)
  for (let b = a + 1; b < 9; b++)
    for (let c = b + 1; c < 9; c++) {
      const t = [a, b, c];
      if (!LINES.some((l) => same(l, t))) TRIPLES.push(t);
    }

/** How many of TRIPLES, from the front, hold pieces. */
export const GROUPS: Record<Placement, number> = { row: 3, rowcol: 6, line: 12, any: 84 };

export const perGroup = (p: Placement): number => PIECES / GROUPS[p];

/** Pieces with exactly `gone` of their three copies on machines that are off. */
export function hit(p: Placement, off: number[], gone: number): number {
  const down = new Set(off);
  return TRIPLES.slice(0, GROUPS[p]).filter((t) => t.filter((m) => down.has(m)).length === gone).length * perGroup(p);
}

export const lost = (p: Placement, off: number[]): number => hit(p, off, 3);

/** Pieces that machines a and b both hold. */
export const shared = (p: Placement, a: number, b: number): number => TRIPLES.slice(0, GROUPS[p]).filter((t) => t.includes(a) && t.includes(b)).length * perGroup(p);

/** The machines that hold other copies of what machine a holds. */
export const helpers = (p: Placement, a: number): number[] => [...MACHINES].map((_, b) => b).filter((b) => b !== a && shared(p, a, b) > 0);
