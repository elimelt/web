// One list of graded documents and what three losses make of its scores.
// No DOM here: the markup, the page and the tests all call this file.
//
// squared: sum of (score - grade)^2
// pairs:   sum of log(1 + e^-(s_i - s_j)) over pairs with grade i > grade j
// ndcg:    1 - NDCG of the whole list, gain 2^grade - 1, discount 1/log2(place + 1)

export type Loss = "squared" | "pairs" | "ndcg";
export type Show = "bills" | "pushes";
export const LOSSES: Loss[] = ["squared", "pairs", "ndcg"];

export const LETTERS = "ABCDEFGH";
/** Read backwards and counted from the other end the grades are the same list, so mirrored swaps cost pairs exactly the same. */
export const GRADES = [3, 2, 2, 2, 1, 1, 1, 0];
export const LOW = -1;
export const HIGH = 5;

const EVEN = [3.25, 2.75, 2.25, 1.75, 1.25, 0.75, 0.25, -0.25];
const swap = (xs: number[], i: number, j: number): number[] => xs.map((x, k) => (k === i ? xs[j] : k === j ? xs[i] : x));
const OPEN = [2.3, 2.5, 2, 1.8, 1.1, 0.9, 1, 0.2];

export const STATES: Record<string, number[]> = {
  open: OPEN,
  far: [4, ...OPEN.slice(1)],
  lift: OPEN.map((s) => s + 2),
  even: EVEN,
  spread: EVEN.map((s) => 1.5 + 1.4 * (s - 1.5)),
  top: swap(EVEN, 0, 1),
  bottom: swap(EVEN, 6, 7),
  // B, A, C, E, F, G, H, D: the first two swapped, and D dropped to the end.
  two: [2.75, 3.25, 2.25, -0.25, 1.75, 1.25, 0.75, 0.25],
};

export const gain = (grade: number): number => 2 ** grade - 1;
export const discount = (place: number): number => 1 / Math.log2(place + 1);

/** Place of each document, 1 first. A tie counts against the list: the lower grade goes first. */
export function places(scores: number[], grades: number[]): number[] {
  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || grades[a] - grades[b] || a - b);
  const out = new Array<number>(scores.length);
  order.forEach((doc, k) => (out[doc] = k + 1));
  return out;
}

export interface Pair {
  /** the document with the higher grade, and the one with the lower */
  i: number;
  j: number;
  wrong: boolean;
  /** what the pairwise loss charges */
  cost: number;
  /** size of the pairwise loss's slope: RankNet's push */
  push: number;
  /** what swapping the two would change NDCG by */
  swap: number;
}

export interface Bill {
  places: number[];
  pairs: Pair[];
  wrong: number;
  total: Record<Loss, number>;
  /** upward push on each score: minus the slope, and LambdaRank's under "ndcg" */
  push: Record<Loss, number[]>;
}

export function bill(scores: number[], grades: number[] = GRADES): Bill {
  const place = places(scores, grades);
  const ideal = [...grades].sort((a, b) => b - a).reduce((sum, g, k) => sum + gain(g) * discount(k + 1), 0);
  const pairs: Pair[] = [];
  const push = { squared: scores.map((s, k) => 2 * (grades[k] - s)), pairs: scores.map(() => 0), ndcg: scores.map(() => 0) };
  scores.forEach((si, i) =>
    scores.forEach((sj, j) => {
      if (grades[i] <= grades[j]) return;
      const p = {
        i,
        j,
        wrong: place[i] > place[j],
        cost: Math.log1p(Math.exp(sj - si)),
        push: 1 / (1 + Math.exp(si - sj)),
        swap: ideal ? Math.abs((gain(grades[i]) - gain(grades[j])) * (discount(place[i]) - discount(place[j]))) / ideal : 0,
      };
      pairs.push(p);
      push.pairs[i] += p.push;
      push.pairs[j] -= p.push;
      push.ndcg[i] += p.push * p.swap;
      push.ndcg[j] -= p.push * p.swap;
    }),
  );
  return {
    places: place,
    pairs,
    wrong: pairs.filter((p) => p.wrong).length,
    total: {
      squared: scores.reduce((sum, s, k) => sum + (s - grades[k]) ** 2, 0),
      pairs: pairs.reduce((sum, p) => sum + p.cost, 0),
      ndcg: ideal ? 1 - grades.reduce((sum, g, k) => sum + gain(g) * discount(place[k]), 0) / ideal : 0,
    },
    push,
  };
}
