// The two-layer GCN trained on Cora by
// content/ml/deep-learning/graph-neural-networks-experiments/gcn_cora.py, run
// in JavaScript on four small real subgraphs that script exported. Every number
// the figure shows comes from this forward pass, which a test checks against
// the logits NumPy computed on the whole graph.
//
//   Z = A_hat relu(A_hat X W0) W1,   A_hat = D~^-1/2 (A + I) D~^-1/2
//
// The export stores X W0 (one 16-vector per node) rather than the 1,433-word
// bag of words, the full-graph degree d~ of each node, and every Cora edge
// among the exported nodes. A target's subgraph holds all nodes within two
// hops of it, which is everything its output depends on.
//
// "Hops" is how many of the two layers multiply by A_hat; the others use the
// identity. hops = 2 is the trained model, hops = 0 is the same weights with
// the graph removed. Any node of a target's subgraph can also be taken out:
// its edges go, and the degrees of its neighbours drop by one, as if the
// paper had never been in Cora.

import exported from "../../../../../../content/ml/deep-learning/graph-neural-networks-experiments/gcn_cora_figure.json";

export interface GNode {
  id: number;
  label: number;
  split: string;
  /** Degree in the full Cora graph, plus one for the self-loop. */
  deg: number;
  /** X W0 for this node. */
  p: number[];
}

export interface Target {
  story: string;
  node: number;
  /** The logits NumPy computed on the full graph, by hop count. */
  logits: Record<string, number[]>;
}

export const nodes: GNode[] = exported.nodes;
export const edges: [number, number][] = exported.edges as [number, number][];
export const targets: Target[] = exported.targets;
export const W1: number[][] = exported.W1;
export const CLASSES: number = exported.classes;
export const HIDDEN: number = exported.hidden;
/** Test accuracy of the exported model on Cora's 1,000 test nodes, by hop count. */
export const testAccuracy: Record<string, number> = exported.test_accuracy;

export const neighbours: number[][] = nodes.map(() => []);
for (const [a, b] of edges) {
  neighbours[a].push(b);
  neighbours[b].push(a);
}

/** Nodes taken out of the graph, with every edge they had. */
export type Removed = ReadonlySet<number>;
const NONE: Removed = new Set<number>();

/**
 * d~ of node u once the removed nodes are gone: its full-graph degree plus the
 * self-loop, less one for each removed neighbour. Every Cora edge among the
 * exported nodes is exported, so the removed neighbours of u are all in its
 * list.
 */
export const degree = (u: number, removed: Removed = NONE): number => nodes[u].deg - neighbours[u].filter((w) => removed.has(w)).length;

/** The normalized adjacency entry A_hat[u][w] for an edge or a self-loop. */
export const weight = (u: number, w: number, removed: Removed = NONE): number => 1 / Math.sqrt(degree(u, removed) * degree(w, removed));

/** Neighbours of u that are still in the graph. */
const present = (u: number, removed: Removed) => neighbours[u].filter((w) => !removed.has(w));

/** Layer 1 at node u: relu(sum over w in N(u) and u of A_hat[u][w] p_w), or relu(p_u) without the graph. */
export function hidden(u: number, propagate: boolean, removed: Removed = NONE): number[] {
  const h = new Array<number>(HIDDEN).fill(0);
  const add = (w: number, c: number) => {
    const p = nodes[w].p;
    for (let k = 0; k < HIDDEN; k++) h[k] += c * p[k];
  };
  if (propagate) {
    add(u, weight(u, u, removed));
    for (const w of present(u, removed)) add(w, weight(u, w, removed));
  } else add(u, 1);
  return h.map((v) => (v > 0 ? v : 0));
}

const times = (h: number[]): number[] => {
  const z = new Array<number>(CLASSES).fill(0);
  for (let k = 0; k < HIDDEN; k++) for (let c = 0; c < CLASSES; c++) z[c] += h[k] * W1[k][c];
  return z;
};

