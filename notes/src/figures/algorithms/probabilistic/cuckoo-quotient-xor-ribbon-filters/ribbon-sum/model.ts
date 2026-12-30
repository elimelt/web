// Rows of a ribbon: a run of cells, given by where it begins and which of the
// next cells it uses, and the bit that its cells should add up to.

export interface Row { start: number; uses: number[]; bit: number }

/** Adds two rows that begin at the same cell and drops the zeros the sum begins with. No cells left: null. */
export function add(a: Row, b: Row): Row | null {
  if (a.start !== b.start) throw new Error("rows must begin at the same cell");
  const uses = Array.from({ length: Math.max(a.uses.length, b.uses.length) }, (_, i) => (a.uses[i] ?? 0) ^ (b.uses[i] ?? 0));
  const first = uses.indexOf(1);
  return first < 0 ? null : { start: a.start + first, uses: uses.slice(first), bit: a.bit ^ b.bit };
}

/** Gives each row a first cell of its own. A row that runs out of cells is left out, and must then want 0. */
export function eliminate(rows: Row[]): Map<number, Row> {
  const own = new Map<number, Row>();
  for (const row of rows) {
    let left: Row | null = row;
    let before = row;
    while (left && own.has(left.start)) {
      before = left;
      left = add(left, own.get(left.start)!);
    }
    if (left) own.set(left.start, left);
    else if (before.bit !== own.get(before.start)!.bit) throw new Error("contradiction");
  }
  return own;
}

/** Settles the cells from the last to the first. */
export function settle(own: Map<number, Row>, cells: number): number[] {
  const at = new Array(cells).fill(0);
  for (let c = cells - 1; c >= 0; c--) {
    const row = own.get(c);
    if (row) at[c] = row.uses.reduce((n, u, i) => (i && u ? n ^ at[c + i] : n), row.bit);
  }
  return at;
}

export const CELLS = 12;
export const EARLIER: Row = { start: 2, uses: [1, 0, 1, 1, 0, 1, 0, 1], bit: 1 };
export const NEW: Row = { start: 2, uses: [1, 0, 1, 0, 1, 1, 0, 0], bit: 0 };
