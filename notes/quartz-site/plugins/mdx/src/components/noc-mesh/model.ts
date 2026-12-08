// Cycle-level simulation of a k x k mesh network-on-chip, free of the DOM.
//
// Routers are input-queued with V virtual channels per input port and
// credit-based, wormhole flow control: a packet's head flit acquires a
// downstream virtual channel (VC allocation) and every flit then needs a
// credit, one free slot in that VC's buffer, to cross a link (switch
// allocation). Routing is dimension-order (XY): a packet first moves along
// its row to the destination column, then along the column.
//
// Timing, in cycles. A flit that wins switch allocation in cycle t is in the
// next router's input buffer at the start of cycle t + 1, so a hop (router
// plus link) costs one cycle. A buffer slot freed in cycle t is credited
// upstream for cycle t + 1, so the credit round trip is 2 cycles. VC and
// switch allocation for a head flit happen in the same cycle. Each node
// ejects at most one flit per cycle.
//
// Allocators. VC allocation: for each output port, the waiting head flits are
// served round-robin over input VCs, each taking the lowest-numbered free VC
// of that port. Switch allocation is separable, input-first: each input port
// picks one of its ready VCs round-robin, then each output port grants one of
// the input ports that picked it, round-robin. A downstream VC is released
// when the tail flit leaves through the switch.
//
// Traffic. Each injecting node generates packets of L flits as a Bernoulli
// process with probability rate / L per cycle (rate in flits/node/cycle),
// into an unbounded source queue that feeds the node's injection port.
//   uniform    destination uniform over the other k^2 - 1 nodes
//   transpose  (x, y) -> (y, x); the k diagonal nodes do not inject
//   hotspot    a fraction h of packets go to node 0, the corner tile (0, 0),
//              the rest uniform over the other nodes; node 0 sends uniformly
// Latency runs from a packet's generation to the cycle its tail is ejected,
// averaged over the packets ejected in the measurement window.

import { mulberry32 } from "../../shared/random";

export type Pattern = "uniform" | "transpose" | "hotspot";
export const PATTERNS: Pattern[] = ["uniform", "transpose", "hotspot"];

export interface Config {
  k: number;
  vcs: number;
  /** Flits of buffer per VC at each network input port. */
  depth: number;
  /** Flits per packet. */
  len: number;
  pattern: Pattern;
  /** Hotspot fraction. */
  h: number;
  /** Offered load, flits per injecting node per cycle. */
  rate: number;
  warmup: number;
  measure: number;
  seed: number;
  /**
   * Experiment only: drop the one-flit-per-input-port limit, so each output
   * grants any ready input VC round-robin and an input port may send flits
   * from several VCs in one cycle (input speedup).
   */
  speedup?: boolean;
}

/** 8 flits of storage per input port, split into 1, 2 or 4 VCs. */
export const STORAGE = 8;
export const DEFAULTS: Config = { k: 4, vcs: 2, depth: 4, len: 4, pattern: "uniform", h: 0.2, rate: 0.3, warmup: 1000, measure: 4000, seed: 1 };
export const withVcs = (c: Config, vcs: number): Config => ({ ...c, vcs, depth: STORAGE / vcs });

// Ports: 0 = east (+x), 1 = west (-x), 2 = south (+y), 3 = north (-y), 4 = local.
export const EAST = 0;
export const WEST = 1;
export const SOUTH = 2;
export const NORTH = 3;
export const LOCAL = 4;
const OPP = [WEST, EAST, NORTH, SOUTH];

export const xyOf = (k: number, n: number): [number, number] => [n % k, Math.floor(n / k)];
export const nodeAt = (k: number, x: number, y: number): number => y * k + x;

/** Next output port under XY routing, LOCAL at the destination. */
export function route(k: number, cur: number, dst: number): number {
  const cx = cur % k;
  const dx = dst % k;
  if (dx > cx) return EAST;
  if (dx < cx) return WEST;
  const cy = Math.floor(cur / k);
  const dy = Math.floor(dst / k);
  if (dy > cy) return SOUTH;
  if (dy < cy) return NORTH;
  return LOCAL;
}

export function neighbor(k: number, n: number, port: number): number {
  const [x, y] = xyOf(k, n);
  if (port === EAST) return x < k - 1 ? n + 1 : -1;
  if (port === WEST) return x > 0 ? n - 1 : -1;
  if (port === SOUTH) return y < k - 1 ? n + k : -1;
  if (port === NORTH) return y > 0 ? n - k : -1;
  return -1;
}

