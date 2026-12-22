// Routes drawn on a 4 x 4 mesh, the channel dependency graph they induce,
// and a cycle-level wormhole simulation of the packets that follow them.
//
// Routers are numbered n = y * K + x, with x growing east and y growing
// south. A channel is a directed link, numbered n * 4 + d for the router it
// leaves and the direction d it leaves in (0 east, 1 south, 2 west, 3 north).
// A route is a list of routers, each adjacent to the next, that uses no
// channel twice. The channel dependency graph has an edge c1 -> c2 when some
// route uses c2 right after c1 (Dally and Seitz 1987).
//
// Simulation. Every packet has LEN flits and is injected at cycle 0 at its
// first router. Each channel has a one-flit buffer at its far end. In each
// cycle the packets are visited in round-robin order (packet t mod P first),
// and within a packet the flits from head to tail. A flit advances one
// channel if that channel's buffer is empty at that moment; a flit in the
// last channel of its route is ejected, which always succeeds. Because a
// packet's flits stay contiguous, a channel is held from the cycle its head
// enters until its tail leaves (wormhole). A cycle in which no flit moves
// while packets remain is a deadlock: nothing changes afterwards, which the
// run confirms by simulating FROZEN more cycles.

export const K = 4;
export const LEN = 4;
export const MAX_ROUTES = 6;
export const MAX_CYCLES = 80;
/** Cycles simulated after a deadlock, all without a move. */
export const FROZEN = 5;
export const DIRS = ["east", "south", "west", "north"] as const;
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

export const xOf = (n: number) => n % K;
export const yOf = (n: number) => Math.floor(n / K);
export const node = (x: number, y: number) => y * K + x;
export const name = (n: number) => `(${xOf(n)},${yOf(n)})`;

/** The direction from router a to an adjacent router b, or -1. */
export function dirTo(a: number, b: number): number {
  const dx = xOf(b) - xOf(a);
  const dy = yOf(b) - yOf(a);
  for (let d = 0; d < 4; d++) if (DX[d] === dx && DY[d] === dy) return d;
  return -1;
}

export const channel = (from: number, d: number) => from * 4 + d;
export const chFrom = (c: number) => c >> 2;
export const chDir = (c: number) => c & 3;
export const chTo = (c: number) => node(xOf(chFrom(c)) + DX[chDir(c)], yOf(chFrom(c)) + DY[chDir(c)]);
export const chName = (c: number) => `${name(chFrom(c))}→${name(chTo(c))}`;

export function neighbors(n: number): number[] {
  const out: number[] = [];
  for (let d = 0; d < 4; d++) {
    const x = xOf(n) + DX[d];
    const y = yOf(n) + DY[d];
    if (x >= 0 && x < K && y >= 0 && y < K) out.push(node(x, y));
  }
  return out;
}

export function channels(route: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < route.length; i++) out.push(channel(route[i], dirTo(route[i], route[i + 1])));
  return out;
}

/** Why router b cannot extend the route, or "" if it can. */
export function extendError(route: number[], b: number): string {
  const a = route[route.length - 1];
  if (dirTo(a, b) < 0) return "A route moves one hop at a time, to a neighboring router.";
  if (route.length >= 2 && route[route.length - 2] === b) return "A route cannot turn back along the link it arrived on.";
  if (channels(route).includes(channel(a, dirTo(a, b)))) return "That channel is already on this route.";
  return "";
}

export function valid(route: number[]): boolean {
  if (route.length < 2) return false;
  for (let i = 1; i < route.length; i++) if (extendError(route.slice(0, i), route[i])) return false;
  return true;
}

/** Dimension-order route: all the way along x, then along y. */
export function xyRoute(src: number, dst: number): number[] {
  const out = [src];
  let x = xOf(src);
  let y = yOf(src);
  while (x !== xOf(dst)) {
    x += Math.sign(xOf(dst) - x);
    out.push(node(x, y));
  }
  while (y !== yOf(dst)) {
    y += Math.sign(yOf(dst) - y);
    out.push(node(x, y));
  }
  return out;
}

export const isXY = (route: number[]) => route.length >= 2 && xyRoute(route[0], route[route.length - 1]).join() === route.join();

/** The turns of a route, as pairs of directions, e.g. "east→south". */
export function turns(route: number[]): string[] {
  const cs = channels(route);
  const out: string[] = [];
  for (let i = 0; i + 1 < cs.length; i++) if (chDir(cs[i]) !== chDir(cs[i + 1])) out.push(`${DIRS[chDir(cs[i])]}→${DIRS[chDir(cs[i + 1])]}`);
  return out;
}

export interface Cdg {
  /** Channels used by some route, sorted. */
  nodes: number[];
  /** Dependencies [c1, c2], sorted and without repeats. */
  edges: Array<[number, number]>;
}

