// The multikernel shootdown tree's model: a TLB-shootdown message multicast
// over a tree of cores, timed with a two-number cost model. Nothing here
// touches the DOM, so the build, the browser and the tests compute the same
// numbers.
//
// Cost model (an assumption, stated in the figure):
// - A message from core a to core b becomes visible to b `local` cycles after
//   a starts sending it when both are on one socket, `remote` cycles across
//   sockets. The defaults are the URPC latencies Baumann et al. report for
//   their 4x4-core AMD machine (about 450 and 550 cycles).
// - Each send keeps the sender busy for `occupancy` cycles, so a core's k-th
//   send (counting from 0) starts k * occupancy after the core has the message.
// - A core forwards as soon as it has the message. Completion is the time the
//   last core has it. Acknowledgements are not modelled.

export interface Topology {
  sockets: number;
  per: number;
}
export interface Costs {
  local: number;
  remote: number;
  occupancy: number;
}

export const TOPO: Topology = { sockets: 4, per: 4 };
export const COSTS: Costs = { local: 450, remote: 550, occupancy: 150 };
export const ROOT = 0;

export const size = (t: Topology): number => t.sockets * t.per;
export const socketOf = (t: Topology, core: number): number => Math.floor(core / t.per);
export const latency = (t: Topology, c: Costs, a: number, b: number): number =>
  socketOf(t, a) === socketOf(t, b) ? c.local : c.remote;

/** A tree as ordered child lists: children[i] are messaged by i in this order. */
export type Tree = number[][];

export function parents(tree: Tree): number[] {
  const p = new Array(tree.length).fill(-1);
  tree.forEach((kids, i) => kids.forEach((k) => (p[k] = i)));
  return p;
}

/** True if every core is reached from ROOT exactly once. */
export function isTree(tree: Tree): boolean {
  const seen = new Set<number>();
  const stack = [ROOT];
  while (stack.length) {
    const v = stack.pop()!;
    if (seen.has(v)) return false;
    seen.add(v);
    stack.push(...tree[v]);
  }
  return seen.size === tree.length;
}

export type Order = "attached" | "slowest";

/** Time from a core having the message until its whole subtree has it, with the given child order. */
function span(topo: Topology, c: Costs, tree: Tree, v: number, order: Order, memo: Map<number, number>): number {
  const kids = orderedChildren(topo, c, tree, v, order, memo);
  let worst = 0;
  kids.forEach((k, i) => {
    worst = Math.max(worst, i * c.occupancy + latency(topo, c, v, k) + span(topo, c, tree, k, order, memo));
  });
  memo.set(v, worst);
  return worst;
}

function orderedChildren(topo: Topology, c: Costs, tree: Tree, v: number, order: Order, memo: Map<number, number>): number[] {
  if (order === "attached") return tree[v];
  // Sending first to the child whose subtree needs longest minimizes the
  // node's span (exchange argument: max_k (k*o + a_k) is least with a sorted
  // decreasingly).
  const need = (k: number) => latency(topo, c, v, k) + (memo.get(k) ?? span(topo, c, tree, k, order, memo));
  return [...tree[v]].sort((x, y) => need(y) - need(x) || x - y);
}

export interface Send {
  from: number;
  to: number;
  start: number;
  end: number;
  arrive: number;
  remote: boolean;
}
export interface Schedule {
  arrival: number[];
  sends: Send[];
  /** Sends of each core in the order it makes them. */
  out: Send[][];
  completion: number;
  /** The core whose arrival sets the completion time. */
  last: number;
}

export function schedule(topo: Topology, c: Costs, tree: Tree, order: Order = "attached"): Schedule {
  const n = tree.length;
  const memo = new Map<number, number>();
  if (order === "slowest") span(topo, c, tree, ROOT, order, memo);
  const arrival = new Array(n).fill(Infinity);
  const out: Send[][] = Array.from({ length: n }, () => []);
  const sends: Send[] = [];
  arrival[ROOT] = 0;
  const stack = [ROOT];
  while (stack.length) {
    const v = stack.pop()!;
    orderedChildren(topo, c, tree, v, order, memo).forEach((k, i) => {
      const start = arrival[v] + i * c.occupancy;
      const s: Send = { from: v, to: k, start, end: start + c.occupancy, arrive: start + latency(topo, c, v, k), remote: socketOf(topo, v) !== socketOf(topo, k) };
      arrival[k] = s.arrive;
      out[v].push(s);
      sends.push(s);
      stack.push(k);
    });
  }
  let last = ROOT;
  for (let i = 0; i < n; i++) if (arrival[i] > arrival[last]) last = i;
  return { arrival, sends, out, completion: arrival[last], last };
}

// ---- Reference trees.

