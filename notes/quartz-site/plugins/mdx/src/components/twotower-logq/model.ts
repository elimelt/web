// Recall by item popularity for recorded two-tower training runs, free of the DOM.
//
// The data file holds 21 runs (full softmax, and in-batch softmax at three batch
// sizes with and without the logQ correction, three seeds each) of a numpy
// two-tower model trained on goodbooks-10k. For each of the 5,997 evaluation users
// and each run it records a 2-bit code for where the user's held-out book ranked
// among all books the user had not rated: 0 = top 10, 1 = top 50, 2 = top 200,
// 3 = lower. Each user's held-out book falls in one popularity bucket (head, torso,
// tail: the most popular books holding the first third of training positives, the
// next third, the rest). Recall@K for a bucket is the share of that bucket's users
// whose code is at most the index of K. Per run and K the file also holds how many
// of all users' top-K slots went to head, torso and tail books.

export interface RawRun {
  code: string;
  slots: number[][];
}

export interface RawData {
  users: number;
  ks: number[];
  configs: string[];
  seeds: number[];
  heldBucket: string;
  bucketBooks: number[];
  runs: Record<string, RawRun>;
}

export interface Run {
  code: Uint8Array;
  slots: number[][];
}

export interface TwoTowerData {
  users: number;
  ks: number[];
  seeds: number[];
  /** held[u] = popularity bucket of user u's held-out book */
  held: Uint8Array;
  /** number of users whose held-out book is in each bucket */
  heldCount: number[];
  bucketBooks: number[];
  runs: Map<string, Run>;
}

export type Loss = "full" | "inbatch" | "logq";

export interface Settings {
  loss: Loss;
  batch: number;
  /** index into ks */
  k: number;
}

export const BATCHES = [64, 256, 1024];
export const BUCKETS = ["Head", "Torso", "Tail"];
export const DEFAULTS: Settings = { loss: "inbatch", batch: 256, k: 1 };

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Unpacks four 2-bit values per byte, low bits first. */
export function unpack2(b64: string, n: number): Uint8Array {
  const b = bytes(b64);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (b[i >> 2] >> ((i & 3) * 2)) & 3;
  return out;
}

export function decode(raw: RawData): TwoTowerData {
  const held = unpack2(raw.heldBucket, raw.users);
  const heldCount = [0, 0, 0];
  for (const h of held) heldCount[h]++;
  const runs = new Map<string, Run>();
  for (const [key, r] of Object.entries(raw.runs)) runs.set(key, { code: unpack2(r.code, raw.users), slots: r.slots });
  return { users: raw.users, ks: raw.ks, seeds: raw.seeds, held, heldCount, bucketBooks: raw.bucketBooks, runs };
}

/** The run name of a setting, without the seed. */
export function configName(s: Pick<Settings, "loss" | "batch">): string {
  if (s.loss === "full") return "full";
  return `inb${s.batch}${s.loss === "logq" ? "-logq" : ""}`;
}

export interface RunStats {
  /** recall@K for head, torso, tail, all users */
  recall: number[];
  /** share of top-K slots on head, torso, tail books */
  share: number[];
}

export function runStats(d: TwoTowerData, key: string, k: number): RunStats {
  const run = d.runs.get(key);
  if (!run) throw new Error(`no run ${key}`);
  const hit = [0, 0, 0];
  for (let u = 0; u < d.users; u++) if (run.code[u] <= k) hit[d.held[u]]++;
  const all = hit[0] + hit[1] + hit[2];
  const recall = [hit[0] / d.heldCount[0], hit[1] / d.heldCount[1], hit[2] / d.heldCount[2], all / d.users];
  const slots = run.slots[k];
  const tot = slots[0] + slots[1] + slots[2];
  return { recall, share: slots.map((v) => v / tot) };
}

export interface Spread {
  mean: number[];
  min: number[];
  max: number[];
}

export interface ConfigStats {
  recall: Spread;
  share: Spread;
}

function spread(rows: number[][]): Spread {
  const n = rows[0].length;
  const mean = new Array<number>(n).fill(0);
  const min = new Array<number>(n).fill(Infinity);
  const max = new Array<number>(n).fill(-Infinity);
  for (const r of rows)
    for (let j = 0; j < n; j++) {
      mean[j] += r[j] / rows.length;
      min[j] = Math.min(min[j], r[j]);
      max[j] = Math.max(max[j], r[j]);
    }
  return { mean, min, max };
}

/** Mean, min and max over the seeds of one configuration. */
export function configStats(d: TwoTowerData, s: Pick<Settings, "loss" | "batch">, k: number): ConfigStats {
  const name = configName(s);
  const per = d.seeds.map((seed) => runStats(d, `${name}-s${seed}`, k));
  return { recall: spread(per.map((p) => p.recall)), share: spread(per.map((p) => p.share)) };
}

/** Share of evaluation users whose held-out book is in each bucket. */
export function heldShare(d: TwoTowerData): number[] {
  return d.heldCount.map((c) => c / d.users);
}

/** The recall axis top for cutoff index k: the largest recall of any run, rounded up. */
export function recallTop(d: TwoTowerData, k: number): number {
  let m = 0;
  for (const key of d.runs.keys()) for (const v of runStats(d, key, k).recall) m = Math.max(m, v);
  for (const t of [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]) if (t >= m - 1e-12) return t;
  return 1;
}
