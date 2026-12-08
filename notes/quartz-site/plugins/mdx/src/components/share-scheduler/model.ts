// Lottery and stride scheduling (Waldspurger and Weihl) on one processor, one
// quantum at a time, and the error of each task's allocation against its
// ticket share. No DOM access: render.ts, client.ts and the tests share it.
//
// Lottery: every quantum draws a ticket uniformly from all tickets and runs
// its holder. Stride: task i has stride L / w_i (L = lcm of the ticket counts,
// so every stride is an integer and ties are exact) and a pass that starts at
// one stride; each quantum runs the task with the smallest pass (ties to the
// earlier task) and advances its pass by its stride.

import { mulberry32 } from "../../shared/random";

export const N = 200;

export interface Preset {
  label: string;
  weights: number[];
}

export const PRESETS: Record<string, Preset> = {
  "3-2-1": { label: "3 : 2 : 1 tickets", weights: [3, 2, 1] },
  "9-1": { label: "9 : 1 tickets", weights: [9, 1] },
  "5-1": { label: "5 : 1 : 1 : 1 : 1 : 1 tickets", weights: [5, 1, 1, 1, 1, 1] },
};

export const presetKey = (x: unknown): string => (typeof x === "string" && x in PRESETS ? x : "3-2-1");

export const NAMES = ["A", "B", "C", "D", "E", "F"];

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (ws: number[]): number => ws.reduce((l, w) => (l * w) / gcd(l, w), 1);

/** The task run in each of the first n quanta under stride scheduling. */
export function strideSequence(weights: number[], n: number): number[] {
  const L = lcm(weights);
  const strides = weights.map((w) => L / w);
  const pass = strides.slice();
  const seq: number[] = [];
  for (let k = 0; k < n; k++) {
    let best = 0;
    for (let i = 1; i < pass.length; i++) if (pass[i] < pass[best]) best = i;
    seq.push(best);
    pass[best] += strides[best];
  }
  return seq;
}

/** The task run in each of the first n quanta under lottery scheduling. */
export function lotterySequence(weights: number[], n: number, seed: number): number[] {
  const rng = mulberry32(seed);
  const total = weights.reduce((s, w) => s + w, 0);
  const seq: number[] = [];
  for (let k = 0; k < n; k++) {
    let ticket = Math.floor(rng() * total);
    let i = 0;
    while (ticket >= weights[i]) ticket -= weights[i++];
    seq.push(i);
  }
  return seq;
}

export interface Trace {
  seq: number[];
  /** err[k][i]: quanta task i received in the first k quanta, minus k w_i / W. */
  err: number[][];
  /** Largest |err| over all tasks and all of the first k quanta, and its task. */
  maxAbs: number[];
  maxAbsTask: number[];
  /** Largest pairwise error over all pairs and all of the first k quanta. */
  maxPair: number[];
}

/**
 * Absolute error of task i after k quanta: c_i - k w_i / W. Pairwise error of
 * tasks i and j: the absolute error of i in the system of i and j alone,
 * |c_i - (c_i + c_j) w_i / (w_i + w_j)| (Waldspurger 1995, chapter 3).
 */
export function trace(weights: number[], seq: number[]): Trace {
  const W = weights.reduce((s, w) => s + w, 0);
  const n = weights.length;
  const c = new Array(n).fill(0);
  const err: number[][] = [new Array(n).fill(0)];
  const maxAbs = [0];
  const maxAbsTask = [0];
  const maxPair = [0];
  for (let k = 1; k <= seq.length; k++) {
    c[seq[k - 1]] += 1;
    const e = c.map((ci, i) => ci - (k * weights[i]) / W);
    err.push(e);
    let m = maxAbs[k - 1];
    let mt = maxAbsTask[k - 1];
    e.forEach((x, i) => {
      if (Math.abs(x) > m + 1e-12) {
        m = Math.abs(x);
        mt = i;
      }
    });
    let p = maxPair[k - 1];
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const s = c[i] + c[j];
        p = Math.max(p, Math.abs(c[i] - (s * weights[i]) / (weights[i] + weights[j])));
      }
    maxAbs.push(m);
    maxAbsTask.push(mt);
    maxPair.push(p);
  }
  return { seq, err, maxAbs, maxAbsTask, maxPair };
}

/** Standard deviation of a lottery task's quanta after k draws (binomial). */
export const sigma = (p: number, k: number): number => Math.sqrt(k * p * (1 - p));

/** Stride's pairwise bound for i and j: max(w_i, w_j) / (w_i + w_j), below one quantum. */
export function pairBound(weights: number[]): number {
  let b = 0;
  for (let i = 0; i < weights.length; i++)
    for (let j = i + 1; j < weights.length; j++) b = Math.max(b, Math.max(weights[i], weights[j]) / (weights[i] + weights[j]));
  return b;
}

export interface Run {
  key: string;
  weights: number[];
  seed: number;
  lottery: Trace;
  stride: Trace;
}

export function run(key: string, seed: number): Run {
  const weights = PRESETS[key].weights;
  return {
    key,
    weights,
    seed,
    lottery: trace(weights, lotterySequence(weights, N, seed)),
    stride: trace(weights, strideSequence(weights, N)),
  };
}
