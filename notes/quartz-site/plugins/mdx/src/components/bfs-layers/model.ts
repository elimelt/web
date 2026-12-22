// Breadth-first search over a small undirected graph, recorded so the figures
// can draw a finished search and its per-level costs. Free of the DOM, so the
// tests and render.ts run it in Node.
//
// Two views of the same search:
//  - `queueRun`: the queue-based procedure (CLRS colours: white undiscovered,
//    grey in the queue, black explored). One event per adjacency-list entry
//    examined; neighbours are scanned in increasing index order. The first
//    examination of an edge classifies it as
//      tree      it discovers its other end,
//      same      a non-tree edge between two vertices of one layer,
//      adjacent  a non-tree edge between layers i and i + 1;
//    the second examination, from the other end, is a repeat.
//  - `levelRun`: the level-synchronous search, where each level can be
//    expanded top-down (scan every edge of the frontier) or bottom-up (every
//    unvisited vertex scans its edges until it meets a frontier vertex), with
//    the edge checks of both directions and the switching rule of Beamer,
//    Asanovic and Patterson (SC 2012): top-down -> bottom-up when
//    m_f > m_u / alpha and the frontier grew, back when n_f < n / beta and it
//    shrank. Counts follow BFS-experiments/bfs.py level_costs.

export interface Graph {
  names: string[];
  edges: [number, number][];
  source: number;
}

export type Cls = "tree" | "same" | "adjacent";

export interface QEvent {
  u: number;
  v: number;
  e: number;
  /** True when this entry is the first one u examines (u was just dequeued). */
  dequeue: boolean;
  /** Class given at the edge's first examination; null on the repeat from the other end. */
  cls: Cls | null;
}

export interface QueueRun {
  graph: Graph;
  adj: [number, number][][];
  events: QEvent[];
  dist: number[];
  parent: number[];
  cls: Cls[];
  /** Vertices in the order they leave the queue. */
  order: number[];
}

/** For each vertex, the (edge index, neighbour) pairs it scans, in neighbour order. */
export function adjacency(g: Graph): [number, number][][] {
  const adj: [number, number][][] = g.names.map(() => []);
  g.edges.forEach(([u, v], e) => {
    adj[u].push([e, v]);
    adj[v].push([e, u]);
  });
  for (const list of adj) list.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return adj;
}

export function queueRun(g: Graph): QueueRun {
  const n = g.names.length;
  const adj = adjacency(g);
  const dist = new Array<number>(n).fill(-1);
  const parent = new Array<number>(n).fill(-1);
  const cls = new Array<Cls | undefined>(g.edges.length).fill(undefined);
  const events: QEvent[] = [];
  const order: number[] = [];
  const q = [g.source];
  dist[g.source] = 0;
  for (let head = 0; head < q.length; head++) {
    const u = q[head];
    order.push(u);
    adj[u].forEach(([e, v], i) => {
      let c: Cls | null = null;
      if (cls[e] === undefined) {
        if (dist[v] < 0) {
          dist[v] = dist[u] + 1;
          parent[v] = u;
          q.push(v);
          c = "tree";
        } else {
          c = dist[v] === dist[u] ? "same" : "adjacent";
        }
        cls[e] = c;
      }
      events.push({ u, v, e, dequeue: i === 0, cls: c });
    });
    if (!adj[u].length) events.push({ u, v: -1, e: -1, dequeue: true, cls: null });
  }
  return { graph: g, adj, events, dist, parent, cls: cls as Cls[], order };
}

export type Color = "white" | "grey" | "black";

export interface QSnapshot {
  step: number;
  color: Color[];
  dist: number[];
  parent: number[];
  cls: (Cls | null)[];
  queue: number[];
  /** The vertex whose list is being scanned, or -1. */
  current: number;
  last: QEvent | null;
  /** The most recent same-layer edge classified so far, or -1. */
  lastSame: number;
}

