// The flame graph's data and arithmetic, free of the DOM. The profiles are real
// py-spy recordings (content/.../profiling-tracing-flame-graphs-experiments/
// profiles.json): Python-Markdown rendering this site's Markdown corpus, five
// independent runs at each of 10, 100 and 1000 Hz. The file stores one call-tree
// trie shared by every profile, so a node id names the same call path in every
// run, and each profile lists how many samples ended at each node.

import data from "../../../../../../content/systems/performance/profiling-tracing-flame-graphs-experiments/profiles.json";

export interface Data {
  frames: [string, string][];
  nodes: [number, number][];
  profiles: Record<string, number[][]>;
}

export const DATA = data as unknown as Data;
export const RATES = ["10", "100", "1000"] as const;
export type Rate = (typeof RATES)[number];
export const RUNS = 5;

export interface Tree {
  /** frame index per node (-1 for the root) */
  frame: Int32Array;
  parent: Int32Array;
  depth: Int32Array;
  /** children of each node, sorted by frame name as flamegraph.pl sorts stacks */
  children: number[][];
}

export function buildTree(d: Data = DATA): Tree {
  const n = d.nodes.length;
  const frame = new Int32Array(n);
  const parent = new Int32Array(n);
  const depth = new Int32Array(n);
  const children: number[][] = Array.from({ length: n }, () => []);
  d.nodes.forEach(([p, f], i) => {
    frame[i] = f;
    parent[i] = p;
    if (p >= 0) {
      if (p >= i) throw new Error("a parent must precede its children");
      depth[i] = depth[p] + 1;
      children[p].push(i);
    }
  });
  const key = (i: number) => d.frames[frame[i]][0] + "\u0000" + d.frames[frame[i]][1];
  for (const c of children) c.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return { frame, parent, depth, children };
}

export interface Profile {
  rate: Rate;
  run: number;
  /** samples whose stack ends at the node (self) */
  self: Float64Array;
  /** samples whose stack passes through the node (inclusive) */
  total: Float64Array;
  samples: number;
}

export function profile(tree: Tree, rate: Rate, run: number, d: Data = DATA): Profile {
  const n = tree.frame.length;
  const self = new Float64Array(n);
  const flat = d.profiles[rate][run];
  for (let i = 0; i < flat.length; i += 2) self[flat[i]] += flat[i + 1];
  const total = Float64Array.from(self);
  for (let i = n - 1; i > 0; i--) total[tree.parent[i]] += total[i];
  return { rate, run, self, total, samples: total[0] };
}

export interface Box {
  node: number;
  /** row counted from the root of the drawn window */
  row: number;
  /** horizontal extent as fractions of the figure width */
  x0: number;
  x1: number;
  /** an ancestor of the zoomed frame, drawn full width */
  ancestor: boolean;
}

/**
 * Lays out the flame graph zoomed to `zoom`: the zoomed node and its ancestors
 * span the full width, descendants are scaled to the zoomed node's samples, and
 * siblings sit left to right in name order. Boxes narrower than `minFrac` of
 * the width, and rows at or beyond `maxRows`, are left out (with their subtrees).
 */
export function layout(tree: Tree, p: Profile, zoom = 0, minFrac = 0.001, maxRows = Infinity): Box[] {
  const boxes: Box[] = [];
  const chain: number[] = [];
  for (let a = zoom; a > 0; a = tree.parent[a]) chain.push(a);
  chain.reverse();
  const base = 1; // the trie root (node 0) is not a frame and is not drawn
  for (const a of chain.slice(0, -1)) {
    const row = tree.depth[a] - base;
    if (row < maxRows) boxes.push({ node: a, row, x0: 0, x1: 1, ancestor: true });
  }
  const scale = p.total[zoom];
  if (scale <= 0) return boxes;
  const walk = (node: number, x0: number) => {
    const w = p.total[node] / scale;
    const row = tree.depth[node] - base;
    if (w < minFrac || row >= maxRows) return;
    if (node !== 0) boxes.push({ node, row, x0, x1: x0 + w, ancestor: false });
    let x = x0;
    for (const c of tree.children[node]) {
      if (p.total[c] > 0) {
        walk(c, x);
        x += p.total[c] / scale;
      }
    }
  };
  walk(zoom, 0);
  return boxes;
}

/** Fraction of samples under `root` whose stacks reach beyond `rows` rows (row index >= rows). */
export function deeperShare(tree: Tree, p: Profile, root: number, rows: number): number {
  let sum = 0;
  const visit = (node: number) => {
    if (node > 0 && tree.depth[node] - 1 >= rows) {
      sum += p.total[node];
      return;
    }
    for (const c of tree.children[node]) if (p.total[c] > 0) visit(c);
  };
  visit(root);
  return p.samples > 0 ? sum / p.samples : 0;
}

/** Number of rows the layout needs. */
export const rowsOf = (boxes: Box[]): number => boxes.reduce((m, b) => Math.max(m, b.row + 1), 0);

/** Does a frame's name contain the query (case-insensitive)? */
export function matcher(d: Data, query: string): (frame: number) => boolean {
  const q = query.trim().toLowerCase();
  if (!q) return () => false;
  const hit = d.frames.map(([name]) => name.toLowerCase().includes(q));
  return (f) => f >= 0 && hit[f];
}

/**
 * Fraction of samples whose stack contains at least one matching frame. A
 * sample is counted once even when several frames on its stack match (as the
 * search in flamegraph.pl reports it): only matching nodes with no matching
 * ancestor contribute their inclusive count.
 */
export function searchShare(tree: Tree, p: Profile, match: (frame: number) => boolean): number {
  if (p.samples === 0) return 0;
  let sum = 0;
  const visit = (node: number) => {
    if (match(tree.frame[node])) {
      sum += p.total[node];
      return;
    }
    for (const c of tree.children[node]) if (p.total[c] > 0) visit(c);
  };
  visit(0);
  return sum / p.samples;
}

/** Inclusive and self share of one call path in one profile. */
export function share(p: Profile, node: number): { inclusive: number; self: number } {
  return { inclusive: p.total[node] / p.samples, self: p.self[node] / p.samples };
}

/** Standard error of a sampled proportion: sqrt(p(1 - p) / n). */
export const standardError = (prop: number, n: number): number => (n > 0 ? Math.sqrt((prop * (1 - prop)) / n) : 0);

/** The same call path's inclusive share in every run at one rate. */
export function acrossRuns(tree: Tree, rate: Rate, node: number, d: Data = DATA): number[] {
  return Array.from({ length: RUNS }, (_, run) => {
    const p = profile(tree, rate, run, d);
    return p.total[node] / p.samples;
  });
}

/** A warm hue per frame name, as flamegraph.pl colours frames; the hue carries no meaning. */
export function hue(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1000;
}
