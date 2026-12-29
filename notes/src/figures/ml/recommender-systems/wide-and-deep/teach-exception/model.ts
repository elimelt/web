// Embeddings asked to learn exceptions, solved exactly. The table of likes is
// 1.6 cos(angle between kind r and kind c), which two numbers per kind
// reproduce. An exception turns one entry round; the embeddings are then refitted
// to every pair that has been shown, by least squares with a very small L2 penalty.

export const KINDS = ["Games", "Video", "Music", "Books", "News", "Work", "Health", "Sport"];
export const N = KINDS.length;
/** Nobody with book apps has been shown a news app. */
export const UNSEEN: Cell = [3, 4];
export const START: Cell = [6, 2];
export const MOST = 4;
export const SIZES = [2, 3, 4, 5, 6];
/** A pair counts as wrong when its score is this far from the data. */
export const OFF = 0.1;
const L2 = 0.02;

export type Cell = [number, number];
export type Table = number[][];

export const same = (a: Cell, b: Cell): boolean => a[0] === b[0] && a[1] === b[1];

export const likes: Table = KINDS.map((_, r) => KINDS.map((_, c) => Math.round(1.6 * Math.cos(((r - c) * 2 * Math.PI) / N) * 1e12) / 1e12));

/** What the data say once the exceptions hold: a liked pair disliked, any other liked. */
export function data(exceptions: Cell[]): Table {
  return likes.map((row, r) => row.map((x, c) => (exceptions.some((e) => same(e, [r, c])) ? (x > 0 ? -1.6 : 1.6) : x)));
}

/** Singular values and vectors by one-sided Jacobi rotations. */
export function svd(a: Table): { s: number[]; us: Table; v: Table } {
  const n = a.length;
  const b = a.map((row) => [...row]); // columns turn into u times s
  const v = a.map((_, i) => a.map((_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 40; sweep++) {
    let turned = false;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        let pp = 0, qq = 0, pq = 0;
        for (const row of b) {
          pp += row[p] * row[p];
          qq += row[q] * row[q];
          pq += row[p] * row[q];
        }
        if (Math.abs(pq) <= 1e-13 * Math.sqrt(pp * qq) || Math.abs(pq) < 1e-24) continue;
        turned = true;
        const z = (qq - pp) / (2 * pq);
        const t = (z < 0 ? -1 : 1) / (Math.abs(z) + Math.hypot(1, z));
        const cos = 1 / Math.hypot(1, t);
        const sin = cos * t;
        for (const m of [b, v]) for (const row of m) [row[p], row[q]] = [cos * row[p] - sin * row[q], sin * row[p] + cos * row[q]];
      }
    }
    if (!turned) break;
  }
  const s = a.map((_, j) => Math.hypot(...b.map((row) => row[j])));
  const order = s.map((_, j) => j).sort((i, j) => s[j] - s[i]);
  const pick = (m: Table) => m.map((row) => order.map((j) => row[j]));
  return { s: order.map((j) => s[j]), us: pick(b), v: pick(v) };
}

/** The best embeddings of d numbers for a full table, and what they cost. */
function fitFull(table: Table, d: number): { fit: Table; cost: number } {
  const { s, us, v } = svd(table);
  const keep = s.map((x, k) => (k < d && x > L2 ? (x - L2) / x : 0));
  const cost = s.reduce((sum, x, k) => sum + (keep[k] ? L2 * x - (L2 * L2) / 2 : (x * x) / 2), 0);
  return { fit: us.map((u) => v.map((w) => u.reduce((sum, x, k) => sum + x * keep[k] * w[k], 0))), cost };
}

/** The best embeddings when the pair nobody was shown counts for nothing. */
export function embed(table: Table, d: number): Table {
  const [r, c] = UNSEEN;
  const at = (x: number) => fitFull(table.map((row, i) => row.map((y, j) => (i === r && j === c ? x : y))), d);
  // The free entry costs least where the fit agrees with it: search a grid, then close in.
  let mid = 0, least = Infinity;
  for (let x = -4; x <= 4; x += 0.1) {
    const { cost } = at(x);
    if (cost < least) [least, mid] = [cost, x];
  }
  let lo = mid - 0.1, hi = mid + 0.1;
  for (let i = 0; i < 40; i++) {
    const a = lo + (hi - lo) * 0.382, b = lo + (hi - lo) * 0.618;
    if (at(a).cost < at(b).cost) hi = b;
    else lo = a;
  }
  return at((lo + hi) / 2).fit;
}

/** Two numbers each, and one weight for every exception, trained together. */
export function withCrosses(exceptions: Cell[]): { scores: Table; weights: number[] } {
  // A cross takes its pair off the embeddings' hands, so they fit the other pairs, which they can.
  const want = data(exceptions);
  const scores = likes.map((row, r) => row.map((x, c) => (same([r, c], UNSEEN) ? x : want[r][c])));
  return { scores, weights: exceptions.map(([r, c]) => want[r][c] - likes[r][c]) };
}

export interface Side {
  scores: Table;
  /** How far each score is from the data; 0 where there are none. */
  off: Table;
  wrong: number;
  numbers: number;
}

export interface Outcome {
  data: Table;
  embeddings: Side;
  crosses: Side & { weights: number[] };
}

export function solve(exceptions: Cell[], d: number): Outcome {
  const want = data(exceptions);
  const side = (scores: Table, numbers: number): Side => {
    const off = scores.map((row, r) => row.map((x, c) => (same([r, c], UNSEEN) ? 0 : Math.abs(x - want[r][c]))));
    return { scores, off, wrong: off.flat().filter((x) => x > OFF).length, numbers };
  };
  const { scores, weights } = withCrosses(exceptions);
  return {
    data: want,
    embeddings: side(embed(want, d), 2 * N * d),
    crosses: { ...side(scores, 2 * N * 2 + exceptions.length), weights },
  };
}