export function qSnapshot(r: QueueRun, step: number): QSnapshot {
  const g = r.graph;
  const n = g.names.length;
  const k = Math.max(0, Math.min(step, r.events.length));
  const color: Color[] = new Array(n).fill("white");
  const dist = new Array<number>(n).fill(-1);
  const parent = new Array<number>(n).fill(-1);
  const cls: (Cls | null)[] = new Array(g.edges.length).fill(null);
  const queue: number[] = [g.source];
  color[g.source] = "grey";
  dist[g.source] = 0;
  let current = -1;
  let lastSame = -1;
  for (let i = 0; i < k; i++) {
    const ev = r.events[i];
    if (ev.dequeue) {
      if (current >= 0) color[current] = "black";
      current = queue.shift()!;
    }
    if (ev.cls) cls[ev.e] = ev.cls;
    if (ev.cls === "tree") {
      color[ev.v] = "grey";
      dist[ev.v] = dist[ev.u] + 1;
      parent[ev.v] = ev.u;
      queue.push(ev.v);
    }
    if (ev.cls === "same") lastSame = ev.e;
  }
  if (k === r.events.length && current >= 0) {
    color[current] = "black";
    current = -1;
  }
  return { step: k, color, dist, parent, cls, queue, current, last: k ? r.events[k - 1] : null, lastSame };
}

/**
 * The odd cycle closed by a same-layer edge e = {x, y}: the tree path from x up
 * to the lowest common ancestor a of x and y, then down to y, then e. Its
 * length is 2 (L(x) - L(a)) + 1.
 */
export function oddCycle(g: Graph, parent: number[], dist: number[], e: number): { vertices: number[]; edges: number[] } {
  let [x, y] = g.edges[e];
  const left = [x];
  const right = [y];
  while (x !== y) {
    // dist[x] === dist[y] throughout, so both climb one level per round
    x = parent[x];
    y = parent[y];
    left.push(x);
    right.push(y);
  }
  // left ends at the ancestor; right ends at it too
  const vertices = [...left, ...right.slice(0, -1).reverse()];
  const edges: number[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    edges.push(g.edges.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a)));
  }
  void dist;
  return { vertices, edges };
}

// ---------------------------------------------------------------- level view

export type Dir = "td" | "bu";

export interface Level {
  frontier: number[];
  /** Vertices discovered by this level (layer i + 1). */
  next: number[];
  nF: number;
  mF: number;
  mU: number;
  td: number;
  bu: number;
  /** Direction the Beamer et al. rule picks for this level. */
  rule: Dir;
  /** Top-down: every (u, e, v) a frontier vertex u examines, and whether it discovered v. */
  tdChecks: { u: number; e: number; v: number; found: boolean }[];
  /** Bottom-up: for each unvisited vertex, the entries it scans and whether the last one hit the frontier. */
  buChecks: { v: number; scanned: [number, number][]; hit: boolean }[];
}

export interface LevelRun {
  graph: Graph;
  levels: Level[];
  dist: number[];
  alpha: number;
  beta: number;
}

export function levelRun(g: Graph, alpha = 14, beta = 24): LevelRun {
  const n = g.names.length;
  const adj = adjacency(g);
  const deg = adj.map((a) => a.length);
  const dist = new Array<number>(n).fill(-1);
  dist[g.source] = 0;
  let frontier = [g.source];
  let mU = deg.reduce((a, b) => a + b, 0) - deg[g.source];
  const levels: Level[] = [];
  let mode: Dir = "td";
  let prev = 0;
  for (let i = 0; frontier.length; i++) {
    const nF = frontier.length;
    const mF = frontier.reduce((a, u) => a + deg[u], 0);
    const growing = nF > prev;
    if (mode === "td" && mF > mU / alpha && growing) mode = "bu";
    else if (mode === "bu" && nF < n / beta && !growing) mode = "td";
    prev = nF;
    // top-down accounting (discovers in frontier order, like the queue)
    const seen = dist.slice();
    const tdChecks: Level["tdChecks"] = [];
    const next: number[] = [];
    for (const u of frontier) {
      for (const [e, v] of adj[u]) {
        const found = seen[v] < 0;
        if (found) {
          seen[v] = i + 1;
          next.push(v);
        }
        tdChecks.push({ u, e, v, found });
      }
    }
    // bottom-up accounting from the same visited set
    const buChecks: Level["buChecks"] = [];
    for (let v = 0; v < n; v++) {
      if (dist[v] >= 0 || !deg[v]) continue;
      const scanned: [number, number][] = [];
      let hit = false;
      for (const [e, w] of adj[v]) {
        scanned.push([e, w]);
        if (dist[w] === i) {
          hit = true;
          break;
        }
      }
      buChecks.push({ v, scanned, hit });
    }
    const bu = buChecks.reduce((a, c) => a + c.scanned.length, 0);
    for (const v of next) dist[v] = i + 1;
    levels.push({ frontier, next, nF, mF, mU, td: tdChecks.length, bu, rule: mode, tdChecks, buChecks });
    mU -= next.reduce((a, v) => a + deg[v], 0);
    frontier = next.slice().sort((a, b) => a - b);
  }
  return { graph: g, levels, dist, alpha, beta };
}

