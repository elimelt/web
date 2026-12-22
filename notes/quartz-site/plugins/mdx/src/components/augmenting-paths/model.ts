// The Ford-Fulkerson method on a small network. The reader builds each
// augmenting path arc by arc (extend, valid, push); Edmonds-Karp, which takes
// the shortest path that breadth-first search finds in the residual graph,
// supplies the comparison path and the count of augmentations it would need
// from any flow. When no s-t path remains, the vertices still reachable from
// s give a minimum cut. No DOM here: render.ts and the tests use it.

/** Capacities at or above this are drawn as ∞. */
export const INF = 1_000_000_000;

export interface Net {
  names: string[];
  /** Layout in [0, 1] x [0, 1]. */
  xy: [number, number][];
  /** [tail, head, capacity]. */
  edges: [number, number, number][];
  /** An undirected edge carries flow either way, up to its capacity. */
  undirected?: boolean[];
  s: number;
  t: number;
}

/** A residual arc: edge e traversed forward (dir 1, tail to head) or backward (dir -1). */
export interface Arc {
  e: number;
  dir: 1 | -1;
}

export interface Augment {
  path: Arc[];
  bottleneck: number;
  /** Flow on each edge before this augmentation. */
  before: number[];
}

export interface Run {
  augments: Augment[];
  flow: number[];
  value: number;
  /** Vertices reachable from s in the final residual graph: the source side of a minimum cut. */
  reach: boolean[];
  /** Edges that cross the cut from the source side. */
  cut: number[];
  cutCapacity: number;
}

const undirectedAt = (net: Net, e: number) => !!net.undirected?.[e];

export function residual(net: Net, flow: number[], a: Arc): number {
  const c = net.edges[a.e][2];
  if (a.dir === 1) return c - flow[a.e];
  return undirectedAt(net, a.e) ? c + flow[a.e] : flow[a.e];
}

export const arcTail = (net: Net, a: Arc) => (a.dir === 1 ? net.edges[a.e][0] : net.edges[a.e][1]);
export const arcHead = (net: Net, a: Arc) => (a.dir === 1 ? net.edges[a.e][1] : net.edges[a.e][0]);

/** Residual arcs out of each vertex, in edge order. */
export function adjacency(net: Net): Arc[][] {
  const adj: Arc[][] = net.names.map(() => []);
  net.edges.forEach(([u, v], e) => {
    adj[u].push({ e, dir: 1 });
    adj[v].push({ e, dir: -1 });
  });
  return adj;
}

/** Breadth-first search from s over arcs with positive residual capacity. */
export function search(net: Net, flow: number[], adj = adjacency(net)) {
  const n = net.names.length;
  const parent: (Arc | null)[] = new Array(n).fill(null);
  const seen: boolean[] = new Array(n).fill(false);
  seen[net.s] = true;
  const queue = [net.s];
  for (let qh = 0; qh < queue.length && !seen[net.t]; qh++) {
    const u = queue[qh];
    for (const a of adj[u]) {
      const w = arcHead(net, a);
      if (!seen[w] && residual(net, flow, a) > 0) {
        seen[w] = true;
        parent[w] = a;
        queue.push(w);
      }
    }
  }
  return { parent, seen };
}

/** Vertices reachable from s in the residual graph (a full search). */
export function reachable(net: Net, flow: number[]): boolean[] {
  const adj = adjacency(net);
  const seen: boolean[] = net.names.map(() => false);
  seen[net.s] = true;
  const queue = [net.s];
  for (let qh = 0; qh < queue.length; qh++) {
    for (const a of adj[queue[qh]]) {
      const w = arcHead(net, a);
      if (!seen[w] && residual(net, flow, a) > 0) {
        seen[w] = true;
        queue.push(w);
      }
    }
  }
  return seen;
}

/** Edmonds-Karp from the given flow (zero by default). */
export function run(net: Net, maxSteps = 10_000, start?: number[]): Run {
  const adj = adjacency(net);
  const flow = start ? [...start] : net.edges.map(() => 0);
  const augments: Augment[] = [];
  while (augments.length < maxSteps) {
    const { parent, seen } = search(net, flow, adj);
    if (!seen[net.t]) break;
    const path: Arc[] = [];
    for (let v = net.t; v !== net.s; ) {
      const a = parent[v] as Arc;
      path.unshift(a);
      v = arcTail(net, a);
    }
    const bottleneck = Math.min(...path.map((a) => residual(net, flow, a)));
    augments.push({ path, bottleneck, before: [...flow] });
    for (const a of path) flow[a.e] += a.dir * bottleneck;
  }
  const value = flowValue(net, flow);
  return { augments, flow, value, ...cutOf(net, flow) };
}

/** Net flow into t. */
export function flowValue(net: Net, flow: number[]): number {
  return net.edges.reduce((sum, [u, v], e) => sum + (v === net.t ? flow[e] : 0) - (u === net.t ? flow[e] : 0), 0);
}

/** The cut around the vertices reachable from s in the residual graph of `flow`. */
export function cutOf(net: Net, flow: number[]): { reach: boolean[]; cut: number[]; cutCapacity: number } {
  const reach = reachable(net, flow);
  const cut: number[] = [];
  let cutCapacity = 0;
  net.edges.forEach(([u, v, c], e) => {
    const crosses = reach[u] !== reach[v] && (reach[u] || undirectedAt(net, e));
    if (crosses) {
      cut.push(e);
      cutCapacity += c;
    }
  });
  return { reach, cut, cutCapacity };
}

