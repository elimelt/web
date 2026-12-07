// Two BFS-layer algorithms on small graphs, recorded as events so the figure
// can replay them one step at a time. Free of the DOM: render.ts and the
// tests run it in Node.
//
// 1. Two-colouring (bipartite-graphs note, "Algorithm"). The outer loop starts
//    a breadth-first search at every vertex not yet coloured, in index order.
//    Dequeuing u scans u's neighbours in increasing index order: an
//    uncoloured neighbour joins the next layer with the other colour; a
//    coloured neighbour in u's own layer ends the run, and the two tree paths
//    from that edge's ends, climbed in lockstep to their lowest common
//    ancestor, close an odd cycle.
// 2. Hopcroft-Karp. Each phase runs one breadth-first search from all free
//    left vertices (unmatched edges X to Y, matched edges Y to X), stops at
//    the layer of the nearest free right vertex, then runs a depth-first
//    search from each free left vertex in index order along layered edges,
//    which finds a maximal set of vertex-disjoint shortest augmenting paths.
//    When no free right vertex is reachable, the vertices Z reached from the
//    free left vertices give the Kőnig cover (X \ Z) ∪ (Y ∩ Z).

// ---------------------------------------------------------------- colouring

export interface Graph {
  names: string[];
  edges: [number, number][];
}

export type ColourEvent =
  | { kind: "root"; s: number }
  | { kind: "scan"; u: number; found: number[]; seen: number[] }
  | { kind: "conflict"; u: number; e: number; found: number[]; seen: number[]; cycle: number[]; cycleEdges: number[] }
  | { kind: "done" };

export interface ColourRun {
  graph: Graph;
  events: ColourEvent[];
  bipartite: boolean;
  /** BFS layer of each vertex when the run ended (-1: never reached). */
  layer: number[];
  parent: number[];
  /** Tree edge index into each vertex (-1 for roots and unreached vertices). */
  parentEdge: number[];
  /** The odd cycle, as vertices in order; empty when bipartite. */
  cycle: number[];
}

/** For each vertex, its (neighbour, edge index) pairs in increasing neighbour order. */
export function adjacency(g: Graph): [number, number][][] {
  const adj: [number, number][][] = g.names.map(() => []);
  g.edges.forEach(([u, v], e) => {
    adj[u].push([v, e]);
    if (u !== v) adj[v].push([u, e]);
  });
  for (const list of adj) list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return adj;
}

/** Climb from x and y to their lowest common ancestor: x .. z .. y. */
export function oddCycle(parent: number[], x: number, y: number): number[] {
  const left = [x];
  const right = [y];
  while (left[left.length - 1] !== right[right.length - 1]) {
    left.push(parent[left[left.length - 1]]);
    right.push(parent[right[right.length - 1]]);
  }
  return [...left, ...right.slice(0, -1).reverse()];
}

export function colour(g: Graph): ColourRun {
  const n = g.names.length;
  const adj = adjacency(g);
  const layer = new Array<number>(n).fill(-1);
  const parent = new Array<number>(n).fill(-1);
  const parentEdge = new Array<number>(n).fill(-1);
  const events: ColourEvent[] = [];
  for (let s = 0; s < n; s++) {
    if (layer[s] >= 0) continue;
    layer[s] = 0;
    events.push({ kind: "root", s });
    const q = [s];
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      const found: number[] = [];
      const seen: number[] = [];
      for (const [v, e] of adj[u]) {
        if (layer[v] < 0) {
          layer[v] = layer[u] + 1;
          parent[v] = u;
          parentEdge[v] = e;
          q.push(v);
          found.push(e);
        } else if (layer[v] === layer[u]) {
          const cycle = oddCycle(parent, u, v);
          const cycleEdges = u === v ? [e] : [...cycle.slice(0, -1).map((_, i) => edgeBetween(g, cycle[i], cycle[i + 1], parentEdge)), e];
          events.push({ kind: "conflict", u, e, found, seen, cycle, cycleEdges });
          return { graph: g, events, bipartite: false, layer, parent, parentEdge, cycle };
        } else if (e !== parentEdge[u]) {
          seen.push(e);
        }
      }
      events.push({ kind: "scan", u, found, seen });
    }
  }
  events.push({ kind: "done" });
  return { graph: g, events, bipartite: true, layer, parent, parentEdge, cycle: [] };
}

