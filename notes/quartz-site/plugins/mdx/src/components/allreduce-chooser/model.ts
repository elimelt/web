// The alpha-beta cost model behind the AllReduce figure, free of the DOM.
//
// Every curve is T(S) = lat + S / algbw: a size-independent latency term (µs)
// and an algorithm bandwidth (GB/s). For the two GPU presets the terms follow
// the AllReduce branch of NCCL's tuner (src/graph/tuning.cc, tag v2.28.9-1),
// Simple protocol, with peak link rates in place of the bandwidths NCCL
// measures on its topology graph. For the measured preset they are the
// alpha-beta fit of the loopback runs (see data.ts).

import { MEASURED, type MeasuredGroup } from "./data";

/** NCCL v2.28.9-1 tuner constants for the Simple protocol, in µs. */
export const NCCL = {
  baseLat: 8.4, // baseLatencies[Ring or Tree][Simple]
  nvlinkRing: 3.4, // hwLatencies[NVLINK][Ring][Simple]
  nvlinkTree: 4.0, // hwLatencies[NVLINK][Tree][Simple]
  net: 14.0, // hwLatencies[NET][Ring or Tree][Simple]
  netOverhead: 3.0, // getNetOverhead() on Intel x86 (1 µs), times 3 for Simple
  treeBw: 0.92, // busBw * .92 for Tree AllReduce
};

export interface Curve {
  /** Latency term in µs. */
  lat: number;
  /** Algorithm bandwidth in GB/s (1e9 bytes/s). */
  algbw: number;
}

export interface Pair {
  ring: Curve;
  tree: Curve;
}

export type PresetKey = "h100" | "pernode" | "loopback";

export interface Preset {
  key: PresetKey;
  label: string;
  /** Nodes for the GPU systems, processes for the measured one. */
  counts: number[];
}

export const PRESETS: Record<PresetKey, Preset> = {
  h100: { key: "h100", label: "8-GPU H100 nodes", counts: [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] },
  pernode: { key: "pernode", label: "1 GPU per node", counts: [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] },
  loopback: { key: "loopback", label: "Loopback processes, measured here", counts: [2, 4, 8] },
};

export const GPUS_PER_NODE: Record<"h100" | "pernode", number> = { h100: 8, pernode: 1 };
const INTRA_BW = 450; // GB/s per direction per H100 (NVLink 4, 900 GB/s both ways)
const NIC_BW = 50; // GB/s per direction per GPU (400 Gb/s)

export function presetKey(v: unknown): PresetKey {
  return v === "pernode" || v === "loopback" ? v : "h100";
}

/** floor(log2(n)) for n >= 1, as NCCL's log2i. */
export function log2i(n: number): number {
  let k = 0;
  while (n >= 2) {
    n = Math.floor(n / 2);
    k += 1;
  }
  return k;
}

/** Ring and tree AllReduce terms for nodes x gpusPerNode GPUs under NCCL's model. */
export function ncclPair(gpusPerNode: number, nodes: number): Pair {
  const g = gpusPerNode;
  const ranks = g * nodes;
  // Bus bandwidth: NVLink inside one node; across nodes the slower of NVLink
  // and the node's NICs, which NCCL's channels use in parallel.
  const busBw = nodes === 1 ? INTRA_BW : Math.min(g > 1 ? INTRA_BW : Infinity, g * NIC_BW);
  const nsteps = 2 * (ranks - 1);
  const nInter = nodes === 1 ? 0 : 2 * (nodes - 1);
  const intraRing = nodes > 1 ? Math.max(NCCL.nvlinkRing, NCCL.netOverhead) : NCCL.nvlinkRing;
  const ring: Curve = {
    lat: NCCL.baseLat + (nsteps - nInter) * intraRing + nInter * NCCL.net,
    algbw: (busBw * ranks) / nsteps,
  };
  const tree: Curve = {
    lat: NCCL.baseLat + 2 * ((g - 1) * NCCL.nvlinkTree + log2i(nodes) * NCCL.net),
    algbw: busBw * NCCL.treeBw * 0.5,
  };
  return { ring, tree };
}

/** The fitted model for n loopback processes: ring 2(n-1) steps of S/n, tree 2 log2 n steps of S. */
export function measuredPair(g: MeasuredGroup): Pair {
  const n = g.n;
  const lg = log2i(n);
  const bw = g.fit.B_MBps / 1000; // GB/s
  return {
    ring: { lat: 2 * (n - 1) * g.fit.alpha_ring_us, algbw: (bw * n) / (2 * (n - 1)) },
    tree: { lat: 2 * lg * g.fit.alpha_tree_us, algbw: bw / (2 * lg) },
  };
}

export function measuredGroup(n: number): MeasuredGroup {
  const g = MEASURED.find((m) => m.n === n);
  if (!g) throw new Error(`no measured group for n=${n}`);
  return g;
}

export function pairFor(key: PresetKey, count: number): Pair {
  if (key === "loopback") return measuredPair(measuredGroup(count));
  return ncclPair(GPUS_PER_NODE[key], count);
}

/** Time in µs for a message of `bytes`. */
export function timeUs(c: Curve, bytes: number): number {
  return c.lat + bytes / (1e3 * c.algbw);
}

export type Verdict =
  | { kind: "tree-below"; bytes: number }
  | { kind: "ring-below"; bytes: number }
  | { kind: "ring-always" }
  | { kind: "tree-always" };

/** Where the two lines cross: T_ring(S) - T_tree(S) = dl + S * db changes sign once at most. */
export function verdict(p: Pair): Verdict {
  const dl = p.ring.lat - p.tree.lat;
  const db = (1 / p.ring.algbw - 1 / p.tree.algbw) / 1e3;
  if (db === 0) return dl > 0 ? { kind: "tree-always" } : { kind: "ring-always" };
  const s = -dl / db;
  if (s <= 0) return db > 0 ? { kind: "tree-always" } : { kind: "ring-always" };
  return db < 0 ? { kind: "tree-below", bytes: s } : { kind: "ring-below", bytes: s };
}

/** Ranks (GPUs or processes) for `count` nodes or processes of a system. */
export const ranksOf = (key: PresetKey, count: number): number => (key === "loopback" ? count : count * GPUS_PER_NODE[key]);

export interface CrossPoint {
  count: number;
  ranks: number;
  verdict: Verdict;
}

/** The model's verdict at every node or process count of a system. */
export function crossovers(key: PresetKey): CrossPoint[] {
  return PRESETS[key].counts.map((count) => ({ count, ranks: ranksOf(key, count), verdict: verdict(pairFor(key, count)) }));
}
