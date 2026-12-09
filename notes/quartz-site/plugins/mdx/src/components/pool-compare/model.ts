// Resource pooling: c servers each with its own queue (random dispatch), c
// servers sharing one FCFS queue, and one server c times as fast, all at the
// same utilization rho and the same total capacity. Time is in units of one
// slow server's mean service time, so a slow server has rate 1 and the fast
// server rate c.
//
// Exact results for exponential service (M/M/1, M/M/c via Erlang C) and the
// Pollaczek-Khinchine mean for any service distribution at a single server.
// A seeded discrete-event simulation covers every case, including M/G/c, for
// which no closed form exists. No DOM access here: render.ts, client.ts and
// the tests all use these functions.

import { mulberry32 } from "../../shared/random";

export type Arm = "separate" | "shared" | "fast";
export const ARMS: readonly Arm[] = ["separate", "shared", "fast"];

export interface Service {
  key: string;
  label: string;
  /** squared coefficient of variation of the service time */
  cv2: number;
  /** draws one service time with mean 1 from a uniform u in [0, 1) */
  draw: (u: number) => number;
}

/** A two-point service time: a fraction p of jobs take `long`, the rest the size that makes the mean 1. */
export function bimodal(key: string, label: string, p: number, long: number): Service {
  const short = (1 - p * long) / (1 - p);
  const m2 = p * long * long + (1 - p) * short * short;
  return { key, label, cv2: m2 - 1, draw: (u) => (u < p ? long : short) };
}

export const SERVICES: readonly Service[] = [
  { key: "exp", label: "exponential", cv2: 1, draw: (u) => -Math.log(1 - u) },
  bimodal("bi5", "5% at 10×", 0.05, 10),
  bimodal("bi2", "2% at 25×", 0.02, 25),
];

export const serviceFor = (key: unknown): Service => SERVICES.find((s) => s.key === key) ?? SERVICES[0];

export const SERVER_COUNTS: readonly number[] = [2, 4, 8, 16];
export const serversFor = (c: unknown): number => {
  const n = Number(c);
  return SERVER_COUNTS.includes(n) ? n : 4;
};

/** Erlang C: probability that an arrival waits in M/M/c with offered load a = lambda E[S] < c. */
export function erlangC(c: number, a: number): number {
  if (a <= 0) return 0;
  if (a >= c) return 1;
  let b = 1; // Erlang B by its stable recursion
  for (let k = 1; k <= c; k++) b = (a * b) / (k + a * b);
  return (c * b) / (c - a * (1 - b));
}

/** Probability that a job waits, exactly, for exponential service. */
export function exactWaitProb(arm: Arm, c: number, rho: number): number {
  return arm === "shared" ? erlangC(c, c * rho) : rho;
}

/** Exact mean response time. Shared needs exponential service; the others hold for any service (Pollaczek-Khinchine). */
export function exactMean(arm: Arm, c: number, rho: number, cv2 = 1): number {
  if (arm === "shared") return 1 + erlangC(c, c * rho) / (c * (1 - rho));
  const s = arm === "fast" ? 1 / c : 1;
  return s + (rho / (1 - rho)) * ((1 + cv2) / 2) * s;
}

/** P(R > t) for exponential service. */
export function exactTail(arm: Arm, c: number, rho: number, t: number): number {
  if (arm === "separate") return Math.exp(-(1 - rho) * t);
  if (arm === "fast") return Math.exp(-c * (1 - rho) * t);
  // R = S + W with S ~ Exp(1) and W = 0 w.p. 1 - C, else Exp(theta), theta = c(1 - rho)
  const C = erlangC(c, c * rho);
  const th = c * (1 - rho);
  const sumTail = Math.abs(th - 1) < 1e-9 ? (1 + t) * Math.exp(-t) : (th * Math.exp(-t) - Math.exp(-th * t)) / (th - 1);
  return (1 - C) * Math.exp(-t) + C * sumTail;
}

