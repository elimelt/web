// The DDP overlap replay, free of the DOM. replay.json holds one recorded
// training step per bucket size (rank 0 of 4 gloo processes on a CPU VM),
// written by content/ml/training-systems/distributed/data-parallelism/summarize.py:
// the time each parameter's gradient was accumulated, each bucket's
// parameters and the launch and completion of its AllReduce, all in
// milliseconds from the start of loss.backward().

import data from "./replay.json";

export const KEYS = ["default", "default-last", "0.25", "1", "5", "25", "100"] as const;
export type Key = (typeof KEYS)[number];

export const LABELS: Record<Key, string> = {
  default: "default",
  "default-last": "default, small last",
  "0.25": "0.25 MiB",
  "1": "1 MiB",
  "5": "5 MiB",
  "25": "25 MiB",
  "100": "100 MiB",
};

/** bucket_cap_mb as passed, and the size limits reducer.cpp applies when it rebuilds buckets. */
export const CAP_TEXT: Record<Key, string> = {
  default: "bucket_cap_mb=None: first bucket 1 MiB, then 25 MiB",
  "default-last": "bucket_cap_mb=None with DDP_SET_LAST_BUCKET_CAP=1: the 1 MiB limit applies to the last bucket",
  "0.25": "bucket_cap_mb=0.25",
  "1": "bucket_cap_mb=1",
  "5": "bucket_cap_mb=5",
  "25": "bucket_cap_mb=25 (given explicitly, so the first bucket is 25 MiB too)",
  "100": "bucket_cap_mb=100: one bucket",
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
  env: { torch: string; python: string; tokens_per_rank: number };
}

export const REPLAY = data as unknown as Replay;
const MiB = 1024 * 1024;

export interface ComputeSeg {
  param: number;
  name: string;
  start: number;
  end: number;
  bucket: number;
}

export interface CommBar {
  bucket: number;
  launch: number;
  finish: number;
  mib: number;
  params: number;
  row: number;
}

export interface Lanes {
  key: Key;
  compute: ComputeSeg[];
  comm: CommBar[];
  rows: number;
  firstReady: number;
  lastReady: number;
  bwdEnd: number;
  exposed: number;
  stepEnd: number;
  forward: number;
}

export function keyOf(x: unknown): Key {
  return (KEYS as readonly string[]).includes(String(x)) ? (String(x) as Key) : "default";
}

/** The model's layer for a parameter name: "block 12" for blocks.11.*, "head" otherwise. */
export function layerOf(name: string): string {
  const m = /^blocks\.(\d+)\./.exec(name);
  return m ? `block ${Number(m[1]) + 1}` : "head";
}

/** Greedy interval packing: each interval goes to the first row free at its start. */
export function assignRows(iv: { start: number; end: number }[]): number[] {
  const ends: number[] = [];
  return iv.map(({ start, end }) => {
    let r = ends.findIndex((e) => e <= start + 1e-9);
    if (r < 0) {
      r = ends.length;
      ends.push(end);
    } else ends[r] = end;
    return r;
  });
}

export function lanes(key: Key, replay: Replay = REPLAY): Lanes {
  const c = replay.configs[key];
  const bucketOf = new Map<number, number>();
  c.buckets.forEach((b, i) => b.params.forEach((p) => bucketOf.set(p, i)));
  const order = c.ready.map((t, i) => [t, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const compute: ComputeSeg[] = order.map(([t, i], k) => ({
    param: i,
    name: replay.names[i],
    start: k ? order[k - 1][0] : 0,
    end: t,
    bucket: bucketOf.get(i) ?? -1,
  }));
  const rows = assignRows(c.buckets.map((b) => ({ start: b.launch, end: b.finish })));
  const comm: CommBar[] = c.buckets.map((b, i) => ({
    bucket: i,
    launch: b.launch,
    finish: b.finish,
    mib: b.params.reduce((s, p) => s + replay.bytes[p], 0) / MiB,
    params: b.params.length,
    row: rows[i],
  }));
  const lastReady = order[order.length - 1][0];
  return {
    key,
    compute,
    comm,
    rows: Math.max(1, ...rows.map((r) => r + 1)),
    firstReady: order[0][0],
    lastReady,
    bwdEnd: c.bwd_end,
    exposed: c.bwd_end - lastReady,
    stepEnd: c.step_end,
    forward: c.forward_ms,
  };
}

/** One time axis for every configuration, so they can be compared. */
export function horizon(replay: Replay = REPLAY): number {
  return Math.max(...KEYS.map((k) => replay.configs[k].bwd_end));
}
