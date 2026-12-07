// Depth-first search over a small graph, recorded as a list of events so a
// figure can replay it one step at a time. Free of the DOM, so the tests and
// render.ts run it in Node.
//
// The search follows the depth-first search section of CLRS: the outer loop starts a search from
// every vertex still white, in index order; each vertex's neighbours are
// scanned in increasing index order; examining an edge (u, v) classifies it as
//   tree     v is white (v is discovered through it),
//   back     v is grey (on the stack; includes self loops),
//   forward  v is black and d[u] < d[v] (a descendant already finished),
//   cross    v is black and d[u] > d[v].
// In an undirected graph each edge is classified the first time either end
// examines it and skipped the second time, which leaves only tree and back
// edges. The search keeps an explicit stack of (vertex, next neighbour
// position) frames, so it produces the discovery and finishing times of the
// recursive procedure.

export type Cls = "tree" | "back" | "forward" | "cross";
export type Color = "white" | "grey" | "black";

export interface Graph {
  names: string[];
  /** Vertex centres in viewBox units. */
  xy: [number, number][];
  edges: [number, number][];
  directed: boolean;
}

export type Event =
  | { kind: "root"; u: number; t: number }
  | { kind: "edge"; e: number; u: number; v: number; cls: Cls; t?: number }
  | { kind: "finish"; u: number; t: number };

export interface Run {
  graph: Graph;
  events: Event[];
  /** Final discovery and finishing times, 1..2n. */
  d: number[];
  f: number[];
  parent: number[];
  /** Class of each edge, by index. */
  cls: Cls[];
}

/** For each vertex, the (edge index, neighbour) pairs it scans, in neighbour order. */
export function adjacency(g: Graph): [number, number][][] {
  const adj: [number, number][][] = g.names.map(() => []);
  g.edges.forEach(([u, v], e) => {
    adj[u].push([e, v]);
    if (!g.directed && u !== v) adj[v].push([e, u]);
  });
  for (const list of adj) list.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return adj;
}

export function run(g: Graph): Run {
  const n = g.names.length;
  const adj = adjacency(g);
  const d = new Array<number>(n).fill(0);
  const f = new Array<number>(n).fill(0);
  const parent = new Array<number>(n).fill(-1);
  const cls = new Array<Cls | undefined>(g.edges.length).fill(undefined);
  const events: Event[] = [];
  let t = 0;
  for (let s = 0; s < n; s++) {
    if (d[s]) continue;
    d[s] = ++t;
    events.push({ kind: "root", u: s, t });
    const stack: [number, number][] = [[s, 0]];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const u = top[0];
      if (top[1] < adj[u].length) {
        const [e, v] = adj[u][top[1]++];
        if (cls[e] !== undefined) continue; // undirected edge seen from its other end
        if (!d[v]) {
          cls[e] = "tree";
          parent[v] = u;
          d[v] = ++t;
          events.push({ kind: "edge", e, u, v, cls: "tree", t });
          stack.push([v, 0]);
        } else {
          const c: Cls = !f[v] ? "back" : d[u] < d[v] ? "forward" : "cross";
          cls[e] = c;
          events.push({ kind: "edge", e, u, v, cls: c });
        }
      } else {
        stack.pop();
        f[u] = ++t;
        events.push({ kind: "finish", u, t });
      }
    }
  }
  return { graph: g, events, d, f, parent, cls: cls as Cls[] };
}

/** What the search has established after the first `step` events. */
export interface Snapshot {
  step: number;
  color: Color[];
  d: number[];
  f: number[];
  parent: number[];
  cls: (Cls | null)[];
  /** The grey vertices, bottom of the stack first. */
  stack: number[];
  /** The event just applied, or null at step 0. */
  last: Event | null;
  /** The most recent back edge classified so far, or -1. */
  lastBack: number;
  time: number;
}

