// Skew in a reduce-side join of all 336,776 flights with the airlines table on
// carrier code. A plan says which reducers each carrier's records go to: one
// reducer under Hadoop's default HashPartitioner, or several when the key is
// split, as Pig's skewed join does (the flights dealt in turn, the airline row
// copied to each). The reducer loads follow from the carrier counts; the
// slowest reduce task comes from the measured jobs when the plan is one of
// them, and is otherwise estimated from those jobs' tasks. The counts and the
// measured tasks come from the harness beside the note
// (ch10-batch-processing-experiments); the tests check them against its raw
// results and its Python partitioner.

import figureJson from "../../../../../../content/systems/databases/derived-data/ch10-batch-processing-experiments/figure.json";
import skewJson from "../../../../../../content/systems/databases/derived-data/ch10-batch-processing-experiments/figure-skew.json";

interface Job {
  name: string;
  r: number;
  plan: Record<string, [number, number]>;
  runs: number;
  tasks: { records: number; ms: number }[];
  slowest_ms: number;
}

export const HIST = (figureJson as unknown as { carrier_hist: Record<string, number> }).carrier_hist;
export const JOBS = (skewJson as unknown as { jobs: Job[] }).jobs;

/** Carriers by flight count, largest first. */
export const CARRIERS: { key: string; flights: number }[] = Object.entries(HIST)
  .map(([key, flights]) => ({ key, flights }))
  .sort((a, b) => b.flights - a.flights || (a.key < b.key ? -1 : 1));

export const FLIGHTS = CARRIERS.reduce((a, c) => a + c.flights, 0);
export const R_MIN = 2;
export const R_MAX = 8;
export const R_START = 4;
export const clampR = (v: unknown): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(R_MAX, Math.max(R_MIN, n)) : R_START;
};

/** org.apache.hadoop.io.Text.hashCode: h = 31h + b over the UTF-8 bytes (as signed Java bytes), from h = 1. */
export function textHash(key: string): number {
  let h = 1;
  for (const b of new TextEncoder().encode(key)) h = (Math.imul(31, h) + (b > 127 ? b - 256 : b)) | 0;
  return h;
}

/** HashPartitioner.getPartition: (hashCode & Integer.MAX_VALUE) % numReduceTasks. */
export function partition(key: string, r: number): number {
  return (textHash(key) & 0x7fffffff) % r;
}

/** For each carrier, the reducers its records go to, in dealing order. */
export type Plan = Record<string, number[]>;

export function hashPlan(r: number): Plan {
  return Object.fromEntries(CARRIERS.map((c) => [c.key, [partition(c.key, r)]]));
}

/** Largest carrier first, each to the reducer with the smallest load so far (ties to the lowest index). */
export function greedyPlan(r: number): Plan {
  const load = Array.from({ length: r }, () => 0);
  const plan: Plan = {};
  for (const c of CARRIERS) {
    const p = load.indexOf(Math.min(...load));
    plan[c.key] = [p];
    load[p] += c.flights + 1;
  }
  return plan;
}

/**
 * Pig's PartitionSkewedKeys rule, as mr.py runs it with a budget of one mean
 * reduce input: a key needing more than one budget gets ceil(count / budget)
 * consecutive reducers, the ranges assigned in key order and wrapping round.
 * Every other key stays where the HashPartitioner puts it. mr.py estimated the
 * counts from a 1% sample; here they are exact.
 */
export function pigPlan(r: number): Plan {
  const budget = Math.floor(FLIGHTS / r);
  const plan = hashPlan(r);
  let cur = 0;
  for (const key of Object.keys(HIST).sort()) {
    const need = Math.min(Math.ceil(HIST[key] / budget), r);
    if (need <= 1) continue;
    plan[key] = Array.from({ length: need }, (_, i) => (cur + i) % r);
    cur = (cur + need) % r;
  }
  return plan;
}