export function cdg(routes: number[][]): Cdg {
  const nodes = new Set<number>();
  const edges = new Map<string, [number, number]>();
  for (const r of routes) {
    const cs = channels(r);
    for (const c of cs) nodes.add(c);
    for (let i = 0; i + 1 < cs.length; i++) edges.set(`${cs[i]},${cs[i + 1]}`, [cs[i], cs[i + 1]]);
  }
  return {
    nodes: [...nodes].sort((a, b) => a - b),
    edges: [...edges.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  };
}

/**
 * Strongly connected components (Tarjan). An edge lies on a cycle exactly
 * when both ends are in the same component, since the graph has no self-loops.
 * Returns the edges that lie on some cycle.
 */
export function cycleEdges(g: Cdg): Array<[number, number]> {
  const adj = new Map<number, number[]>();
  for (const c of g.nodes) adj.set(c, []);
  for (const [a, b] of g.edges) adj.get(a)!.push(b);
  const index = new Map<number, number>();
  const low = new Map<number, number>();
  const comp = new Map<number, number>();
  const stack: number[] = [];
  const on = new Set<number>();
  let counter = 0;
  let comps = 0;
  const strong = (v: number) => {
    index.set(v, counter);
    low.set(v, counter);
    counter++;
    stack.push(v);
    on.add(v);
    for (const w of adj.get(v)!) {
      if (!index.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      let w: number;
      do {
        w = stack.pop()!;
        on.delete(w);
        comp.set(w, comps);
      } while (w !== v);
      comps++;
    }
  };
  for (const v of g.nodes) if (!index.has(v)) strong(v);
  return g.edges.filter(([a, b]) => comp.get(a) === comp.get(b));
}

export interface Snapshot {
  /** pos[p][f]: -1 waiting at the source, 0..len-1 the index of the route channel holding the flit, len ejected. */
  pos: number[][];
}

export interface Run {
  /** The state at the start of each cycle, then the final state. */
  states: Snapshot[];
  /** moved[t][p]: whether any flit of packet p moved in cycle t. */
  moved: boolean[][];
  /** The cycle in which every packet had been ejected, or -1. */
  done: number;
  /** The first cycle in which nothing moved with packets remaining, or -1. */
  deadlock: number;
}

export function simulate(routes: number[][], maxCycles = MAX_CYCLES): Run {
  const cs = routes.map(channels);
  const P = routes.length;
  const pos = routes.map(() => new Array<number>(LEN).fill(-1));
  const states: Snapshot[] = [{ pos: pos.map((p) => p.slice()) }];
  const moved: boolean[][] = [];
  let done = -1;
  let deadlock = -1;
  const occupied = new Map<number, number>();
  for (let t = 0; t < maxCycles && P > 0; t++) {
    const row = new Array<boolean>(P).fill(false);
    for (let k = 0; k < P; k++) {
      const p = (t + k) % P;
      const len = cs[p].length;
      for (let f = 0; f < LEN; f++) {
        const at = pos[p][f];
        if (at === len) continue;
        if (at === len - 1) {
          occupied.delete(cs[p][at]);
          pos[p][f] = len;
          row[p] = true;
          continue;
        }
        const next = cs[p][at + 1];
        if (occupied.has(next)) continue;
        if (at >= 0) occupied.delete(cs[p][at]);
        occupied.set(next, p);
        pos[p][f] = at + 1;
        row[p] = true;
      }
    }
    moved.push(row);
    states.push({ pos: pos.map((p) => p.slice()) });
    if (pos.every((p, i) => p[LEN - 1] === cs[i].length)) {
      done = t;
      break;
    }
    // After a deadlock the state can no longer change; a few more cycles
    // are simulated so the timeline shows the packets standing still.
    if (!row.some(Boolean) && deadlock < 0) deadlock = t;
    if (deadlock >= 0 && t >= deadlock + FROZEN) break;
  }
  return { states, moved, done, deadlock };
}

/** Channels holding a flit in a snapshot, with the packet that holds each. */
export function held(routes: number[][], snap: Snapshot): Map<number, number> {
  const out = new Map<number, number>();
  snap.pos.forEach((fs, p) => {
    const cs = channels(routes[p]);
    for (const at of fs) if (at >= 0 && at < cs.length) out.set(cs[at], p);
  });
  return out;
}

/** Routes for the opening figure: four packets turning clockwise around the center square. */
export const CYCLE: number[][] = [
  [node(0, 1), node(1, 1), node(2, 1), node(2, 2)],
  [node(2, 0), node(2, 1), node(2, 2), node(1, 2)],
  [node(3, 2), node(2, 2), node(1, 2), node(1, 1)],
  [node(1, 3), node(1, 2), node(1, 1), node(2, 1)],
];
