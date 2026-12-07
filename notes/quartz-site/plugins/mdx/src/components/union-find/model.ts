// Union-find over an edge stream, free of the DOM. Each edge (u, v) is
// processed as ru = find(u), rv = find(v), and if ru != rv the two roots are
// linked. The linking rule (naive, by rank, by size) and the find rule (plain,
// full path compression, path halving) are the ones measured in
// content/algorithms/graphs/connected-components-experiments/uf.c, with the
// same tie-breaking: on equal rank or size, and always under naive linking,
// the root found from u goes under the root found from v (CLRS's LINK).

export type LinkRule = "naive" | "rank" | "size";
export type FindRule = "plain" | "compression" | "halving";
export const LINK_RULES: LinkRule[] = ["naive", "rank", "size"];
export const FIND_RULES: FindRule[] = ["plain", "compression", "halving"];

export interface Graph {
  names: string[];
  /** Vertex positions in the graph panel's viewBox. */
  xy: [number, number][];
  /** Edges in their natural order: the induced subgraph's pairs (u, v), u < v, sorted. */
  edges: [number, number][];
}

export interface Step {
  /** Index of the edge in graph.edges. */
  e: number;
  u: number;
  v: number;
  /** The vertices find walked, from the argument to its root, before any pointer changed. */
  pathU: number[];
  pathV: number[];
  /** [child root, new parent root] when the edge joined two trees, otherwise null. */
  linked: [number, number] | null;
  /** The pointers changed by compression or halving during the two finds, as [vertex, old parent, new parent]. */
  moved: [number, number, number][];
  /** State after the step. */
  parent: number[];
  rank: number[];
  hops: number;
  total: number;
  components: number;
  height: number;
}

export interface Run {
  graph: Graph;
  order: number[];
  link: LinkRule;
  find: FindRule;
  steps: Step[];
}

export function depthOf(parent: number[], x: number): number {
  let d = 0;
  while (parent[x] !== x) {
    x = parent[x];
    d++;
  }
  return d;
}

export function heightOf(parent: number[]): number {
  let h = 0;
  for (let v = 0; v < parent.length; v++) h = Math.max(h, depthOf(parent, v));
  return h;
}

/** find(x) under a rule: returns the walked path (argument to root) and applies the rule's pointer changes. */
export function find(parent: number[], x: number, rule: FindRule, moved: [number, number, number][] = []): number[] {
  const path = [x];
  while (parent[path[path.length - 1]] !== path[path.length - 1]) path.push(parent[path[path.length - 1]]);
  const root = path[path.length - 1];
  if (rule === "compression") {
    for (const y of path) {
      if (parent[y] !== root) {
        moved.push([y, parent[y], root]);
        parent[y] = root;
      }
    }
  } else if (rule === "halving") {
    let y = x;
    while (parent[y] !== y) {
      const p = parent[y];
      const g = parent[p];
      if (g !== p) moved.push([y, p, g]);
      parent[y] = g;
      y = g;
    }
  }
  return path;
}

export function run(graph: Graph, order: number[], link: LinkRule, findRule: FindRule): Run {
  const n = graph.names.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const rank = Array.from({ length: n }, () => (link === "size" ? 1 : 0));
  let total = 0;
  let components = n;
  const steps: Step[] = [];
  for (const e of order) {
    const [u, v] = graph.edges[e];
    const moved: [number, number, number][] = [];
    const pathU = find(parent, u, findRule, moved);
    const pathV = find(parent, v, findRule, moved);
    let a = pathU[pathU.length - 1];
    let b = pathV[pathV.length - 1];
    let linked: [number, number] | null = null;
    if (a !== b) {
      if (link !== "naive" && rank[a] > rank[b]) [a, b] = [b, a];
      parent[a] = b;
      if (link === "rank" && rank[a] === rank[b]) rank[b]++;
      if (link === "size") rank[b] += rank[a];
      linked = [a, b];
      components--;
    }
    const hops = pathU.length - 1 + pathV.length - 1;
    total += hops;
    steps.push({ e, u, v, pathU, pathV, linked, moved, parent: parent.slice(), rank: rank.slice(), hops, total, components, height: heightOf(parent) });
  }
  return { graph, order, link, find: findRule, steps };
}

/** The forest before step i (i = 0 is n singletons) or after step i - 1. */
export function stateAt(r: Run, i: number): { parent: number[]; rank: number[]; total: number; components: number; height: number } {
  const n = r.graph.names.length;
  if (i === 0) {
    return { parent: Array.from({ length: n }, (_, k) => k), rank: Array.from({ length: n }, () => (r.link === "size" ? 1 : 0)), total: 0, components: n, height: 0 };
  }
  const s = r.steps[i - 1];
  return { parent: s.parent, rank: s.rank, total: s.total, components: s.components, height: s.height };
}

/** A seeded Fisher-Yates shuffle of 0 .. m-1. */
export function shuffled(m: number, rand: () => number): number[] {
  const a = Array.from({ length: m }, (_, i) => i);
  for (let i = m - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Edges between words that differ in exactly one position, as sorted pairs of indices. */
export function ladderEdges(names: string[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i];
      const b = names[j];
      if (a.length !== b.length) continue;
      let diff = 0;
      for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) diff++;
      if (diff === 1) out.push([i, j]);
    }
  }
  return out;
}

export const VIEW_W = 560;
export const GRAPH_H = 200;

// Three-letter words from the dwyl/english-words list, in alphabetical order.
// Their word-ladder graph (one letter changed per edge) has three components.
const WORDS: [string, number, number][] = [
  ["ape", 390, 40],
  ["apt", 455, 40],
  ["cat", 40, 40],
  ["cog", 255, 40],
  ["cot", 140, 40],
  ["dog", 320, 110],
  ["dot", 220, 110],
  ["hat", 40, 160],
  ["hot", 140, 160],
  ["ink", 390, 160],
  ["inn", 455, 160],
  ["ion", 520, 160],
  ["opt", 520, 40],
];

export function wordsGraph(): Graph {
  const names = WORDS.map((w) => w[0]);
  return { names, xy: WORDS.map((w) => [w[1], w[2]]), edges: ladderEdges(names) };
}

export function natural(g: Graph): number[] {
  return g.edges.map((_, i) => i);
}

export function linkKey(x: unknown): LinkRule {
  return LINK_RULES.includes(x as LinkRule) ? (x as LinkRule) : "rank";
}

export function findKey(x: unknown): FindRule {
  return FIND_RULES.includes(x as FindRule) ? (x as FindRule) : "compression";
}