/** The logits of node v with A_hat applied in the first `hops` layers, after taking out the removed nodes. */
export function logits(v: number, hops: number, removed: Removed = NONE): number[] {
  if (hops < 2) return times(hidden(v, hops === 1, removed));
  const z = new Array<number>(CLASSES).fill(0);
  for (const u of [v, ...present(v, removed)]) {
    const m = times(hidden(u, true, removed));
    const c = weight(v, u, removed);
    for (let k = 0; k < CLASSES; k++) z[k] += c * m[k];
  }
  return z;
}

export function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export const argmax = (a: number[]): number => a.reduce((best, v, i) => (v > a[best] ? i : best), 0);

/** Hop distance from v (0, 1 or 2) of every node within two hops. */
export function ego(v: number): Map<number, number> {
  const dist = new Map<number, number>([[v, 0]]);
  let frontier = [v];
  for (let h = 1; h <= 2; h++) {
    const next: number[] = [];
    for (const u of frontier) {
      for (const w of neighbours[u]) {
        if (!dist.has(w)) {
          dist.set(w, h);
          next.push(w);
        }
      }
    }
    frontier = next;
  }
  return dist;
}

export const VIEW = 340;
const C = VIEW / 2;
export const R1 = 70;
export const R2 = 140;
const MAX_FAN = (5 * Math.PI) / 6;

/**
 * A radial layout: the target in the centre, its neighbours on an inner ring,
 * and each two-hop node on the outer ring inside the sector of the first
 * neighbour that reaches it. Sectors are sized by the number of nodes they hold.
 * A node shared by two neighbours is drawn once, beside the first.
 */
export function layout(v: number): Map<number, [number, number]> {
  const dist = ego(v);
  const ring1 = [...neighbours[v]].sort((a, b) => a - b);
  const children = new Map<number, number[]>(ring1.map((u) => [u, []]));
  for (const [w, d] of [...dist].sort((a, b) => a[0] - b[0])) {
    if (d !== 2) continue;
    const parent = ring1.find((u) => neighbours[u].includes(w));
    if (parent !== undefined) children.get(parent)!.push(w);
  }
  const total = ring1.reduce((s, u) => s + Math.max(1, children.get(u)!.length), 0);
  const pos = new Map<number, [number, number]>([[v, [C, C]]]);
  const at = (r: number, a: number): [number, number] => [C + r * Math.cos(a), C + r * Math.sin(a)];
  let start = -Math.PI / 2 - (Math.PI * Math.max(1, children.get(ring1[0])?.length ?? 1)) / total;
  for (const u of ring1) {
    const kids = children.get(u)!;
    const span = (2 * Math.PI * Math.max(1, kids.length)) / total;
    const mid = start + span / 2;
    pos.set(u, at(R1, mid));
    // A neighbour of high degree would fan out over most of the circle and
    // its edges would cross the centre; keep its fan within MAX_FAN.
    const fan = Math.min(span, MAX_FAN);
    kids.forEach((w, i) => pos.set(w, at(R2, mid - fan / 2 + (fan * (i + 0.5)) / kids.length)));
    start += span;
  }
  return pos;
}

/** The figure's state: the target's probabilities at each hop count and its aggregation weights. */
export interface View {
  t: number;
  target: Target;
  removed: Removed;
  /** probs[h] and pred[h] for h = 0, 1, 2 layers that propagate. */
  probs: number[][];
  pred: number[];
  rows: { node: number; weight: number }[];
}

export function view(t: number, removed: Removed = NONE): View {
  const target = targets[t];
  const v = target.node;
  const probs = [0, 1, 2].map((h) => softmax(logits(v, h, removed)));
  const rows = [v, ...present(v, removed).sort((a, b) => weight(v, b, removed) - weight(v, a, removed) || nodes[a].id - nodes[b].id)].map((u) => ({
    node: u,
    weight: weight(v, u, removed),
  }));
  return { t, target, removed, probs, pred: probs.map(argmax), rows };
}