/** Total edge checks when level i is expanded in direction dirs[i]. */
export function totalChecks(r: LevelRun, dirs: Dir[]): number {
  return r.levels.reduce((a, l, i) => a + (dirs[i] === "bu" ? l.bu : l.td), 0);
}

/** The direction with fewer edge checks at every level (top-down on a tie). */
export function cheapestDirs(r: LevelRun): Dir[] {
  return r.levels.map((l) => (l.bu < l.td ? "bu" : "td"));
}

/** The edges level l examines in direction dir: "hit" if some check along it discovered a vertex or met the frontier, else "miss". */
export function examined(l: Level, dir: Dir): Map<number, "hit" | "miss"> {
  const mark = new Map<number, "hit" | "miss">();
  const put = (e: number, hit: boolean) => mark.set(e, hit || mark.get(e) === "hit" ? "hit" : "miss");
  if (dir === "td") for (const c of l.tdChecks) put(c.e, c.found);
  else for (const c of l.buChecks) c.scanned.forEach(([e], i) => put(e, c.hit && i === c.scanned.length - 1));
  return mark;
}

// ---------------------------------------------------------------- trace

export interface TraceRow {
  /** The dequeued vertex and its layer. */
  u: number;
  layer: number;
  /** Its list entries in scan order: the neighbour and whether this entry discovered it. */
  scan: { v: number; found: boolean }[];
  /** The queue after u's list is scanned, front first. */
  queue: number[];
}

/** One row per dequeued vertex: what it scans, what it discovers, and the queue after it. */
export function traceRows(r: QueueRun): TraceRow[] {
  const rows: TraceRow[] = [];
  const queue: number[] = [r.graph.source];
  for (const ev of r.events) {
    if (ev.dequeue) {
      const u = queue.shift()!;
      rows.push({ u, layer: r.dist[u], scan: [], queue: queue.slice() });
    }
    const row = rows[rows.length - 1];
    if (ev.e < 0) continue;
    const found = ev.cls === "tree" && r.parent[ev.v] === ev.u;
    if (found) queue.push(ev.v);
    row.scan.push({ v: ev.v, found });
    row.queue = queue.slice();
  }
  return rows;
}

// ---------------------------------------------------------------- presets

export interface Preset {
  graph: Graph;
  /** "trace": the finished queue search with its trace table; "parity": the finished search coloured by layer parity; "level": the direction chooser. */
  view: "trace" | "parity" | "level";
}

const names = (s: string) => s.split(" ");