/** The q-quantile of response time for exponential service. */
export function exactQuantile(arm: Arm, c: number, rho: number, q: number): number {
  if (arm === "separate") return -Math.log(1 - q) / (1 - rho);
  if (arm === "fast") return -Math.log(1 - q) / (c * (1 - rho));
  let lo = 0;
  let hi = 1;
  while (exactTail(arm, c, rho, hi) > 1 - q) hi *= 2;
  for (let i = 0; i < 100 && hi - lo > 1e-12 * hi; i++) {
    const mid = (lo + hi) / 2;
    if (exactTail(arm, c, rho, mid) > 1 - q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface ArmStats {
  mean: number;
  p99: number;
  /** fraction of jobs that found every server they could use busy */
  waited: number;
}
export type SimResult = Record<Arm, ArmStats>;

/** k-th smallest element (0-based) by quickselect; reorders xs. */
export function select(xs: Float64Array, k: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const pivot = xs[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (xs[i] < pivot) i++;
      while (xs[j] > pivot) j--;
      if (i <= j) {
        const t = xs[i];
        xs[i] = xs[j];
        xs[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return xs[k];
  }
  return xs[k];
}

function stats(r: Float64Array, waits: number, from: number): ArmStats {
  const kept = r.subarray(from);
  let sum = 0;
  for (let i = 0; i < kept.length; i++) sum += kept[i];
  const copy = Float64Array.from(kept);
  // p99 by linear interpolation between order statistics, as numpy's default
  const pos = 0.99 * (copy.length - 1);
  const lo = Math.floor(pos);
  const a = select(copy, lo);
  let b = a;
  if (pos > lo) {
    b = Infinity;
    for (let i = lo + 1; i < copy.length; i++) if (copy[i] < b) b = copy[i];
  }
  return { mean: sum / kept.length, p99: a + (pos - lo) * (b - a), waited: waits / kept.length };
}

/**
 * Simulates n jobs through all three arrangements with common random numbers:
 * the same Poisson arrivals (rate c * rho) and the same job sizes. The first
 * 10% of jobs are dropped as warmup.
 */
export function simulate(svc: Service, c: number, rho: number, n: number, seed: number): SimResult {
  const rand = mulberry32(seed);
  const lambda = c * rho;
  const arr = new Float64Array(n);
  const size = new Float64Array(n);
  const pick = new Uint8Array(n);
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += -Math.log(1 - rand()) / lambda;
    arr[i] = t;
    size[i] = svc.draw(rand());
    pick[i] = Math.floor(rand() * c);
  }
  const from = Math.floor(n / 10);
  const rS = new Float64Array(n);
  const rP = new Float64Array(n);
  const rF = new Float64Array(n);
  let wS = 0;
  let wP = 0;
  let wF = 0;
  // separate queues: each server is a FIFO single-server queue (Lindley)
  const freeAt = new Float64Array(c);
  for (let i = 0; i < n; i++) {
    const k = pick[i];
    const start = Math.max(arr[i], freeAt[k]);
    if (freeAt[k] > arr[i] && i >= from) wS++;
    freeAt[k] = start + size[i];
    rS[i] = freeAt[k] - arr[i];
  }
  // shared FCFS queue: each job starts on the server that frees up first
  const pool = new Float64Array(c);
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (let j = 1; j < c; j++) if (pool[j] < pool[k]) k = j;
    const start = Math.max(arr[i], pool[k]);
    if (pool[k] > arr[i] && i >= from) wP++;
    pool[k] = start + size[i];
    rP[i] = pool[k] - arr[i];
  }
  // one server c times as fast
  let free = 0;
  for (let i = 0; i < n; i++) {
    const start = Math.max(arr[i], free);
    if (free > arr[i] && i >= from) wF++;
    free = start + size[i] / c;
    rF[i] = free - arr[i];
  }
  return { separate: stats(rS, wS, from), shared: stats(rP, wP, from), fast: stats(rF, wF, from) };
}

/** Loads at which the figure simulates and draws. */
export const LOADS: readonly number[] = Array.from({ length: 19 }, (_, i) => Math.round((0.05 + 0.05 * i) * 100) / 100);
export const JOBS = 100_000;

/** The generator seed for load index i of a sweep. */
export const loadSeed = (seed: number, c: number, i: number): number => (seed * 7919 + i * 104729 + c * 31) >>> 0;

/** Simulation over every load in LOADS, with a seed per load derived from the run's seed. */
export function sweep(svc: Service, c: number, seed: number, n = JOBS): SimResult[] {
  return LOADS.map((rho, i) => simulate(svc, c, rho, n, loadSeed(seed, c, i)));
}
