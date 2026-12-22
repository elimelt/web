// A fluid model of a two-socket NUMA machine: where threads run, where their
// pages sit, and the progress rate that follows.
//
// - Each thread i spends a fraction f_i of its local, uncontended run time
//   stalled on memory. A miss to node m from a core on node n costs
//   SLIT[n][m] / 10 times a local miss, so the thread's latency-limited rate is
//   share / ((1 - f_i) + f_i * sum_m p_im * SLIT[n][m] / 10), where share is
//   its fraction of a core (1/k when k threads share it) and p_im the fraction
//   of its pages on node m.
// - Running at rate x (1 = alone on a core with all pages local), it moves
//   x * f_i * B bytes per second, split over the nodes by p_im; traffic to a
//   remote node also crosses the interconnect.
// - Each memory controller and the interconnect have a capacity. Rates are
//   the weighted max-min fair allocation (progressive filling): every thread
//   runs at the same fraction of its latency-limited rate until a resource it
//   uses saturates, which freezes the threads using it.
//
// The capacities are illustrative, chosen in the ratio the note describes
// (the link carries less than one node's DRAM bandwidth); they are not
// measurements of a machine.

export const NODES = 2;
export const CORES_PER_NODE = 4;
export const CORES = NODES * CORES_PER_NODE;
export const MAX_PER_CORE = 3;
/** ACPI SLIT distances: 10 to the local node, 21 to the other. */
export const SLIT = [
  [10, 21],
  [21, 10],
];
/** GB/s a thread with f = 1 moves at rate 1. */
export const B = 10;
/** GB/s each node's memory controller serves. */
export const MEM_CAP = 20;
/** GB/s the interconnect carries, both directions together. */
export const LINK_CAP = 10;

export interface Thread {
  name: string;
  /** Memory-stall fraction of local run time. */
  f: number;
  /** Data set the thread reads and writes. */
  data: number;
}

export interface DataSet {
  name: string;
  blocks: number;
}

export const DATA: DataSet[] = [
  { name: "A", blocks: 4 },
  { name: "B", blocks: 4 },
  { name: "C", blocks: 4 },
  { name: "D", blocks: 4 },
  { name: "E", blocks: 4 },
];

export const THREADS: Thread[] = [
  { name: "T1", f: 0.9, data: 0 },
  { name: "T2", f: 0.9, data: 1 },
  { name: "T3", f: 0.2, data: 2 },
  { name: "T4", f: 0.2, data: 3 },
  { name: "T5", f: 0.5, data: 4 },
  { name: "T6", f: 0.5, data: 4 },
];

export interface Placement {
  /** core[i] = core of thread i, 0..CORES-1; node = floor(core / CORES_PER_NODE). */
  core: number[];
  /** pages[d][b] = node of block b of data set d. */
  pages: number[][];
}

export interface Params {
  threads: Thread[];
  data: DataSet[];
  slit: number[][];
  b: number;
  memCap: number;
  linkCap: number;
}

export const PARAMS: Params = { threads: THREADS, data: DATA, slit: SLIT, b: B, memCap: MEM_CAP, linkCap: LINK_CAP };

export const nodeOf = (core: number): number => Math.floor(core / CORES_PER_NODE);

export interface Result {
  /** Latency-limited rate of each thread. */
  cap: number[];
  /** Achieved rate of each thread. */
  rate: number[];
  /** Average miss cost of each thread relative to a local miss. */
  cost: number[];
  /** Fraction of each thread's pages on its own node. */
  local: number[];
  /** GB/s served by each memory controller. */
  mem: number[];
  /** GB/s over the interconnect. */
  link: number;
  /** Saturated resources: "mem0", "mem1", "link". */
  saturated: string[];
  throughput: number;
}

/** Fraction of data set d's blocks on each node. */
export function share(p: Placement, d: number, nodes = NODES): number[] {
  const out = new Array(nodes).fill(0);
  for (const n of p.pages[d]) out[n] += 1 / p.pages[d].length;
  return out;
}