export const PRESETS: Record<string, Preset> = {
  // Levels: s | a b c | d e f g | h i
  layers: {
    view: "trace",
    graph: {
      names: names("s a b c d e f g h i"),
      source: 0,
      edges: [
        [0, 1], [0, 2], [0, 3], [1, 2], [1, 4], [2, 4], [2, 5], [3, 6], [3, 7],
        [5, 6], [6, 7], [4, 8], [5, 8], [7, 9], [8, 9],
      ],
    },
  },
  // The 3-cube: vertices are bit strings, edges join strings at Hamming distance 1.
  bipartite: {
    view: "parity",
    graph: (() => {
      const nm = ["000", "001", "010", "011", "100", "101", "110", "111"];
      const edges: [number, number][] = [];
      for (let u = 0; u < 8; u++) for (let b = 1; b < 8; b <<= 1) if (u < (u ^ b)) edges.push([u, u ^ b]);
      return { names: nm, source: 0, edges };
    })(),
  },
  // A small graph whose second layer holds most of the vertices: s | a b c | d..l | m n o.
  // Each middle vertex is adjacent to one to three of a, b, c, and its first
  // list entry is its parent, so a bottom-up step finds it with one check.
  "bottom-up": {
    view: "level",
    graph: (() => {
      const nm = names("s a b c d e f g h i j k l m n o");
      const id = (x: string) => nm.indexOf(x);
      const pairs = "s-a s-b s-c a-d a-e a-f b-d b-f b-g b-h b-i c-e c-f c-g c-i c-j c-k c-l d-e g-h j-k m-d m-e m-f n-g n-h n-i o-j o-k o-l m-n";
      const edges = pairs.split(" ").map((p) => p.split("-").map(id) as [number, number]);
      return { names: nm, source: 0, edges };
    })(),
  },
};

export function presetKey(p: unknown): string {
  return typeof p === "string" && p in PRESETS ? p : "layers";
}

/** A random connected graph on n vertices: a random tree plus extra edges with probability p. */
export function randomGraph(rand: () => number, n: number, p = 0.18): Graph {
  const set = new Set<string>();
  const edges: [number, number][] = [];
  const add = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (a === b || set.has(key)) return;
    set.add(key);
    edges.push(a < b ? [a, b] : [b, a]);
  };
  for (let v = 1; v < n; v++) add(v, Math.floor(rand() * v));
  for (let u = 0; u < n; u++) for (let v = u + 1; v < n; v++) if (rand() < p) add(u, v);
  // the source is s, the rest take the other letters in order (up to 26 vertices)
  const letters = "abcdefghijklmnopqrtuvwxyz";
  const nm = Array.from({ length: n }, (_, i) => (i === 0 ? "s" : letters[i - 1] ?? `v${i}`));
  return { names: nm, source: 0, edges };
}

// ---------------------------------------------------------------- layout

export const VIEW_W = 560;
export const ROW_H = 74;
export const TOP = 34;
export const LEFT = 52;

/**
 * Vertex centres: one row per BFS layer (from the source), and within a row
 * the order of the parents' positions, so tree edges cross as little as a
 * greedy pass allows. Unreachable vertices go in a last row.
 */
export function layout(g: Graph): { xy: [number, number][]; rows: number; height: number; radius: number } {
  const r = queueRun(g);
  const n = g.names.length;
  const maxD = Math.max(0, ...r.dist);
  const rows: number[][] = Array.from({ length: maxD + 1 + (r.dist.includes(-1) ? 1 : 0) }, () => []);
  // discovery order is already grouped by parent order within each layer
  const disc = [...r.order];
  for (let v = 0; v < n; v++) if (r.dist[v] < 0) disc.push(v);
  for (const v of disc) rows[r.dist[v] < 0 ? rows.length - 1 : r.dist[v]].push(v);
  const xy: [number, number][] = new Array(n);
  const width = VIEW_W - LEFT - 20;
  rows.forEach((row, i) => {
    row.forEach((v, k) => {
      const x = LEFT + 10 + (width * (k + 0.5)) / row.length;
      xy[v] = [x, TOP + i * ROW_H];
    });
  });
  // a vertex is as large as its row allows, up to 16 (21 for longer names)
  const widest = Math.max(...rows.map((row) => row.length));
  const base = g.names.some((x) => x.length > 1) ? 21 : 16;
  const radius = Math.min(base, Math.floor(width / widest / 2 - 4));
  return { xy, rows: rows.length, height: TOP + (rows.length - 1) * ROW_H + 40, radius };
}