// ------------------------------------------------------------ paths the reader builds

/** The vertices of a path from s: s, then the head of each arc. */
export function pathVertices(net: Net, path: Arc[]): number[] {
  return [net.s, ...path.map((a) => arcHead(net, a))];
}

/** The arcs that may extend `path`: out of its last vertex, with residual capacity, to a vertex not yet on it. */
export function extensions(net: Net, flow: number[], path: Arc[]): Arc[] {
  const on = pathVertices(net, path);
  const end = on[on.length - 1];
  if (end === net.t) return [];
  return adjacency(net)[end].filter((a) => residual(net, flow, a) > 0 && !on.includes(arcHead(net, a)));
}

/** True when `path` is a simple s-t path of arcs with positive residual capacity. */
export function isAugmenting(net: Net, flow: number[], path: Arc[]): boolean {
  if (!path.length) return false;
  for (let i = 0; i < path.length; i++) {
    if (!extensions(net, flow, path.slice(0, i)).some((a) => a.e === path[i].e && a.dir === path[i].dir)) return false;
  }
  return arcHead(net, path[path.length - 1]) === net.t;
}

/** The path after the reader picks arc a: cut back to before a when a is on the path, extended by a when a is offered, otherwise null. */
export function pick(net: Net, flow: number[], path: Arc[], a: Arc): Arc[] | null {
  const at = path.findIndex((x) => x.e === a.e && x.dir === a.dir);
  if (at >= 0) return path.slice(0, at);
  return extensions(net, flow, path).some((x) => x.e === a.e && x.dir === a.dir) ? [...path, { e: a.e, dir: a.dir }] : null;
}

export const bottleneck = (net: Net, flow: number[], path: Arc[]) => Math.min(...path.map((a) => residual(net, flow, a)));

/** The flow after pushing the bottleneck along an augmenting path. */
export function push(net: Net, flow: number[], path: Arc[]): number[] {
  if (!isAugmenting(net, flow, path)) throw new Error("not an augmenting path");
  const delta = bottleneck(net, flow, path);
  const out = [...flow];
  for (const a of path) out[a.e] += a.dir * delta;
  return out;
}

/** The path breadth-first search finds in the residual graph of `flow`, or null when t is unreachable. */
export function bfsPath(net: Net, flow: number[]): Arc[] | null {
  const { parent, seen } = search(net, flow);
  if (!seen[net.t]) return null;
  const path: Arc[] = [];
  for (let v = net.t; v !== net.s; ) {
    const a = parent[v] as Arc;
    path.unshift(a);
    v = arcTail(net, a);
  }
  return path;
}

// ------------------------------------------------------------------ presets

export interface Preset {
  id: string;
  net: Net;
  /** Height of the drawing in SVG units (width is 600). */
  height: number;
  /** For a bipartite matching network: the vertex indices of the two sides. */
  sides?: { x: number[]; y: number[] };
}

/** Seven edges in which the third shortest path cancels flow on a -> d. */
const NETWORK: Net = {
  names: ["s", "a", "b", "c", "d", "t"],
  xy: [[0, 0.5], [0.36, 0], [0.68, 0], [0.36, 1], [0.68, 1], [1, 0.5]],
  edges: [[0, 1, 6], [0, 3, 4], [1, 4, 3], [1, 2, 8], [3, 4, 2], [4, 5, 3], [2, 5, 9]],
  s: 0,
  t: 5,
};

/** x1..x4 and y1..y4; x3 and x4 both depend on y2, so the maximum matching has 3 edges. */
const MATCH_EDGES: [number, number][] = [[0, 0], [0, 2], [0, 3], [1, 0], [1, 1], [2, 1], [3, 1]];
const MATCHING: Net = {
  names: ["s", "x1", "x2", "x3", "x4", "y1", "y2", "y3", "y4", "t"],
  xy: [[0, 0.5], [0.33, 0], [0.33, 1 / 3], [0.33, 2 / 3], [0.33, 1], [0.67, 0], [0.67, 1 / 3], [0.67, 2 / 3], [0.67, 1], [1, 0.5]],
  edges: [
    ...[0, 1, 2, 3].map((i): [number, number, number] => [0, 1 + i, 1]),
    ...MATCH_EDGES.map(([x, y]): [number, number, number] => [1 + x, 5 + y, INF]),
    ...[0, 1, 2, 3].map((j): [number, number, number] => [5 + j, 9, 1]),
  ],
  s: 0,
  t: 9,
};

/** The diamond from the pseudo-polynomial warning, with C = 1000. */
const DIAMOND: Net = {
  names: ["s", "a", "b", "t"],
  xy: [[0, 0.5], [0.5, 0], [0.5, 1], [1, 0.5]],
  edges: [[0, 1, 1000], [0, 2, 1000], [1, 2, 1], [1, 3, 1000], [2, 3, 1000]],
  s: 0,
  t: 3,
};

export const PRESETS: Preset[] = [
  { id: "network", net: NETWORK, height: 230 },
  { id: "matching", net: MATCHING, height: 300, sides: { x: [1, 2, 3, 4], y: [5, 6, 7, 8] } },
  { id: "diamond", net: DIAMOND, height: 230 },
];

export function preset(id?: string): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}