export const PRESETS = { hash: hashPlan, greedy: greedyPlan, pig: pigPlan };
export type PresetKey = keyof typeof PRESETS;
export const PRESET_LABELS: Record<PresetKey, string> = { hash: "Hash", greedy: "Largest first", pig: "Pig skewed join" };

/** A carrier's flights on each of its reducers: dealt in turn, so the first n mod k get one more. */
export function shares(flights: number, k: number): number[] {
  return Array.from({ length: k }, (_, i) => Math.floor(flights / k) + (i < flights % k ? 1 : 0));
}

/** Records per reducer: each carrier's flights, plus one copy of its airline row on every reducer it uses. */
export function loads(plan: Plan, r: number): number[] {
  const out = Array.from({ length: r }, () => 0);
  for (const c of CARRIERS) {
    const ps = plan[c.key];
    shares(c.flights, ps.length).forEach((n, i) => (out[ps[i]] += n + 1));
  }
  return out;
}

/** Normalizes a plan: every carrier on at least one reducer below r, no repeats. */
export function normalize(plan: Plan, r: number): Plan {
  const out: Plan = {};
  for (const c of CARRIERS) {
    const ps = [...new Set((plan[c.key] ?? []).filter((p) => Number.isInteger(p) && p >= 0 && p < r))];
    out[c.key] = ps.length ? ps : [partition(c.key, r)];
  }
  return out;
}

/** Ticks or unticks reducer p for a carrier; the last reducer of a carrier cannot be unticked. */
export function toggle(plan: Plan, key: string, p: number): Plan {
  const ps = plan[key];
  if (!ps) return plan;
  const next = ps.includes(p) ? ps.filter((x) => x !== p) : [...ps, p];
  if (!next.length) return plan;
  return { ...plan, [key]: next };
}

const samePlan = (a: Plan, b: Plan): boolean => CARRIERS.every((c) => a[c.key].join() === b[c.key].join());

/** The measured job this plan reproduces, if any. */
export function measuredJob(plan: Plan, r: number): Job | undefined {
  return JOBS.find((j) => {
    if (j.r !== r) return false;
    const want = hashPlan(r);
    for (const [k, [start, n]] of Object.entries(j.plan)) want[k] = Array.from({ length: n }, (_, i) => (start + i) % r);
    return samePlan(plan, want);
  });
}

/** Milliseconds per record, a least-squares line through the origin fitted to every measured reduce task. */
export const MS_PER_RECORD = (() => {
  let xy = 0;
  let xx = 0;
  for (const j of JOBS)
    for (const t of j.tasks) {
      xy += t.records * t.ms;
      xx += t.records * t.records;
    }
  return xy / xx;
})();
export const TASKS_FITTED = JOBS.reduce((a, j) => a + j.tasks.length, 0);

export interface Summary {
  loads: number[];
  max: number;
  hot: number;
  mean: number;
  ratio: number;
  slowest: number;
  measured: Job | undefined;
}

export function summarize(plan: Plan, r: number): Summary {
  const l = loads(plan, r);
  const max = Math.max(...l);
  const mean = l.reduce((a, b) => a + b, 0) / r;
  const measured = measuredJob(plan, r);
  return { loads: l, max, hot: l.indexOf(max), mean, ratio: max / mean, slowest: measured ? measured.slowest_ms : MS_PER_RECORD * max, measured };
}

/** The bar scale for r reducers: it grows only when a load exceeds it, so bars rarely rescale. */
export function scale(r: number, current: number): number {
  return Math.max(Math.max(...loads(hashPlan(r), r)), (2 * FLIGHTS) / r, current);
}

/** Encodes a plan for a data attribute: "UA:1 B6:0.1 ...". */
export const encode = (plan: Plan): string => CARRIERS.map((c) => `${c.key}:${plan[c.key].join(".")}`).join(" ");
export function decode(s: unknown, r: number): Plan {
  const plan: Plan = {};
  if (typeof s === "string")
    for (const part of s.split(/\s+/)) {
      const [k, v] = part.split(":");
      if (k in HIST && v) plan[k] = v.split(".").map(Number);
    }
  return normalize(plan, r);
}
