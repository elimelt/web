// The DDP bucket cutter, free of the DOM. The reader cuts the 76 gradient
// tensors of the 12-block MLP stack, taken in the order their gradients became
// ready in the recorded backward pass, into buckets. The model then replays
// the reducer's launch rule and a one-at-a-time AllReduce queue whose message
// time is the alpha-beta fit of the isolated gloo sweep:
//
//   bucket k is ready when its last gradient is ready;
//   launch_k  = max(ready_k, launch_{k-1})          (strict index order)
//   start_k   = max(launch_k, finish_{k-1})          (one AllReduce at a time)
//   finish_k  = start_k + alpha + bytes_k / beta
//   exposed   = finish_last - (time of the last gradient)
//
// replay.json (written by content/ml/training-systems/distributed/
// data-parallelism/summarize.py) holds one recorded step per bucket_cap_mb:
// every gradient's ready time and every bucket's launch and completion, in
// milliseconds from the start of loss.backward(), rank 0 of 4 gloo processes.

import data from "./replay.json";
import timing from "../../../../../../content/ml/training-systems/distributed/data-parallelism/results-timing.json";

export const KEYS = ["default", "default-last", "0.25", "1", "5", "25", "100"] as const;
export type Key = (typeof KEYS)[number];

export const LABELS: Record<Key, string> = {
  default: "None",
  "default-last": "None, small last",
  "0.25": "0.25",
  "1": "1",
  "5": "5",
  "25": "25",
  "100": "100",
};

export interface Stat {
  mean: number;
  min: number;
  max: number;
}

export interface Recorded {
  forward_ms: number;
  bwd_end: number;
  step_end: number;
  ready: number[];
  first_iteration_ready_order: number[];
  buckets: { params: number[]; launch: number; finish: number }[];
  summary: { step: Stat; backward: Stat; exposed: Stat; buckets: number };
}

export interface Replay {
  configs: Record<Key, Recorded>;
  names: string[];
  bytes: number[];
  local_backward_ms: Stat;
  comm_only_ms: Stat;
}

export const REPLAY = data as unknown as Replay;
export const MiB = 1024 * 1024;

/** The isolated AllReduce sweep's fit: alpha in ms, beta in bytes per ms. */
export const ALPHA_MS: number = (timing as any).alpha_beta_fit.alpha_ms;
export const BETA_BPMS: number = (timing as any).alpha_beta_fit.bandwidth_GBps * 1e6;
/** Results-timing's per-configuration means, for the measured exposure. */
export const MEASURED: Record<Key, { exposed: Stat; first_launch: Stat }> = (timing as any).configs;

/** Tensors in the order their gradients become ready (the reducer's rebuild order). */
export const ORDER: number[] = REPLAY.configs.default.first_iteration_ready_order;
export const N = ORDER.length;
/** Byte size of the tensor at each position of ORDER. */
export const SIZES: number[] = ORDER.map((p) => REPLAY.bytes[p]);
export const NAMES: string[] = ORDER.map((p) => REPLAY.names[p]);
/**
 * The model's gradient timeline: the 100 MiB run, whose single bucket is
 * launched only after the last gradient, so no communication overlaps its
 * backward pass. Ready time of the tensor at each position of ORDER.
 */
export const TIMELINE_KEY: Key = "100";
export const READY: number[] = ORDER.map((p) => REPLAY.configs[TIMELINE_KEY].ready[p]);

/** A cut is a set of seams: seam i lies between positions i and i + 1 (0 <= i < N - 1). */
export type Cut = boolean[];

export const emptyCut = (): Cut => new Array(N - 1).fill(false);

/** Bucket ranges [start, end) in positions of ORDER. */
export function buckets(cut: Cut): [number, number][] {
  const out: [number, number][] = [];
  const n = cut.length + 1;
  let s = 0;
  for (let i = 0; i < n - 1; i++) {
    if (cut[i]) {
      out.push([s, i + 1]);
      s = i + 1;
    }
  }
  out.push([s, n]);
  return out;
}

export function cutFromBuckets(groups: number[][]): Cut {
  // groups hold tensor indices (as in replay.json); they must be contiguous in ORDER.
  const pos = new Map(ORDER.map((p, i) => [p, i] as const));
  const cut = emptyCut();
  let seen = 0;
  for (const g of groups) {
    const ps = g.map((p) => pos.get(p)!).sort((a, b) => a - b);
    if (ps[0] !== seen || ps[ps.length - 1] !== seen + ps.length - 1) throw new Error("bucket is not contiguous in ready order");
    seen += ps.length;
    if (seen < N) cut[seen - 1] = true;
  }
  return cut;
}

/**
 * compute_bucket_assignment_by_size from reducer.cpp, as rebuild_buckets()
 * applies it after the first iteration: walk the tensors in ready order,
 * append each to the open bucket, and close the bucket once its size reaches
 * the current limit; the limits advance and the last one repeats.
 */