/** The tree edge joining a and b on the cycle (one is the other's parent). */
function edgeBetween(g: Graph, a: number, b: number, parentEdge: number[]): number {
  const e = parentEdge[a] >= 0 && g.edges[parentEdge[a]].includes(b) ? parentEdge[a] : parentEdge[b];
  return e;
}

export interface ColourSnapshot {
  step: number;
  layer: number[];
  parentEdge: number[];
  queue: number[];
  /** Vertex being scanned in the latest event (-1 if none). */
  current: number;
  /** Edges examined so far (both endpoints coloured). */
  examined: Set<number>;
  last: ColourEvent | null;
}

/** State after the first `step` events. */
export function colourSnapshot(r: ColourRun, step: number): ColourSnapshot {
  const g = r.graph;
  const n = g.names.length;
  const layer = new Array<number>(n).fill(-1);
  const parentEdge = new Array<number>(n).fill(-1);
  const examined = new Set<number>();
  let queue: number[] = [];
  let current = -1;
  for (const ev of r.events.slice(0, step)) {
    if (ev.kind === "root") {
      layer[ev.s] = 0;
      queue = [ev.s];
      current = -1;
    } else if (ev.kind === "scan" || ev.kind === "conflict") {
      const u = ev.u;
      current = u;
      queue = queue.filter((x) => x !== u);
      for (const e of ev.found) {
        const [a, b] = g.edges[e];
        const v = a === u ? b : a;
        layer[v] = layer[u] + 1;
        parentEdge[v] = e;
        queue.push(v);
        examined.add(e);
      }
      for (const e of ev.seen) examined.add(e);
      if (ev.kind === "conflict") examined.add(ev.e);
    } else {
      current = -1;
    }
  }
  return { step, layer, parentEdge, queue, current, examined, last: step > 0 ? r.events[step - 1] : null };
}

// ------------------------------------------------------------ Hopcroft-Karp

export interface BGraph {
  /** Left (X) and right (Y) vertex names. */
  left: string[];
  right: string[];
  /** Edges as [x, y] indices into left and right. */
  edges: [number, number][];
}

export type MatchEvent =
  | { kind: "layers"; phase: number; distL: number[]; distR: number[]; len: number }
  | { kind: "augment"; phase: number; path: number[]; size: number }
  | { kind: "cover"; phase: number; zL: boolean[]; zR: boolean[]; coverL: number[]; coverR: number[] };

export interface MatchRun {
  graph: BGraph;
  events: MatchEvent[];
  mateL: number[];
  mateR: number[];
  /** Augmenting-path length (edges) and number of paths, per phase that augmented. */
  phases: { len: number; paths: number }[];
}

/** Each left vertex's right neighbours in increasing index order. */
export function leftAdjacency(g: BGraph): number[][] {
  const adj: number[][] = g.left.map(() => []);
  for (const [x, y] of g.edges) if (!adj[x].includes(y)) adj[x].push(y);
  for (const list of adj) list.sort((a, b) => a - b);
  return adj;
}