export const injects = (k: number, pattern: Pattern, n: number): boolean => {
  if (pattern !== "transpose") return true;
  const [x, y] = xyOf(k, n);
  return x !== y;
};

/**
 * The traffic matrix: w[s][d] is the fraction of node s's packets sent to d
 * (zero rows for nodes that do not inject).
 */
export function trafficMatrix(k: number, pattern: Pattern, h: number): number[][] {
  const N = k * k;
  const w = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  for (let s = 0; s < N; s++) {
    if (!injects(k, pattern, s)) continue;
    if (pattern === "transpose") {
      const [x, y] = xyOf(k, s);
      w[s][nodeAt(k, y, x)] = 1;
      continue;
    }
    const hot = pattern === "hotspot" && s !== 0 ? h : 0;
    for (let d = 0; d < N; d++) if (d !== s) w[s][d] = (1 - hot) / (N - 1);
    if (hot) w[s][0] += hot;
  }
  return w;
}

export interface Result {
  cfg: Config;
  /** Flits generated per injecting node per cycle in the measurement window. */
  offered: number;
  /** Flits ejected per injecting node per cycle in the measurement window. */
  accepted: number;
  /** Mean latency, cycles, of the packets ejected in the window. */
  latency: number;
  packets: number;
  /** Flits per cycle on each directed link, indexed node * 4 + port. */
  link: Float64Array;
  /** Flits per cycle ejected at each node. */
  eject: Float64Array;
  /** Packets left in source queues at the end, per injecting node. */
  backlog: number;
  /** The lowest ratio, over injecting nodes, of flits delivered to flits generated in the window. */
  worst: number;
}

