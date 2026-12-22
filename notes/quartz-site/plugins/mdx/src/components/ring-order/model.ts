// The alpha-beta model of AllReduce on two 4-GPU nodes, with contention,
// free of the DOM.
//
// Hardware: inside a node every GPU reaches every other over a switched
// NVLink fabric at B_nv per direction; the two nodes are joined by one NIC
// each, at B_net per direction. A transfer between nodes passes through both
// NICs, so every inter-node transfer that runs in the same step shares them.
//
// Every algorithm runs in steps. In a step all its transfers run at once; a
// step takes the largest alpha among the links its transfers cross, plus the
// time for the most loaded link to carry its bytes:
//
//   step = max alpha + max over links (bytes on the link / link bandwidth)
//
// The per-step alphas and the launch overhead are the Simple-protocol
// constants of NCCL's tuner (src/graph/tuning.cc, v2.28.9-1), the same ones
// the note's alpha-beta section uses; the bandwidths are a DGX H100's NVLink
// (450 GB/s per direction per GPU) and a 400 Gb/s NIC (50 GB/s), with one NIC
// per node here instead of the DGX's eight.

export const GPUS = 8;
export const PER_NODE = 4;

export interface Hardware {
  /** GB/s per direction. */
  bwNv: number;
  bwNet: number;
  /** µs per step. */
  alphaNv: number;
  alphaNvTree: number;
  alphaNet: number;
  /** µs once per collective. */
  base: number;
}

export const HW: Hardware = { bwNv: 450, bwNet: 50, alphaNv: 3.4, alphaNvTree: 4.0, alphaNet: 14, base: 8.4 };

/** Ranks as a round-robin launcher places them: even ranks on node A, odd on node B. */
export const nodeOf = (rank: number): number => rank % 2;

/** µs to move `bytes` at `gbps` GB/s. */
const us = (bytes: number, gbps: number): number => bytes / (gbps * 1e3);

export interface Loads {
  /** Ring hops whose transfer crosses the NIC link from node A to node B, and back. */
  ab: number;
  ba: number;
  /** Hops leaving and entering each GPU over NVLink or to its NIC. */
  out: number[];
  in: number[];
  crossings: number;
}

/** Hops per directed link for a ring visiting `order` and returning to its start. */
export function loads(order: number[]): Loads {
  const out = new Array(GPUS).fill(0);
  const inn = new Array(GPUS).fill(0);
  let ab = 0;
  let ba = 0;
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    const b = order[(i + 1) % order.length];
    out[a] += 1;
    inn[b] += 1;
    if (nodeOf(a) === 0 && nodeOf(b) === 1) ab += 1;
    else if (nodeOf(a) === 1 && nodeOf(b) === 0) ba += 1;
  }
  return { ab, ba, out, in: inn, crossings: ab + ba };
}

export function isRing(order: number[]): boolean {
  return order.length === GPUS && new Set(order).size === GPUS && order.every((r) => Number.isInteger(r) && r >= 0 && r < GPUS);
}

export interface Timing {
  total: number;
  latency: number;
  bandwidth: number;
}

/**
 * Ring AllReduce over `order`: 2(N-1) steps, each moving an S/N chunk over
 * every hop at once. The NIC link carries as many chunks per step as hops
 * cross it in that direction.
 */
export function ringTime(order: number[], bytes: number, hw: Hardware = HW): Timing {
  if (!isRing(order)) throw new Error("not a ring of all eight GPUs");
  const l = loads(order);
  const chunk = bytes / GPUS;
  const nvPerStep = us(chunk * Math.max(...l.out, ...l.in), hw.bwNv);
  const netPerStep = us(chunk * Math.max(l.ab, l.ba), hw.bwNet);
  const alpha = l.crossings > 0 ? hw.alphaNet : hw.alphaNv;
  const steps = 2 * (GPUS - 1);
  const latency = hw.base + steps * alpha;
  const bandwidth = steps * Math.max(nvPerStep, netPerStep);
  return { total: latency + bandwidth, latency, bandwidth };
}

/**
 * Binomial-tree AllReduce over ranks grouped by node: Reduce in log2 N steps
 * at distances 1, 2 and 4 within the node-ordered list (the last crosses the
 * NIC once), then Broadcast back the same way. Each step moves the whole
 * buffer, unpipelined, as in the note's T_binomial.
 */
export function treeTime(bytes: number, hw: Hardware = HW): Timing {
  const intraSteps = Math.log2(PER_NODE);
  const interSteps = Math.log2(GPUS / PER_NODE);
  const one = intraSteps * hw.alphaNvTree + interSteps * hw.alphaNet;
  const bw = intraSteps * us(bytes, hw.bwNv) + interSteps * us(bytes, hw.bwNet);
  return { total: hw.base + 2 * one + 2 * bw, latency: hw.base + 2 * one, bandwidth: 2 * bw };
}

/**
 * Hierarchical AllReduce: ReduceScatter inside each node (a ring of G GPUs,
 * G-1 steps of S/G), an AllReduce of each S/G shard between the M nodes (a
 * ring of M, 2(M-1) steps of S/(G M), with all G shards sharing the NIC), and
 * an AllGather inside each node (G-1 steps of S/G).
 */
export function hierTime(bytes: number, hw: Hardware = HW): Timing {
  const g = PER_NODE;
  const m = GPUS / PER_NODE;
  const intraSteps = 2 * (g - 1);
  const interSteps = 2 * (m - 1);
  const latency = hw.base + intraSteps * hw.alphaNv + interSteps * hw.alphaNet;
  const bandwidth = intraSteps * us(bytes / g, hw.bwNv) + interSteps * us((g * bytes) / (g * m), hw.bwNet);
  return { total: latency + bandwidth, latency, bandwidth };
}

/** Ranks of node A then node B: a ring that crosses the NIC link once each way. */
export const NODE_AWARE = [0, 2, 4, 6, 1, 3, 5, 7];
/** Rank order 0 to 7: with round-robin placement, every hop crosses the NIC link. */
export const RANK_ORDER = [0, 1, 2, 3, 4, 5, 6, 7];

export type Algo = "ring" | "best" | "tree" | "hier";

export function times(order: number[] | null, bytes: number, hw: Hardware = HW): Record<Algo, number | null> {
  return {
    ring: order && isRing(order) ? ringTime(order, bytes, hw).total : null,
    best: ringTime(NODE_AWARE, bytes, hw).total,
    tree: treeTime(bytes, hw).total,
    hier: hierTime(bytes, hw).total,
  };
}

/** The ideal ring's bandwidth term, 2(N-1)/N S / B over the slowest link it must cross. */
export const idealRingBandwidth = (bytes: number, hw: Hardware = HW): number => ((2 * (GPUS - 1)) / GPUS) * us(bytes, Math.min(hw.bwNv, hw.bwNet));
