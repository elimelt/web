// One undirected graph, stored as lists and as a table, and which of their
// slots belong to the vertex or the edge a reader picks.

export const N = 5;
export const EDGES: [number, number][] = [[0, 1], [0, 2], [1, 2], [2, 3]];

export function lists(n = N, edges = EDGES): number[][] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    adj[u].push(v);
    adj[v].push(u);
  }
  return adj;
}

export function table(n = N, edges = EDGES): number[][] {
  const adj = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (const [u, v] of edges) {
    adj[u][v] = 1;
    adj[v][u] = 1;
  }
  return adj;
}

/** A vertex, [v], or an edge, [u, v]. */
export type Pick = [number] | [number, number];

export const START: Pick = [2, 3];

/** Reads "2" or "2-3"; null for anything that is not in the graph. */
export function parse(state: string): Pick | null {
  if (!/^\d(-\d)?$/.test(state)) return null;
  const p = state.split("-").map(Number);
  if (p.length === 1 && p[0] < N) return [p[0]];
  return EDGES.find(([u, v]) => (u === p[0] && v === p[1]) || (u === p[1] && v === p[0])) ?? null;
}

/**
 * Every edge has two ends. The end at `at`, which leads to `to`, is the entry
 * `to` in the list of `at`, and the one in row `at`, column `to`.
 * Says whether a pick marks that end as its own, as the other end, or not at all.
 */
export function mark(pick: Pick, at: number, to: number): "own" | "other" | "" {
  if (pick.length === 1) return at === pick[0] ? "own" : to === pick[0] ? "other" : "";
  const [u, v] = pick;
  return at === u && to === v ? "own" : at === v && to === u ? "other" : "";
}