export function hopcroftKarp(g: BGraph): MatchRun {
  const nL = g.left.length;
  const nR = g.right.length;
  const adj = leftAdjacency(g);
  const mateL = new Array<number>(nL).fill(-1);
  const mateR = new Array<number>(nR).fill(-1);
  const events: MatchEvent[] = [];
  const phases: { len: number; paths: number }[] = [];
  let size = 0;
  for (let phase = 1; ; phase++) {
    // breadth-first search from all free left vertices
    const distL = new Array<number>(nL).fill(-1);
    const distR = new Array<number>(nR).fill(-1);
    const q: number[] = [];
    for (let x = 0; x < nL; x++) if (mateL[x] < 0) {
      distL[x] = 0;
      q.push(x);
    }
    let len = -1; // edges on a shortest augmenting path
    for (let h = 0; h < q.length; h++) {
      const x = q[h];
      if (len >= 0 && distL[x] + 1 > len) break; // past the free right vertex's layer
      for (const y of adj[x]) {
        if (distR[y] >= 0) continue;
        distR[y] = distL[x] + 1;
        const w = mateR[y];
        if (w < 0) {
          if (len < 0) len = distR[y];
        } else if (distL[w] < 0) {
          distL[w] = distR[y] + 1;
          q.push(w);
        }
      }
    }
    if (len < 0) {
      const zL = distL.map((d) => d >= 0);
      const zR = distR.map((d) => d >= 0);
      const coverL = zL.flatMap((z, x) => (z ? [] : [x]));
      const coverR = zR.flatMap((z, y) => (z ? [y] : []));
      events.push({ kind: "cover", phase, zL, zR, coverL, coverR });
      break;
    }
    // drop what the search reached beyond the layer of the nearest free right vertex
    for (let x = 0; x < nL; x++) if (distL[x] > len) distL[x] = -1;
    for (let y = 0; y < nR; y++) if (distR[y] > len) distR[y] = -1;
    events.push({ kind: "layers", phase, distL: distL.slice(), distR: distR.slice(), len });
    // depth-first search along layered edges: x -> y with distR[y] = distL[x] + 1,
    // then y -> mateR[y]; a free y is accepted only at distance len
    const it = new Array<number>(nL).fill(0);
    const dead = new Array<boolean>(nL).fill(false);
    const usedR = new Array<boolean>(nR).fill(false);
    let paths = 0;
    const dfs = (x: number, stack: number[]): boolean => {
      for (; it[x] < adj[x].length; it[x]++) {
        const y = adj[x][it[x]];
        if (usedR[y] || distR[y] !== distL[x] + 1) continue;
        const w = mateR[y];
        if (w < 0) {
          if (distR[y] !== len) continue;
          usedR[y] = true;
          stack.push(x, y);
          return true;
        }
        if (dead[w] || distL[w] !== distR[y] + 1) continue;
        usedR[y] = true;
        stack.push(x, y);
        if (dfs(w, stack)) return true;
        stack.length -= 2;
      }
      dead[x] = true;
      return false;
    };
    for (let x = 0; x < nL; x++) {
      if (mateL[x] >= 0 || distL[x] !== 0) continue;
      const path: number[] = [];
      if (!dfs(x, path)) continue;
      for (let i = 0; i < path.length; i += 2) {
        mateL[path[i]] = path[i + 1];
        mateR[path[i + 1]] = path[i];
      }
      for (let i = 0; i < path.length; i += 2) dead[path[i]] = true; // vertex-disjoint paths
      size += 1;
      paths += 1;
      events.push({ kind: "augment", phase, path, size });
    }
    phases.push({ len, paths });
  }
  return { graph: g, events, mateL, mateR, phases };
}

export interface MatchSnapshot {
  step: number;
  mateL: number[];
  mateR: number[];
  layers: Extract<MatchEvent, { kind: "layers" }> | null;
  last: MatchEvent | null;
  /** Paths augmented so far in the current phase. */
  phasePaths: number[][];
}

export function matchSnapshot(r: MatchRun, step: number): MatchSnapshot {
  const mateL = new Array<number>(r.graph.left.length).fill(-1);
  const mateR = new Array<number>(r.graph.right.length).fill(-1);
  let layers: MatchSnapshot["layers"] = null;
  let phasePaths: number[][] = [];
  for (const ev of r.events.slice(0, step)) {
    if (ev.kind === "layers") {
      layers = ev;
      phasePaths = [];
    } else if (ev.kind === "augment") {
      for (let i = 0; i < ev.path.length; i += 2) {
        mateL[ev.path[i]] = ev.path[i + 1];
        mateR[ev.path[i + 1]] = ev.path[i];
      }
      phasePaths.push(ev.path);
    } else {
      layers = null;
      phasePaths = [];
    }
  }
  return { step, mateL, mateR, layers, last: step > 0 ? r.events[step - 1] : null, phasePaths };
}

// ----------------------------------------------------------- presets, random