export function reducerRule(order: number[], bytes: number[], limits: number[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  let size = 0;
  let li = 0;
  for (const i of order) {
    cur.push(i);
    size += bytes[i];
    if (size >= limits[li]) {
      out.push(cur);
      cur = [];
      size = 0;
      li = Math.min(li + 1, limits.length - 1);
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** The layout DDP builds for each recorded bucket_cap_mb setting. */
export function ddpLayout(key: Key): number[][] {
  const bytes = REPLAY.bytes;
  if (key === "default") return reducerRule(ORDER, bytes, [MiB, 25 * MiB]);
  if (key === "default-last") return reducerRule([...ORDER].reverse(), bytes, [MiB, 25 * MiB]).reverse().map((b) => [...b].reverse());
  const cap = Number(key) * MiB;
  return reducerRule(ORDER, bytes, [cap, cap]);
}

export const ddpCut = (key: Key): Cut => cutFromBuckets(ddpLayout(key));

/** The recorded configuration whose layout equals this cut, if any. */
export function matchRecorded(cut: Cut): Key | null {
  for (const k of KEYS) {
    const c = ddpCut(k);
    if (c.every((v, i) => v === cut[i])) return k;
  }
  return null;
}

export interface Bucket {
  index: number;
  start: number;
  end: number;
  bytes: number;
  ready: number;
  launch: number;
  begin: number;
  finish: number;
}

export interface Result {
  buckets: Bucket[];
  lastReady: number;
  firstLaunch: number;
  finish: number;
  exposed: number;
  /** alpha + bytes_last / beta: no cut can expose less than the last bucket's own time. */
  floor: number;
  launches: number;
}

export interface Params {
  ready: number[];
  sizes: number[];
  alpha: number;
  beta: number;
}

export const DEFAULT_PARAMS: Params = { ready: READY, sizes: SIZES, alpha: ALPHA_MS, beta: BETA_BPMS };

/** Launch times only (the reducer's index-order rule), for any timeline. */
export function launches(cut: Cut, ready: number[]): number[] {
  let prev = -Infinity;
  return buckets(cut).map(([s, e]) => {
    let r = -Infinity;
    for (let i = s; i < e; i++) r = Math.max(r, ready[i]);
    prev = Math.max(prev, r);
    return prev;
  });
}

export function simulate(cut: Cut, p: Params = DEFAULT_PARAMS): Result {
  const bs = buckets(cut);
  const launch = launches(cut, p.ready);
  let free = -Infinity;
  const out: Bucket[] = bs.map(([s, e], index) => {
    let bytes = 0;
    let ready = -Infinity;
    for (let i = s; i < e; i++) {
      bytes += p.sizes[i];
      ready = Math.max(ready, p.ready[i]);
    }
    const begin = Math.max(launch[index], free);
    const finish = begin + p.alpha + bytes / p.beta;
    free = finish;
    return { index, start: s, end: e, bytes, ready, launch: launch[index], begin, finish };
  });
  const lastReady = Math.max(...p.ready);
  const last = out[out.length - 1];
  return {
    buckets: out,
    lastReady,
    firstLaunch: out[0].launch,
    finish: last.finish,
    exposed: last.finish - lastReady,
    floor: p.alpha + last.bytes / p.beta,
    launches: out.length,
  };
}

/** Least-squares fit of t = alpha + bytes / beta over the sweep's medians in its fit range. */
export function fitAlphaBeta(): { alpha: number; beta: number } {
  const sweep: { bytes: number; median_ms: number }[] = (timing as any).allreduce_sweep;
  const [lo, hi] = (timing as any).alpha_beta_fit.fit_range_bytes as [number, number];
  const pts = sweep.filter((s) => s.bytes >= lo && s.bytes <= hi);
  const n = pts.length;
  const mx = pts.reduce((a, s) => a + s.bytes, 0) / n;
  const my = pts.reduce((a, s) => a + s.median_ms, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const s of pts) {
    sxy += (s.bytes - mx) * (s.median_ms - my);
    sxx += (s.bytes - mx) ** 2;
  }
  const slope = sxy / sxx;
  return { alpha: my - slope * mx, beta: 1 / slope };
}

/** Rows of the wrapped ribbon: the output head and final norm, then one row per block in backward order. */
export interface Row {
  label: string;
  start: number;
  end: number;
}

export function rows(): Row[] {
  const out: Row[] = [];
  let s = 0;
  const blockOf = (name: string) => (name.startsWith("blocks.") ? name.split(".")[1] : "head");
  for (let i = 1; i <= N; i++) {
    if (i === N || blockOf(NAMES[i]) !== blockOf(NAMES[s])) {
      const b = blockOf(NAMES[s]);
      out.push({ label: b === "head" ? "head, ln_f" : `block ${b}`, start: s, end: i });
      s = i;
    }
  }
  return out;
}
