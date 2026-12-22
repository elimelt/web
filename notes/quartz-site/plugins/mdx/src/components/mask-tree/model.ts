// Exact and masked distributions over a constrained decoding tree, computed
// from the next-token probabilities that distortion.py recorded from T5.
//
// A node is a token path whose text is a prefix of an allowed word. At each
// node the recording keeps the probability of every allowed continuation
// token (cont: [child, p]) and the total probability of the tokens that end
// each word (term: word index -> p). Everything else is what the mask removes.

export type Row = { cont: [number, number][]; term: Record<string, number>; canon?: Record<string, number> };
export type Prompt = { word: string; ctx: string; post: string; rows: Row[]; exact: number[]; masked: number[] };
export type Tree = { words: string[]; text: string[]; pieces: string[]; parent: number[]; prompts: Prompt[] };

/** Allowed mass at a node: the softmax normalizer that masking divides by. */
export function allowed(r: Row): number {
  let z = 0;
  for (const [, p] of r.cont) z += p;
  for (const k in r.term) z += r.term[k];
  return z;
}

/** Expected future grammaticality: probability, under the unconstrained
 * model, that sampling from this node ends in an allowed word. */
export function future(rows: Row[]): number[] {
  const c = new Array<number>(rows.length).fill(0);
  for (let i = rows.length - 1; i >= 0; i--) {
    let s = 0;
    for (const k in rows[i].term) s += rows[i].term[k];
    for (const [child, p] of rows[i].cont) s += p * c[child];
    c[i] = s;
  }
  return c;
}

export type Solved = { exact: number[]; masked: number[]; pl: number; c: number[]; reachExact: number[]; reachMasked: number[] };

export function solve(rows: Row[], K: number): Solved {
  const n = rows.length;
  const c = future(rows);
  const reach = new Array<number>(n).fill(0);
  const mreach = new Array<number>(n).fill(0);
  reach[0] = 1;
  mreach[0] = 1;
  const exact = new Array<number>(K).fill(0);
  const masked = new Array<number>(K).fill(0);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const z = allowed(r);
    for (const [child, p] of r.cont) {
      reach[child] += reach[i] * p;
      if (z > 0) mreach[child] += (mreach[i] * p) / z;
    }
    for (const k in r.term) {
      exact[Number(k)] += reach[i] * r.term[k];
      if (z > 0) masked[Number(k)] += (mreach[i] * r.term[k]) / z;
    }
  }
  const pl = c[0];
  const ms = masked.reduce((a, b) => a + b, 0);
  // reachExact: probability of passing through the node when sampling from Q
  const reachExact = reach.map((x, i) => (pl > 0 ? (x * c[i]) / pl : 0));
  return { exact: exact.map((x) => x / pl), masked: masked.map((x) => x / ms), pl, c, reachExact, reachMasked: mreach };
}

export type Choice = {
  kind: "cont" | "term";
  target: number; // child node, or word index
  p: number; // the model's probability of this choice
  masked: number; // what per-step masking samples it with
  exact: number; // what sampling from Q samples it with
};

/** The choices at one node, ordered by the larger of the two sampling probabilities. */
export function choices(rows: Row[], c: number[], i: number): { list: Choice[]; z: number } {
  const r = rows[i];
  const z = allowed(r);
  const list: Choice[] = [];
  for (const [child, p] of r.cont)
    list.push({ kind: "cont", target: child, p, masked: z > 0 ? p / z : 0, exact: c[i] > 0 ? (p * c[child]) / c[i] : 0 });
  for (const k in r.term)
    list.push({ kind: "term", target: Number(k), p: r.term[k], masked: z > 0 ? r.term[k] / z : 0, exact: c[i] > 0 ? r.term[k] / c[i] : 0 });
  list.sort((a, b) => Math.max(b.masked, b.exact) - Math.max(a.masked, a.exact));
  return { list, z };
}

export function pathTo(parent: number[], i: number): number[] {
  const out: number[] = [];
  for (let j = i; j >= 0; j = parent[j]) out.unshift(j);
  return out;
}

export const tv = (a: number[], b: number[]): number => 0.5 * a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0);