export function simulate(cfg: Config): Result {
  const { k, vcs: V, depth, len: L, pattern, h } = cfg;
  const N = k * k;
  const rand = mulberry32(cfg.seed);
  const P = 5;
  const NV = N * P * V; // input VCs, indexed ((node * P) + port) * V + vc
  const cap = Math.max(depth, L);
  // Ring buffers of flits: packet id and flit index.
  const bufPkt = new Int32Array(NV * cap);
  const bufIdx = new Int16Array(NV * cap);
  const head = new Int32Array(NV);
  const count = new Int32Array(NV);
  const outPort = new Int8Array(NV).fill(-1); // route of the packet at the front
  const outVc = new Int8Array(NV).fill(-1); // downstream VC it holds
  // Output side: credits and ownership of each downstream VC, indexed ((node * 4) + port) * V + vc.
  const credit = new Int32Array(N * 4 * V).fill(depth);
  const owned = new Uint8Array(N * 4 * V);
  const rrVa = new Int32Array(N * P); // per output port (incl. local eject, unused)
  const rrIn = new Int32Array(N * P);
  const rrOut = new Int32Array(N * P);
  // Packets.
  const pDst: number[] = [];
  const pBirth: number[] = [];
  const srcQ: number[][] = Array.from({ length: N }, () => []);
  const srcHead = new Int32Array(N);
  const injecting: number[] = [];
  for (let n = 0; n < N; n++) if (injects(k, pattern, n)) injecting.push(n);
  const nbr = new Int32Array(N * 4);
  for (let n = 0; n < N; n++) for (let p = 0; p < 4; p++) nbr[n * 4 + p] = neighbor(k, n, p);

  const pSrc: number[] = [];
  const genBy = new Float64Array(N);
  const gotBy = new Float64Array(N);
  const linkCount = new Float64Array(N * 4);
  const ejectCount = new Float64Array(N);
  let latSum = 0;
  let latN = 0;
  let generated = 0;
  let ejectedFlits = 0;
  const total = cfg.warmup + cfg.measure;
  const pGen = cfg.rate / L;

  // Per-cycle scratch: the VC each input port requests, and its output.
  const reqVc = new Int32Array(N * P);
  const reqOut = new Int32Array(N * P);
  const moves: number[] = []; // triples: input VC, output port, downstream VC

  const pickDst = (s: number): number => {
    if (pattern === "transpose") {
      const [x, y] = xyOf(k, s);
      return nodeAt(k, y, x);
    }
    if (pattern === "hotspot" && s !== 0 && rand() < h) return 0;
    let d = Math.floor(rand() * (N - 1));
    if (d >= s) d++;
    return d;
  };

  const push = (vc: number, pkt: number, idx: number) => {
    const slot = vc * cap + ((head[vc] + count[vc]) % cap);
    bufPkt[slot] = pkt;
    bufIdx[slot] = idx;
    count[vc]++;
  };

  for (let t = 0; t < total; t++) {
    const measuring = t >= cfg.warmup;
    // 1. Generation.
    for (const s of injecting) {
      if (rand() < pGen) {
        pDst.push(pickDst(s));
        pBirth.push(t);
        pSrc.push(s);
        srcQ[s].push(pDst.length - 1);
        if (measuring) {
          generated += L;
          genBy[s] += L;
        }
      }
    }
    // 2. Source queue -> an empty injection VC, one whole packet per VC.
    for (const s of injecting) {
      const q = srcQ[s];
      for (let v = 0; v < V && srcHead[s] < q.length; v++) {
        const vc = (s * P + LOCAL) * V + v;
        if (count[vc] === 0) {
          const pkt = q[srcHead[s]++];
          for (let i = 0; i < L; i++) push(vc, pkt, i);
        }
      }
      if (srcHead[s] > 4096) {
        q.splice(0, srcHead[s]);
        srcHead[s] = 0;
      }
    }
    moves.length = 0;
    for (let n = 0; n < N; n++) {
      // 3a. Route computation for head flits at the front of each VC.
      for (let p = 0; p < P; p++) {
        for (let v = 0; v < V; v++) {
          const vc = (n * P + p) * V + v;
          if (count[vc] === 0 || outPort[vc] >= 0) continue;
          const slot = vc * cap + head[vc];
          if (bufIdx[slot] !== 0) continue; // only a head flit routes
          outPort[vc] = route(k, n, pDst[bufPkt[slot]]);
        }
      }
      // 3b. VC allocation, per output port, round-robin over input VCs.
      for (let o = 0; o < 4; o++) {
        const nv = P * V;
        const start = rrVa[n * P + o];
        for (let i = 0; i < nv; i++) {
          const j = (start + i) % nv;
          const vc = n * nv + j;
          if (outPort[vc] !== o || outVc[vc] >= 0 || count[vc] === 0) continue;
          let free = -1;
          for (let w = 0; w < V; w++) {
            if (!owned[(n * 4 + o) * V + w]) {
              free = w;
              break;
            }
          }
          if (free < 0) break;
          owned[(n * 4 + o) * V + free] = 1;
          outVc[vc] = free;
          rrVa[n * P + o] = (j + 1) % nv;
        }
      }
      if (cfg.speedup) {
        const nv = P * V;
        for (let o = 0; o < P; o++) {
          const start = rrOut[n * P + o];
          for (let i = 0; i < nv; i++) {
            const j = (start + i) % nv;
            const vc = n * nv + j;
            if (count[vc] === 0 || outPort[vc] !== o) continue;
            if (o !== LOCAL && (outVc[vc] < 0 || credit[(n * 4 + o) * V + outVc[vc]] <= 0)) continue;
            moves.push(vc, o, o === LOCAL ? -1 : outVc[vc]);
            rrOut[n * P + o] = (j + 1) % nv;
            break;
          }
        }
        continue;
      }
      // 3c. Switch allocation, input stage.
      for (let p = 0; p < P; p++) {
        reqVc[n * P + p] = -1;
        const start = rrIn[n * P + p];
        for (let i = 0; i < V; i++) {
          const v = (start + i) % V;
          const vc = (n * P + p) * V + v;
          if (count[vc] === 0) continue;
          const o = outPort[vc];
          if (o < 0) continue;
          if (o !== LOCAL && (outVc[vc] < 0 || credit[(n * 4 + o) * V + outVc[vc]] <= 0)) continue;
          reqVc[n * P + p] = v;
          reqOut[n * P + p] = o;
          break;
        }
      }
      // 3d. Switch allocation, output stage.
      for (let o = 0; o < P; o++) {
        const start = rrOut[n * P + o];
        for (let i = 0; i < P; i++) {
          const p = (start + i) % P;
          if (reqVc[n * P + p] < 0 || reqOut[n * P + p] !== o) continue;
          const v = reqVc[n * P + p];
          const vc = (n * P + p) * V + v;
          moves.push(vc, o, o === LOCAL ? -1 : outVc[vc]);
          rrOut[n * P + o] = (p + 1) % P;
          rrIn[n * P + p] = (v + 1) % V;
          break;
        }
      }
    }
    // 4. Switch and link traversal.
    for (let m = 0; m < moves.length; m += 3) {
      const vc = moves[m];
      const o = moves[m + 1];
      const w = moves[m + 2];
      const n = Math.floor(vc / (P * V));
      const p = Math.floor(vc / V) % P;
      const slot = vc * cap + head[vc];
      const pkt = bufPkt[slot];
      const idx = bufIdx[slot];
      head[vc] = (head[vc] + 1) % cap;
      count[vc]--;
      // Credit the upstream router for the freed slot (network ports only).
      if (p !== LOCAL) credit[(nbr[n * 4 + p] * 4 + OPP[p]) * V + (vc % V)]++;
      const tail = idx === L - 1;
      if (o === LOCAL) {
        if (measuring) {
          ejectedFlits++;
          ejectCount[n]++;
          gotBy[pSrc[pkt]]++;
          if (tail) {
            latSum += t - pBirth[pkt];
            latN++;
          }
        }
      } else {
        const d = nbr[n * 4 + o];
        credit[(n * 4 + o) * V + w]--;
        push((d * P + OPP[o]) * V + w, pkt, idx);
        if (measuring) linkCount[n * 4 + o]++;
        if (tail) owned[(n * 4 + o) * V + w] = 0;
      }
      if (tail) {
        outPort[vc] = -1;
        outVc[vc] = -1;
      }
    }
  }
  const M = cfg.measure;
  const ni = injecting.length;
  let backlog = 0;
  let worst = Infinity;
  for (const s of injecting) {
    backlog += srcQ[s].length - srcHead[s];
    worst = Math.min(worst, genBy[s] ? gotBy[s] / genBy[s] : 1);
  }
  return {
    cfg,
    offered: generated / (M * ni),
    accepted: ejectedFlits / (M * ni),
    latency: latN ? latSum / latN : Infinity,
    packets: latN,
    link: linkCount.map((c) => c / M),
    eject: ejectCount.map((c) => c / M),
    backlog: backlog / ni,
    worst,
  };
}

