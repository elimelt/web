// The SCC flip figure's model: Tarjan's algorithm for strongly connected
// components on a small directed graph, the condensation DAG with one node
// per component, and a layering of that DAG by longest path. Pure functions,
// so the build, the browser and the tests compute the same components.

export interface Graph {
  names: string[];
  xy: [number, number][];
  edges: [number, number][];
}

export interface Sccs {
  /** comp[v] = index of v's component; components are numbered in the order Tarjan finishes them. */
  comp: number[];
  /** Members of each component, sorted by vertex index. */
  members: number[][];
}

/** Tarjan (1972), iterative so it needs no recursion: one DFS with low-links. */
export function tarjan(n: number, edges: [number, number][]): Sccs {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) adj[u].push(v);
  const index = new Array(n).fill(-1);
  const low = new Array(n).fill(0);
  const onStack = new Array(n).fill(false);
  const stack: number[] = [];
  const comp = new Array(n).fill(-1);
  const members: number[][] = [];
  let counter = 0;
  for (let root = 0; root < n; root++) {
    if (index[root] >= 0) continue;
    const frames: { v: number; i: number }[] = [{ v: root, i: 0 }];
    index[root] = low[root] = counter++;
    stack.push(root);
    onStack[root] = true;
    while (frames.length) {
      const top = frames[frames.length - 1];
      const { v } = top;
      if (top.i < adj[v].length) {
        const w = adj[v][top.i++];
        if (index[w] < 0) {
          index[w] = low[w] = counter++;
          stack.push(w);
          onStack[w] = true;
          frames.push({ v: w, i: 0 });
        } else if (onStack[w]) {
          low[v] = Math.min(low[v], index[w]);
        }
        continue;
      }
      frames.pop();
      if (frames.length) {
        const parent = frames[frames.length - 1].v;
        low[parent] = Math.min(low[parent], low[v]);
      }
      if (low[v] === index[v]) {
        const group: number[] = [];
        let w: number;
        do {
          w = stack.pop()!;
          onStack[w] = false;
          comp[w] = members.length;
          group.push(w);
        } while (w !== v);
        members.push(group.sort((a, b) => a - b));
      }
    }
  }
  return { comp, members };
}

export interface Condensation {
  /** Edges between components, without duplicates. */
  edges: [number, number][];
  /** Layer of each component: the longest path to it from a source of the DAG. */
  layer: number[];
}

export function condense(s: Sccs, edges: [number, number][]): Condensation {
  const k = s.members.length;
  const seen = new Set<string>();
  const out: [number, number][] = [];
  for (const [u, v] of edges) {
    const a = s.comp[u];
    const b = s.comp[v];
    if (a === b || seen.has(`${a},${b}`)) continue;
    seen.add(`${a},${b}`);
    out.push([a, b]);
  }
  // Tarjan emits components in reverse topological order, so going from the
  // last component to the first visits every edge's tail before its head.
  const layer = new Array(k).fill(0);
  for (let c = k - 1; c >= 0; c--) for (const [a, b] of out) if (a === c) layer[b] = Math.max(layer[b], layer[a] + 1);
  return { edges: out, layer };
}

export const flip = (edges: [number, number][], i: number): [number, number][] =>
  edges.map((e, j) => (j === i ? ([e[1], e[0]] as [number, number]) : e));

export const nontrivial = (s: Sccs): number[][] => s.members.filter((m) => m.length > 1);

/** How the partition changed: the components that merged into one, or the one that split. */
export function change(before: Sccs, after: Sccs): { merged: number[][]; split: number[][] } {
  const merged: number[][] = [];
  const split: number[][] = [];
  for (const group of after.members) {
    const parts = [...new Set(group.map((v) => before.comp[v]))];
    if (parts.length > 1) merged.push(...parts.map((p) => before.members[p]));
  }
  for (const group of before.members) {
    const parts = [...new Set(group.map((v) => after.comp[v]))];
    if (parts.length > 1) split.push(group);
  }
  return { merged, split };
}

/** Three triangles in a row; one cross edge each way would join two of them. */
export const GRAPH: Graph = {
  names: ["a", "b", "c", "d", "e", "f", "g", "h", "i"],
  xy: [
    [40, 80],
    [130, 34],
    [112, 168],
    [214, 176],
    [234, 50],
    [306, 118],
    [372, 44],
    [412, 156],
    [330, 222],
  ],
  edges: [
    [0, 1],
    [1, 2],
    [2, 0],
    [2, 3],
    [1, 4],
    [3, 4],
    [4, 5],
    [5, 3],
    [5, 6],
    [3, 8],
    [6, 7],
    [7, 8],
    [8, 6],
  ],
};
