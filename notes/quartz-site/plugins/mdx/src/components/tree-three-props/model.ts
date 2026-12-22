// The two-out-of-three figure's model: a graph on six vertices, chosen edge by
// edge, and the three properties of the tree note (connected, acyclic, exactly
// n - 1 edges), with the evidence for each failure: the components when the
// graph is disconnected and one cycle when it is not acyclic. Everything is a
// pure function of an edge bitmask, so the build, the browser and the tests
// compute the same answers.

export const N = 6;
export const NAMES = "abcdef";

/** The 15 vertex pairs, in a fixed order; bit k of a mask is EDGES[k]. */
export const EDGES: [number, number][] = [];
for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) EDGES.push([i, j]);
export const ALL = (1 << EDGES.length) - 1;

export const edgeIndex = (u: number, v: number): number => {
  const [i, j] = u < v ? [u, v] : [v, u];
  return EDGES.findIndex(([a, b]) => a === i && b === j);
};

/** The tree drawn in the note's Edge Count section: a-b, a-c, b-d, b-e, c-f. */
export const EXAMPLE = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 5],
].reduce((mask, [u, v]) => mask | (1 << edgeIndex(u, v)), 0);

export interface Analysis {
  m: number;
  degree: number[];
  /** comp[v] is the index of v's component, numbered in order of the smallest vertex. */
  comp: number[];
  components: number;
  connected: boolean;
  acyclic: boolean;
  edgeCount: boolean;
  /** Vertices of one cycle in order, or [] when the graph is acyclic. */
  cycle: number[];
  tree: boolean;
  leaves: number[];
}

export const has = (mask: number, k: number): boolean => ((mask >> k) & 1) === 1;

function adjacency(mask: number): number[][] {
  const adj: number[][] = Array.from({ length: N }, () => []);
  EDGES.forEach(([u, v], k) => {
    if (has(mask, k)) {
      adj[u].push(v);
      adj[v].push(u);
    }
  });
  return adj;
}

/** One cycle, by depth-first search: the first non-tree edge closes it. */
function findCycle(adj: number[][]): number[] {
  const parent = new Array(N).fill(-2);
  for (let root = 0; root < N; root++) {
    if (parent[root] !== -2) continue;
    parent[root] = -1;
    const stack: [number, number][] = [[root, 0]];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [u, i] = top;
      if (i >= adj[u].length) {
        stack.pop();
        continue;
      }
      top[1] += 1;
      const w = adj[u][i];
      if (w === parent[u]) continue;
      if (parent[w] === -2) {
        parent[w] = u;
        stack.push([w, 0]);
      } else if (stack.some(([x]) => x === w)) {
        // w is an ancestor of u on the stack: the path w ... u plus the edge u-w.
        const path: number[] = [];
        for (let x = u; x !== w; x = parent[x]) path.push(x);
        path.push(w);
        return path.reverse();
      }
    }
  }
  return [];
}

export function analyze(mask: number): Analysis {
  const adj = adjacency(mask);
  const degree = adj.map((a) => a.length);
  const m = degree.reduce((s, d) => s + d, 0) / 2;
  const comp = new Array(N).fill(-1);
  let components = 0;
  for (let v = 0; v < N; v++) {
    if (comp[v] >= 0) continue;
    const stack = [v];
    comp[v] = components;
    while (stack.length) {
      const u = stack.pop()!;
      for (const w of adj[u]) if (comp[w] < 0) {
        comp[w] = components;
        stack.push(w);
      }
    }
    components += 1;
  }
  const cycle = findCycle(adj);
  const connected = components === 1;
  const acyclic = cycle.length === 0;
  const edgeCount = m === N - 1;
  const tree = connected && acyclic;
  const leaves = degree.map((d, v) => (d === 1 ? v : -1)).filter((v) => v >= 0);
  return { m, degree, comp, components, connected, acyclic, edgeCount, cycle, tree, leaves };
}

/** A lamp pattern as three bits: connected, acyclic, n - 1 edges. */
export const pattern = (a: Analysis): number => (a.connected ? 4 : 0) | (a.acyclic ? 2 : 0) | (a.edgeCount ? 1 : 0);

/** How many of the 2^15 graphs on the six labelled vertices show each pattern. */
export function patternTotals(): number[] {
  const totals = new Array(8).fill(0);
  for (let mask = 0; mask <= ALL; mask++) totals[pattern(analyze(mask))] += 1;
  return totals;
}

/** The terms of L = 2 + sum over deg >= 3 of (deg - 2), for a tree. */
export function leafFormula(a: Analysis): { terms: number[]; value: number } {
  const terms = a.degree.filter((d) => d >= 3).map((d) => d - 2);
  return { terms, value: 2 + terms.reduce((s, t) => s + t, 0) };
}