export function snapshot(r: Run, step: number): Snapshot {
  const n = r.graph.names.length;
  const k = Math.max(0, Math.min(step, r.events.length));
  const color: Color[] = new Array(n).fill("white");
  const d = new Array<number>(n).fill(0);
  const f = new Array<number>(n).fill(0);
  const parent = new Array<number>(n).fill(-1);
  const cls: (Cls | null)[] = new Array(r.graph.edges.length).fill(null);
  const stack: number[] = [];
  let lastBack = -1;
  let time = 0;
  for (let i = 0; i < k; i++) {
    const ev = r.events[i];
    if (ev.kind === "root") {
      color[ev.u] = "grey";
      d[ev.u] = ev.t;
      stack.push(ev.u);
      time = ev.t;
    } else if (ev.kind === "edge") {
      cls[ev.e] = ev.cls;
      if (ev.cls === "tree") {
        color[ev.v] = "grey";
        d[ev.v] = ev.t!;
        parent[ev.v] = ev.u;
        stack.push(ev.v);
        time = ev.t!;
      } else if (ev.cls === "back") {
        lastBack = ev.e;
      }
    } else {
      color[ev.u] = "black";
      f[ev.u] = ev.t;
      stack.pop();
      time = ev.t;
    }
  }
  return { step: k, color, d, f, parent, cls, stack, last: k ? r.events[k - 1] : null, lastBack, time };
}

/**
 * The cycle closed by back edge e = (u, v), read off the tree path from v down
 * to u: the vertices v, ..., u in order and the edges between them, e last.
 * At the moment e is classified that path is the stack from v to its top.
 */
export function cycleOf(r: Run, s: Snapshot, e: number): { vertices: number[]; edges: number[] } {
  const ev = r.events.find((x) => x.kind === "edge" && x.e === e) as Extract<Event, { kind: "edge" }>;
  const { u, v } = ev;
  const vertices = [u];
  while (vertices[vertices.length - 1] !== v) vertices.push(s.parent[vertices[vertices.length - 1]]);
  vertices.reverse();
  const edges: number[] = [];
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1];
    const b = vertices[i];
    edges.push(r.graph.edges.findIndex(([x, y]) => (x === a && y === b) || (!r.graph.directed && x === b && y === a)));
  }
  edges.push(e);
  return { vertices, edges };
}

/** Depth of each vertex in the DFS forest (roots at 0), from parent pointers. */
export function depths(parent: number[]): number[] {
  const out = parent.map(() => -1);
  const depthOf = (v: number): number => {
    if (out[v] >= 0) return out[v];
    out[v] = parent[v] < 0 ? 0 : depthOf(parent[v]) + 1;
    return out[v];
  };
  parent.forEach((_, v) => depthOf(v));
  return out;
}

// ---- graphs -----------------------------------------------------------------

const DIRECTED: Graph = {
  names: ["a", "b", "c", "d", "e", "f", "g", "h"],
  xy: [
    [150, 42],
    [58, 140],
    [150, 160],
    [248, 132],
    [262, 248],
    [470, 42],
    [400, 150],
    [492, 214],
  ],
  edges: [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [2, 0],
    [2, 4],
    [3, 2],
    [5, 3],
    [5, 6],
    [6, 7],
    [7, 4],
  ],
  directed: true,
};

const UNDIRECTED: Graph = {
  names: ["1", "2", "3", "4", "5", "6"],
  xy: [
    [270, 40],
    [150, 112],
    [90, 200],
    [210, 250],
    [390, 112],
    [450, 220],
  ],
  edges: [
    [0, 1],
    [1, 2],
    [2, 3],
    [0, 4],
    [4, 5],
    [3, 1],
    [5, 0],
  ],
  directed: false,
};

export const PRESETS: Record<string, Graph> = { directed: DIRECTED, undirected: UNDIRECTED };

export function presetKey(p: unknown): "directed" | "undirected" {
  return p === "undirected" ? "undirected" : "directed";
}

export const VIEW_W = 560;
export const VIEW_H = 300;

/**
 * A random simple graph on n vertices placed on a circle: each ordered pair
 * (directed) or unordered pair (undirected) becomes an edge with probability
 * p, with no self loops and no parallel edges. `rand` returns uniform [0, 1).
 */
export function randomGraph(rand: () => number, directed: boolean, n = 8, p = directed ? 0.2 : 0.3): Graph {
  const names = Array.from({ length: n }, (_, i) => (directed ? String.fromCharCode(97 + i) : String(i + 1)));
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const rx = 220;
  const ry = 100;
  const xy = names.map((_, i): [number, number] => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [Math.round(cx + rx * Math.cos(a)), Math.round(cy + ry * Math.sin(a))];
  });
  const edges: [number, number][] = [];
  for (let u = 0; u < n; u++) {
    for (let v = directed ? 0 : u + 1; v < n; v++) {
      if (u !== v && rand() < p) edges.push([u, v]);
    }
  }
  return { names, xy, edges, directed };
}