export function evaluate(p: Placement, prm: Params = PARAMS): Result {
  const { threads, slit } = prm;
  const n = threads.length;
  const perCore = new Map<number, number>();
  for (const c of p.core) perCore.set(c, (perCore.get(c) ?? 0) + 1);
  const cap: number[] = [];
  const cost: number[] = [];
  const local: number[] = [];
  // a[i][r]: GB/s thread i puts on resource r per unit rate; r = mem0..mem(N-1), link.
  const nodes = slit.length;
  const a: number[][] = [];
  for (let i = 0; i < n; i++) {
    const t = threads[i];
    const home = Math.floor(p.core[i] / CORES_PER_NODE);
    const frac = share(p, t.data, nodes);
    const c = frac.reduce((s, q, m) => s + (q * slit[home][m]) / 10, 0);
    cost.push(c);
    local.push(frac[home]);
    cap.push(1 / perCore.get(p.core[i])! / (1 - t.f + t.f * c));
    const row = frac.map((q) => t.f * prm.b * q);
    row.push(frac.reduce((s, q, m) => s + (m === home ? 0 : t.f * prm.b * q), 0));
    a.push(row);
  }
  const capacity = [...new Array(nodes).fill(prm.memCap), prm.linkCap];
  const rate = waterfill(cap, a, capacity);
  const load = capacity.map((_, r) => rate.reduce((s, x, i) => s + x * a[i][r], 0));
  const names = [...Array.from({ length: nodes }, (_, m) => `mem${m}`), "link"];
  return {
    cap,
    rate,
    cost,
    local,
    mem: load.slice(0, nodes),
    link: load[nodes],
    saturated: names.filter((_, r) => load[r] >= capacity[r] * (1 - 1e-9)),
    throughput: rate.reduce((s, x) => s + x, 0),
  };
}

/**
 * Weighted max-min fair rates by progressive filling: every unfrozen thread
 * runs at lambda * cap[i]; lambda rises until it reaches 1 or a resource
 * fills, and the threads using a full resource freeze at their current rate.
 */
export function waterfill(cap: number[], a: number[][], capacity: number[]): number[] {
  const n = cap.length;
  const rate = new Array(n).fill(0);
  const frozen = new Array(n).fill(false);
  for (let round = 0; round <= capacity.length; round++) {
    const open = [...Array(n).keys()].filter((i) => !frozen[i]);
    if (!open.length) break;
    let lambda = 1;
    let limiting: number[] = [];
    capacity.forEach((c, r) => {
      const used = rate.reduce((s, x, i) => s + (frozen[i] ? x * a[i][r] : 0), 0);
      const slope = open.reduce((s, i) => s + cap[i] * a[i][r], 0);
      if (slope <= 0) return;
      const l = (c - used) / slope;
      if (l < lambda - 1e-12) {
        lambda = l;
        limiting = [r];
      } else if (Math.abs(l - lambda) <= 1e-12 && lambda < 1) limiting.push(r);
    });
    lambda = Math.max(0, lambda);
    for (const i of open) rate[i] = lambda * cap[i];
    if (!limiting.length) break;
    for (const i of open) if (limiting.some((r) => a[i][r] > 0)) frozen[i] = true;
  }
  return rate;
}

// ---- Placements the reader starts from or applies.

/** All six threads on node 0, two cores shared, every page first-touched on node 0. */
export const START: Placement = {
  core: [0, 1, 2, 3, 2, 3],
  pages: DATA.map((d) => new Array(d.blocks).fill(0)),
};

export const clonePlacement = (p: Placement): Placement => ({ core: p.core.slice(), pages: p.pages.map((b) => b.slice()) });

/** First touch: each data set's pages on the node of the first thread using it. */
export function firstTouch(p: Placement, threads: Thread[] = THREADS): Placement {
  const q = clonePlacement(p);
  q.pages = q.pages.map((blocks, d) => {
    const i = threads.findIndex((t) => t.data === d);
    return blocks.map(() => (i >= 0 ? nodeOf(p.core[i]) : 0));
  });
  return q;
}

/** Interleave: blocks alternate between the nodes. */
export function interleave(p: Placement): Placement {
  const q = clonePlacement(p);
  q.pages = q.pages.map((blocks) => blocks.map((_, b) => b % NODES));
  return q;
}

/** Serial initialization: one thread on node 0 touched every page first. */
export function serialInit(p: Placement): Placement {
  const q = clonePlacement(p);
  q.pages = q.pages.map((blocks) => blocks.map(() => 0));
  return q;
}

/** Moves thread i to a core, unless that core already holds MAX_PER_CORE threads. */
export function moveThread(p: Placement, i: number, core: number): Placement {
  if (core < 0 || core >= CORES || p.core[i] === core) return p;
  if (p.core.filter((c) => c === core).length >= MAX_PER_CORE) return p;
  const q = clonePlacement(p);
  q.core[i] = core;
  return q;
}

export function moveBlock(p: Placement, d: number, b: number, node: number): Placement {
  const q = clonePlacement(p);
  q.pages[d][b] = node;
  return q;
}
