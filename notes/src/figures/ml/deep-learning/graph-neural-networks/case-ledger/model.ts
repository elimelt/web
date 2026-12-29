// The two-layer GCN that graph-neural-networks-experiments/edges.py trained
// on Cora, run on the real surroundings of two of its test papers:
//
//   Z = A' relu(A' X W0) W1,   A'[i][j] = 1 / sqrt(d_i d_j)
//
// d counts a paper's links and one more for itself. The export holds X W0 (16
// numbers a paper), the degrees in the whole collection, and every link among
// the exported papers, which is all that the two papers' scores depend on.
// A paper can be taken out: its links go, and each neighbour's d drops by one.

import data from "../../../../../../content/ml/deep-learning/graph-neural-networks-experiments/results_edges_ledger.json" with { type: "json" };

export interface Paper {
  id: number;
  label: number;
  split: string;
  /** Links in the whole of Cora, plus one. */
  deg: number;
  p: number[];
}

export const papers: Paper[] = data.nodes;
export const W1: number[][] = data.W1;
/** What NumPy computed for these papers on the whole collection. */
export const recorded = data.targets as { node: number; logits: Record<string, number[]> }[];
/** Planetoid's numbers, named by matching all 2,708 papers with the LINQS release (edges.py topics). */
export const TOPICS = ["Theory", "Reinforcement learning", "Genetic algorithms", "Neural networks", "Probabilistic methods", "Case-based reasoning", "Rule learning"];

export const links: number[][] = papers.map(() => []);
for (const [a, b] of data.edges) {
  links[a].push(b);
  links[b].push(a);
}
export const indexOf = (id: number): number => papers.findIndex((p) => p.id === id);

export type Out = ReadonlySet<number>;
const NONE: Out = new Set();

export const degree = (i: number, out: Out = NONE): number => papers[i].deg - links[i].filter((j) => out.has(j)).length;
export const weight = (i: number, j: number, out: Out = NONE): number => 1 / Math.sqrt(degree(i, out) * degree(j, out));
const around = (i: number, out: Out): number[] => [i, ...links[i].filter((j) => !out.has(j))];

/** The first layer at paper i: 16 numbers, summed over i and its neighbours, negatives set to zero. */
function mixed(i: number, out: Out): number[] {
  const near = around(i, out);
  return papers[i].p.map((_, k) => Math.max(0, near.reduce((s, j) => s + weight(i, j, out) * papers[j].p[k], 0)));
}
const score = (h: number[]): number[] => TOPICS.map((_, c) => h.reduce((s, x, k) => s + x * W1[k][c], 0));

/** The scores the same weights give a paper with every link cut. */
export const alone = (i: number): number[] => score(papers[i].p.map((x) => Math.max(0, x)));

export interface Row {
  paper: number;
  weight: number;
  /** weight times the paper's seven scores after the first layer. */
  adds: number[];
}
export interface Ledger {
  rows: Row[];
  sum: number[];
  answer: number;
  share: number;
}

export const argmax = (z: number[]): number => z.indexOf(Math.max(...z));
export const softmax = (z: number[]): number[] => {
  const e = z.map((x) => Math.exp(x - Math.max(...z)));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
};

/** The second layer at paper i, one row for each paper it sums over. */
export function ledger(i: number, out: Out = NONE): Ledger {
  const rows = around(i, out).map((j) => {
    const w = weight(i, j, out);
    return { paper: j, weight: w, adds: score(mixed(j, out)).map((s) => w * s) };
  });
  const sum = TOPICS.map((_, c) => rows.reduce((s, r) => s + r.adds[c], 0));
  const answer = argmax(sum);
  return { rows, sum, answer, share: softmax(sum)[answer] };
}