/** One message from the initiator to every other core, other sockets first. */
export function unicast(topo: Topology): Tree {
  const n = size(topo);
  const tree: Tree = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) if (i !== ROOT && socketOf(topo, i) !== socketOf(topo, ROOT)) tree[ROOT].push(i);
  for (let i = 0; i < n; i++) if (i !== ROOT && socketOf(topo, i) === socketOf(topo, ROOT)) tree[ROOT].push(i);
  return tree;
}

/** Barrelfish's two-level multicast: one forwarder per other socket, messaged first, then the initiator's own socket. */
export function twoLevel(topo: Topology): Tree {
  const n = size(topo);
  const tree: Tree = Array.from({ length: n }, () => []);
  const home = socketOf(topo, ROOT);
  for (let s = 0; s < topo.sockets; s++) {
    if (s === home) continue;
    const rep = s * topo.per;
    tree[ROOT].push(rep);
    for (let i = rep + 1; i < rep + topo.per; i++) tree[rep].push(i);
  }
  for (let i = home * topo.per; i < (home + 1) * topo.per; i++) if (i !== ROOT) tree[ROOT].push(i);
  return tree;
}

/**
 * The fastest tree under the cost model, by dynamic programming over how many
 * cores of each socket are still to be reached. T(s, A) is the least time for a
 * core on socket s that has the message to reach the cores counted in A. Its
 * first send goes to a core on socket t, which takes over a part X of A
 * (itself included); the sender then covers A - X after one occupancy.
 */
export function optimal(topo: Topology, c: Costs): { time: number; tree: Tree } {
  const S = topo.sockets;
  const base = topo.per + 1;
  const states = base ** S;
  const enc = (a: number[]) => a.reduce((acc, x, i) => acc + x * base ** i, 0);
  const dec = (k: number) => Array.from({ length: S }, (_, i) => Math.floor(k / base ** i) % base);
  const T = new Float64Array(S * states).fill(NaN);
  const choice = new Int32Array(S * states * 2);

  const solve = (s: number, a: number): number => {
    const idx = s * states + a;
    if (!Number.isNaN(T[idx])) return T[idx];
    if (a === 0) return (T[idx] = 0);
    const A = dec(a);
    let best = Infinity;
    let bt = -1;
    let bx = -1;
    // enumerate X <= A componentwise
    const X = new Array(S).fill(0);
    for (;;) {
      let carry = 0;
      for (; carry < S; carry++) {
        if (X[carry] < A[carry]) {
          X[carry]++;
          break;
        }
        X[carry] = 0;
      }
      if (carry === S) break;
      const x = enc(X);
      const rest = a - x;
      const after = rest === 0 ? 0 : c.occupancy + solve(s, rest);
      if (after >= best) continue;
      for (let t = 0; t < S; t++) {
        if (X[t] === 0) continue;
        const v = Math.max(after, (t === s ? c.local : c.remote) + solve(t, x - base ** t));
        if (v < best) {
          best = v;
          bt = t;
          bx = x;
        }
      }
    }
    choice[idx * 2] = bt;
    choice[idx * 2 + 1] = bx;
    return (T[idx] = best);
  };

  const home = socketOf(topo, ROOT);
  const start = new Array(S).fill(topo.per);
  start[home] -= 1;
  const time = solve(home, enc(start));

  // Rebuild a concrete tree, handing out real core numbers per socket.
  const tree: Tree = Array.from({ length: size(topo) }, () => []);
  const pool: number[][] = Array.from({ length: S }, (_, s) =>
    Array.from({ length: topo.per }, (_, i) => s * topo.per + i).filter((v) => v !== ROOT),
  );
  const build = (core: number, s: number, a: number) => {
    while (a !== 0) {
      const idx = s * states + a;
      solve(s, a);
      const t = choice[idx * 2];
      const x = choice[idx * 2 + 1];
      const child = pool[t].shift()!;
      tree[core].push(child);
      build(child, t, x - base ** t);
      a -= x;
    }
  };
  build(ROOT, home, enc(start));
  return { time, tree };
}

// ---- Editing.

export type Edit = { ok: true; tree: Tree } | { ok: false; why: string };

/** Makes `parent` the new parent of `core`; the core joins the end of its send list. */
export function reparent(tree: Tree, core: number, parent: number): Edit {
  if (core === ROOT) return { ok: false, why: "Core 0 starts the shootdown, so it has no parent." };
  if (core === parent) return { ok: false, why: "A core cannot be its own parent." };
  // refuse a parent inside the core's own subtree
  const stack = [core];
  while (stack.length) {
    const v = stack.pop()!;
    if (v === parent) return { ok: false, why: `Core ${parent} gets the message through core ${core}, so it cannot send it to core ${core}.` };
    stack.push(...tree[v]);
  }
  const next = tree.map((kids) => kids.filter((k) => k !== core));
  next[parent] = [...next[parent], core];
  return { ok: true, tree: next };
}

export const cloneTree = (t: Tree): Tree => t.map((k) => [...k]);
