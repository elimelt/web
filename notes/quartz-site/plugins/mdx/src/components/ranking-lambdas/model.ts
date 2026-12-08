// Ranking metrics and RankNet / LambdaRank gradients for one ranked list.
// No DOM: render.ts, client.ts and the tests all call these functions.
//
// Conventions (those of Burges 2010 and LightGBM's lambdarank objective):
// gain 2^grade - 1, discount 1 / log2(rank + 1), sigma = 1. The list is given
// in rank order; the model score of the document at rank r is (n - r) * SPACING,
// so the gradients are those of a model whose scores reproduce that order.

export const SPACING = 1;
/** A document counts as relevant for P@k and MRR when its grade is at least this. */
export const REL_MIN = 2;

export const gain = (grade: number): number => 2 ** grade - 1;
export const discount = (rank: number): number => 1 / Math.log2(rank + 1);

/** DCG of the first k entries of grades (rank order). */
export function dcg(grades: number[], k: number): number {
  let s = 0;
  for (let r = 0; r < Math.min(k, grades.length); r++) s += gain(grades[r]) * discount(r + 1);
  return s;
}

export function idealDcg(grades: number[], k: number): number {
  return dcg([...grades].sort((a, b) => b - a), k);
}

export interface Metrics {
  dcg: number;
  idcg: number;
  /** null when the list has no positive grade (IDCG = 0) */
  ndcg: number | null;
  precision: number;
  /** reciprocal rank of the first document with grade >= REL_MIN; 0 if none */
  rr: number;
  /** fraction of pairs with different grades that are ordered correctly (per-list AUC) */
  pairAccuracy: number | null;
}

export function metrics(grades: number[], k: number): Metrics {
  const d = dcg(grades, k);
  const id = idealDcg(grades, k);
  const top = grades.slice(0, k);
  const first = grades.findIndex((g) => g >= REL_MIN);
  let right = 0;
  let total = 0;
  for (let a = 0; a < grades.length; a++) {
    for (let b = a + 1; b < grades.length; b++) {
      if (grades[a] === grades[b]) continue;
      total += 1;
      if (grades[a] > grades[b]) right += 1;
    }
  }
  return {
    dcg: d,
    idcg: id,
    ndcg: id > 0 ? d / id : null,
    precision: top.filter((g) => g >= REL_MIN).length / Math.min(k, grades.length),
    rr: first < 0 ? 0 : 1 / (first + 1),
    pairAccuracy: total ? right / total : null,
  };
}

export interface Pair {
  /** rank (1-based) of the more relevant document */
  hi: number;
  /** rank (1-based) of the less relevant document */
  lo: number;
  /** sigma(-(s_hi - s_lo)): RankNet's gradient magnitude for the pair */
  ranknet: number;
  /** |delta NDCG| from swapping the two documents (whole list) */
  deltaNdcg: number;
  /** LambdaRank's magnitude: ranknet * deltaNdcg */
  lambda: number;
}

export interface Gradients {
  pairs: Pair[];
  /** push on each rank's score, -dC/ds (positive raises the score) */
  ranknet: number[];
  lambdarank: number[];
}

export const scoreAt = (rank: number, n: number): number => (n - rank) * SPACING;

/** RankNet and LambdaRank gradients for every pair with different grades. */
export function gradients(grades: number[]): Gradients {
  const n = grades.length;
  const idcg = idealDcg(grades, n);
  const ranknet = new Array<number>(n).fill(0);
  const lambdarank = new Array<number>(n).fill(0);
  const pairs: Pair[] = [];
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      if (grades[a] <= grades[b]) continue;
      const diff = scoreAt(a + 1, n) - scoreAt(b + 1, n);
      const rn = 1 / (1 + Math.exp(diff));
      const dn = idcg > 0 ? Math.abs((gain(grades[a]) - gain(grades[b])) * (discount(a + 1) - discount(b + 1))) / idcg : 0;
      pairs.push({ hi: a + 1, lo: b + 1, ranknet: rn, deltaNdcg: dn, lambda: rn * dn });
      ranknet[a] += rn;
      ranknet[b] -= rn;
      lambdarank[a] += rn * dn;
      lambdarank[b] -= rn * dn;
    }
  }
  return { pairs, ranknet, lambdarank };
}

/** Share of each method's total pair weight that falls on pairs ranked entirely below k. */
export function shareBelow(pairs: Pair[], k: number): { ranknet: number; lambdarank: number; pairs: number } {
  let rn = 0;
  let rnBelow = 0;
  let lr = 0;
  let lrBelow = 0;
  let count = 0;
  for (const p of pairs) {
    const below = p.hi > k && p.lo > k;
    rn += p.ranknet;
    lr += p.lambda;
    if (below) {
      rnBelow += p.ranknet;
      lrBelow += p.lambda;
      count += 1;
    }
  }
  return { ranknet: rn ? rnBelow / rn : 0, lambdarank: lr ? lrBelow / lr : 0, pairs: count };
}

// ---------------------------------------------------------------- list state

export interface Doc {
  id: string;
  grade: number;
}

export const DOCS: Doc[] = [
  { id: "A", grade: 3 },
  { id: "B", grade: 2 },
  { id: "C", grade: 2 },
  { id: "D", grade: 1 },
  { id: "E", grade: 1 },
  { id: "F", grade: 0 },
  { id: "G", grade: 0 },
  { id: "H", grade: 0 },
];

export const PRESETS: Record<string, { label: string; order: string }> = {
  mixed: { label: "Mixed", order: "DFAGBHEC" },
  ideal: { label: "Ideal", order: "ABCDEFGH" },
  buried: { label: "Best last", order: "BCDEFGHA" },
  reversed: { label: "Reversed", order: "HGFEDCBA" },
};

export const K_OPTIONS = [3, 5, 8];

export function orderFromString(order: string): Doc[] {
  const byId = new Map(DOCS.map((d) => [d.id, d]));
  const out = [...order].map((c) => byId.get(c));
  if (out.length !== DOCS.length || out.some((d) => !d) || new Set(order).size !== DOCS.length) {
    throw new Error(`RankingLambdas: bad order ${order}`);
  }
  return out as Doc[];
}

/** Moves the document at index i by delta (-1 up, +1 down); returns a new order. */
export function move(order: Doc[], i: number, delta: number): Doc[] {
  const j = i + delta;
  if (j < 0 || j >= order.length) return order;
  const next = order.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