export interface Bound {
  /** Mean XY hop count, weighted by the traffic matrix. */
  hops: number;
  /** Zero-load latency in this model: hops + L - 1. */
  t0: number;
  /** Load (flits/cycle) on each directed link and ejection channel per unit offered load. */
  link: Float64Array;
  eject: Float64Array;
  /** The busiest channel's load per unit offered load. */
  gammaMax: number;
  /** Channel-load bound on throughput, flits per injecting node per cycle (capped at 1 by injection). */
  bound: number;
  /** Which channel sets the bound: "link n*4+port", "eject n" or "inject". */
  bottleneck: string;
}

/** Closed-form zero-load latency and channel-load bound by enumerating every flow's XY route. */
export function bounds(k: number, pattern: Pattern, h: number, len: number): Bound {
  const N = k * k;
  const w = trafficMatrix(k, pattern, h);
  const link = new Float64Array(N * 4);
  const eject = new Float64Array(N);
  let hops = 0;
  let ni = 0;
  for (let s = 0; s < N; s++) {
    if (!injects(k, pattern, s)) continue;
    ni++;
    for (let d = 0; d < N; d++) {
      const f = w[s][d];
      if (!f) continue;
      let cur = s;
      let o: number;
      while ((o = route(k, cur, d)) !== LOCAL) {
        link[cur * 4 + o] += f;
        hops += f;
        cur = neighbor(k, cur, o);
      }
      eject[d] += f;
    }
  }
  hops /= ni;
  let gammaMax = 1; // the injection channel carries the offered load itself
  let bottleneck = "inject";
  link.forEach((g, i) => {
    if (g > gammaMax + 1e-12) {
      gammaMax = g;
      bottleneck = `link ${i}`;
    }
  });
  eject.forEach((g, i) => {
    if (g > gammaMax + 1e-12) {
      gammaMax = g;
      bottleneck = `eject ${i}`;
    }
  });
  return { hops, t0: hops + len - 1, link, eject, gammaMax, bound: 1 / gammaMax, bottleneck };
}
