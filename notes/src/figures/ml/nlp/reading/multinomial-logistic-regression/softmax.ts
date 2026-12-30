// Multinomial logistic regression with three classes and three features (good
// words, bad words, and a 1 that every review has). No DOM: both figures and
// the tests use it.

export const CLASSES = ["positive", "negative", "neutral"] as const;
export type Table = number[][];

/** The note's nine numbers, one row for each class. */
export const NINE: Table = [
  [2, -1.5, 0],
  [-1.5, 2, 0],
  [0, 0, 1],
];

export const scores = (W: Table, x: number[]): number[] => W.map((w) => w.reduce((s, v, j) => s + v * x[j], 0));

export function softmax(s: number[]): number[] {
  const top = Math.max(...s);
  const e = s.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

/** Truth minus probability, times the feature: the loss's slope with its sign turned. */
export function corrections(W: Table, x: number[], truth: number): Table {
  const p = softmax(scores(W, x));
  return p.map((pk, k) => x.map((v) => ((k === truth ? 1 : 0) - pk) * v));
}

export const add = (W: Table, D: Table, times: number): Table => W.map((w, k) => w.map((v, j) => v + times * D[k][j]));

/** Cross-entropy of one review, from the scores, so a tiny probability doesn't become log 0. */
export function loss(W: Table, x: number[], truth: number): number {
  const s = scores(W, x);
  const top = Math.max(...s);
  return top - s[truth] + Math.log(s.reduce((a, v) => a + Math.exp(v - top), 0));
}