/** A spanning tree plus chords; `odd` adds one chord inside a layer parity class. */
export function randomGraph(rand: () => number, n: number, odd: boolean): Graph {
  const names = Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
  const edges: [number, number][] = [];
  const has = (a: number, b: number) => edges.some(([u, v]) => (u === a && v === b) || (u === b && v === a));
  const depth = [0];
  for (let v = 1; v < n; v++) {
    const p = Math.floor(rand() * v);
    edges.push([p, v]);
    depth.push(depth[p] + 1);
  }
  // even chords (between different parities) keep the graph bipartite
  let extra = Math.max(1, Math.round(n / 4));
  for (let tries = 0; extra > 0 && tries < 200; tries++) {
    const a = Math.floor(rand() * n);
    const b = Math.floor(rand() * n);
    if (a === b || has(a, b) || (depth[a] + depth[b]) % 2 === 0) continue;
    edges.push([Math.min(a, b), Math.max(a, b)]);
    extra--;
  }
  if (odd) {
    for (let tries = 0; tries < 500; tries++) {
      const a = Math.floor(rand() * n);
      const b = Math.floor(rand() * n);
      if (a === b || has(a, b) || (depth[a] + depth[b]) % 2 === 1) continue;
      edges.push([Math.min(a, b), Math.max(a, b)]);
      break;
    }
  }
  return { names, edges };
}

/** A random bipartite graph with every left vertex of degree 1 to 3. */
export function randomBGraph(rand: () => number, nL: number, nR: number): BGraph {
  const edges: [number, number][] = [];
  for (let x = 0; x < nL; x++) {
    const deg = Math.min(nR, 1 + Math.floor(rand() * 3));
    const picked = new Set<number>();
    while (picked.size < deg) picked.add(Math.floor(rand() * nR));
    for (const y of [...picked].sort((a, b) => a - b)) edges.push([x, y]);
  }
  return {
    left: Array.from({ length: nL }, (_, i) => `x${i + 1}`),
    right: Array.from({ length: nR }, (_, i) => `y${i + 1}`),
    edges,
  };
}

/** The two-colouring preset: three even 4-cycles and the chord h-i, which closes the triangle f, h, i. */
export const COLOUR_GRAPH: Graph = {
  names: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"],
  edges: [[0, 1], [0, 2], [1, 3], [1, 4], [2, 4], [2, 5], [3, 6], [4, 6], [4, 7], [5, 7], [5, 8], [6, 9], [7, 8]],
};
/** Index of the chord in COLOUR_GRAPH.edges. */
export const CHORD = 12;

/** The matching preset (randomBGraph(mulberry32(3181), 7, 7)): phases of 4, 1 and 1 paths. */
export const MATCH_GRAPH: BGraph = {
  left: ["x1", "x2", "x3", "x4", "x5", "x6", "x7"],
  right: ["y1", "y2", "y3", "y4", "y5", "y6", "y7"],
  edges: [[0, 0], [0, 4], [1, 0], [1, 2], [1, 3], [2, 2], [2, 4], [2, 6], [3, 0], [4, 0], [4, 1], [4, 2], [5, 2], [6, 1]],
};

export type PresetKey = "colour" | "matching";
export const presetKey = (p: unknown): PresetKey => (p === "matching" ? "matching" : "colour");

/** BFS layer columns for drawing: complete BFS from each unreached vertex, components side by side. */
export function columns(g: Graph): { col: number[]; parent: number[] } {
  const n = g.names.length;
  const adj = adjacency(g);
  const col = new Array<number>(n).fill(-1);
  const parent = new Array<number>(n).fill(-1);
  let offset = 0;
  for (let s = 0; s < n; s++) {
    if (col[s] >= 0) continue;
    col[s] = offset;
    const q = [s];
    let deepest = offset;
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      for (const [v] of adj[u]) if (col[v] < 0) {
        col[v] = col[u] + 1;
        parent[v] = u;
        deepest = Math.max(deepest, col[v]);
        q.push(v);
      }
    }
    offset = deepest + 1;
  }
  return { col, parent };
}

/** Random connected graphs of 9 vertices whose layer drawing has at most 6 columns of at most 4 vertices. */
export function randomColourGraph(rand: () => number, odd: boolean): Graph {
  for (;;) {
    const g = randomGraph(rand, 9, odd);
    const { col } = columns(g);
    const counts = new Map<number, number>();
    for (const c of col) counts.set(c, (counts.get(c) ?? 0) + 1);
    if (counts.size <= 6 && Math.max(...counts.values()) <= 4) return g;
  }
}
