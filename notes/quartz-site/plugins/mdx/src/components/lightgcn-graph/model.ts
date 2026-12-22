// LightGCN on a small user-item graph, with identity layer-0 embeddings.
// No DOM access, so the build, the browser and the tests run the same code.
//
// With E0 = I (every node its own one-hot vector), K layers of
// e^(k+1) = Ã e^(k) and the layer average e = (1/(K+1)) Σ_k e^(k), the score
// of user u for item i is
//
//   e_u · e_i = (1/(K+1)^2) Σ_{a,b=0..K} [Ã^(a+b)]_{ui},
//
// a polynomial in the symmetric normalized adjacency Ã. The graph is
// bipartite, so only odd powers m = a + b reach from a user to an item, and
// [Ã^m]_{ui} sums, over every walk of m edges from u to i, the product of
// 1/sqrt(|N_x||N_y|) over the walk's edges. This is the graph-filter view of
// LightGCN: the score is what trained embeddings start from before BPR.

export const MAX_K = 3;

export interface Graph {
  users: number;
  items: number;
  /** adj[u][i] is true when user u interacted with item i. */
  adj: boolean[][];
}

export const userDegree = (g: Graph, u: number): number => g.adj[u].filter(Boolean).length;
export const itemDegree = (g: Graph, i: number): number => g.adj.reduce((n, row) => n + (row[i] ? 1 : 0), 0);

/** The edge weight 1/sqrt(|N_u| |N_i|), or 0 where there is no edge. */
export function weight(g: Graph, u: number, i: number): number {
  if (!g.adj[u][i]) return 0;
  return 1 / Math.sqrt(userDegree(g, u) * itemDegree(g, i));
}

/** The normalized biadjacency matrix B (users by items); Ã = [[0, B], [Bᵀ, 0]]. */
export function normalized(g: Graph): number[][] {
  const du = Array.from({ length: g.users }, (_, u) => userDegree(g, u));
  const di = Array.from({ length: g.items }, (_, i) => itemDegree(g, i));
  return g.adj.map((row, u) => row.map((on, i) => (on ? 1 / Math.sqrt(du[u] * di[i]) : 0)));
}

/** Number of (a, b) with a + b = m and 0 <= a, b <= K. */
export function coefficient(m: number, K: number): number {
  if (m < 0 || m > 2 * K) return 0;
  return m <= K ? m + 1 : 2 * K - m + 1;
}

/** Path lengths that reach from a user to an item within K layers: 1, 3, ..., up to 2K. */
export const lengths = (K: number): number[] => {
  const out: number[] = [];
  for (let m = 1; m <= 2 * K; m += 2) out.push(m);
  return out;
};

const matmul = (a: number[][], b: number[][]): number[][] =>
  a.map((row) => b[0].map((_, j) => row.reduce((s, x, k) => s + x * b[k][j], 0)));
const transpose = (a: number[][]): number[][] => a[0].map((_, j) => a.map((row) => row[j]));

/**
 * walks[m] is the users-by-items block of Ã^m for odd m up to 2 * MAX_K - 1:
 * the weighted count of walks of m edges from each user to each item.
 */
export function walks(g: Graph): Map<number, number[][]> {
  const B = normalized(g);
  const BBt = matmul(B, transpose(B));
  const out = new Map<number, number[][]>();
  let cur = B;
  for (let m = 1; m <= 2 * MAX_K - 1; m += 2) {
    out.set(m, cur);
    cur = matmul(BBt, cur);
  }
  return out;
}

export interface Score {
  item: number;
  /** Contribution of walks of each length m (1, 3, 5) to the score. */
  parts: { m: number; value: number }[];
  total: number;
  seen: boolean;
}

/** Scores of user u for every item at depth K, split by walk length. */
export function scores(g: Graph, u: number, K: number, w: Map<number, number[][]> = walks(g)): Score[] {
  const norm = 1 / ((K + 1) * (K + 1));
  return Array.from({ length: g.items }, (_, i) => {
    const parts = lengths(K).map((m) => ({ m, value: norm * coefficient(m, K) * w.get(m)![u][i] }));
    return { item: i, parts, total: parts.reduce((s, p) => s + p.value, 0), seen: g.adj[u][i] };
  });
}

/** The full users-by-items score matrix at depth K. */
export function scoreMatrix(g: Graph, K: number): number[][] {
  const w = walks(g);
  return Array.from({ length: g.users }, (_, u) => scores(g, u, K, w).map((s) => s.total));
}

/** The graph with the roles of users and items swapped. */
export function swapRoles(g: Graph): Graph {
  return { users: g.items, items: g.users, adj: transpose(g.adj.map((r) => r.map((x) => (x ? 1 : 0)))).map((r) => r.map(Boolean)) };
}

export interface Walk {
  /** Node sequence u, i', u', i (users and items alternate, starting at a user). */
  via: [number, number];
  weight: number;
}

/** The walks of three edges u → i' → u' → i with their weights, largest first. */
export function threeWalks(g: Graph, u: number, i: number): Walk[] {
  const B = normalized(g);
  const out: Walk[] = [];
  for (let j = 0; j < g.items; j++) {
    if (!B[u][j]) continue;
    for (let v = 0; v < g.users; v++) {
      if (!B[v][j] || !B[v][i]) continue;
      out.push({ via: [j, v], weight: B[u][j] * B[v][j] * B[v][i] });
    }
  }
  return out.sort((a, b) => b.weight - a.weight);
}

export function toggle(g: Graph, u: number, i: number): Graph {
  return { ...g, adj: g.adj.map((row, v) => (v === u ? row.map((on, j) => (j === i ? !on : on)) : row)) };
}

export function fromEdges(users: number, items: number, edges: [number, number][]): Graph {
  const adj = Array.from({ length: users }, () => new Array<boolean>(items).fill(false));
  for (const [u, i] of edges) adj[u][i] = true;
  return { users, items, adj };
}

/**
 * The example the figure opens on: an illustrative graph, not taken from a
 * dataset. Item i2 is popular (five users); u1 has a niche item and a
 * mid-popularity one, and has never seen items reached only through others.
 */
export const EXAMPLE: [number, number][] = [
  [0, 0], [0, 2],
  [1, 0], [1, 1], [1, 3],
  [2, 1], [2, 2], [2, 4],
  [3, 1], [3, 4], [3, 5],
  [4, 1], [4, 5], [4, 6],
  [5, 6], [5, 7], [5, 8],
  [6, 1], [6, 7], [6, 9],
  [7, 8], [7, 9],
];

export const exampleGraph = (): Graph => fromEdges(8, 10, EXAMPLE);
