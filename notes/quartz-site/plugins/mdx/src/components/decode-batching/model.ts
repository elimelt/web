// Simulation of a decode-only LLM server under static (request-level) or
// continuous (iteration-level) batching. An iteration with n requests in the
// batch whose KV caches hold S tokens takes dense[n - 1] + k * S seconds,
// with dense and k measured on a CPU (cost.ts), and gives every request in
// the batch one token. Requests carry (prompt, output) token counts sampled
// from the Azure LLM inference conversation trace (trace.ts). No DOM here.

import { mulberry32 } from "../../shared/random";
import { COST } from "./cost";
import { PAIRS } from "./trace";

export type Policy = "static" | "continuous";
export const POLICIES: Policy[] = ["static", "continuous"];

export interface Cost {
  /** Seconds per iteration without attention, for batch sizes 1..dense.length. */
  dense: number[];
  /** Seconds per cached KV token read by an iteration. */
  k: number;
}

/** [arrival seconds, prompt tokens, output tokens], sorted by arrival. */
export type Req = [number, number, number];

export interface Totals {
  busy: number;
  useful: number;
  computed: number;
}

export interface Run {
  first: number[];
  finish: number[];
  totals: Totals;
}

export function simulate(reqs: Req[], cost: Cost, policy: Policy, bmax: number): Run {
  const n = reqs.length;
  const first = new Array<number>(n).fill(NaN);
  const finish = new Array<number>(n).fill(NaN);
  const gen = new Int32Array(n);
  let t = 0;
  let next = 0;
  let running: number[] = [];
  // Cached tokens of the batch, kept as a running sum: every computed request
  // adds one token per iteration, and a request that leaves takes its own.
  let cached = 0;
  const totals: Totals = { busy: 0, useful: 0, computed: 0 };
  let done = 0;
  const admit = (limit: number) => {
    while (next < n && reqs[next][0] <= t && running.length < limit) {
      running.push(next);
      cached += reqs[next][1];
      next++;
    }
  };
  while (done < n) {
    if (running.length === 0) {
      if (next < n && reqs[next][0] > t) t = reqs[next][0];
      admit(bmax);
    } else if (policy === "continuous") {
      admit(bmax);
    }
    const size = running.length;
    const dt = cost.dense[size - 1] + cost.k * cached;
    t += dt;
    let active = 0;
    for (const i of running) {
      gen[i] += 1;
      const d = reqs[i][2];
      if (gen[i] <= d) {
        active++;
        if (gen[i] === 1) first[i] = t;
        if (gen[i] === d) {
          finish[i] = t;
          done++;
        }
      }
    }
    cached += size;
    totals.busy += dt;
    totals.useful += active * dt;
    totals.computed += size * dt;
    if (policy === "continuous") {
      const keep: number[] = [];
      for (const i of running) {
        if (gen[i] < reqs[i][2]) keep.push(i);
        else cached -= reqs[i][1] + gen[i];
      }
      running = keep;
    } else if (running.every((i) => gen[i] >= reqs[i][2])) {
      running = [];
      cached = 0;
    }
  }
  return { first, finish, totals };
}

export interface Metrics {
  tokensPerS: number;
  meanWaitS: number;
  meanTpotS: number;
  usefulBatch: number;
  computedBatch: number;
}

export function metrics(reqs: Req[], cost: Cost, policy: Policy, bmax: number): Metrics {
  const { first, finish, totals } = simulate(reqs, cost, policy, bmax);
  let wait = 0;
  let tpot = 0;
  let nt = 0;
  let tokens = 0;
  let last = 0;
  reqs.forEach(([a, , d], i) => {
    wait += first[i] - a;
    tokens += d;
    last = Math.max(last, finish[i]);
    if (d > 1) {
      tpot += (finish[i] - first[i]) / (d - 1);
      nt++;
    }
  });
  return {
    tokensPerS: tokens / (last - reqs[0][0]),
    meanWaitS: wait / reqs.length,
    meanTpotS: tpot / nt,
    usefulBatch: totals.useful / totals.busy,
    computedBatch: totals.computed / totals.busy,
  };
}

/** A Poisson stream of n requests at rate lambda (per second), lengths drawn from the trace sample. */
export function poisson(lambda: number, n: number, seed: number, pairs: readonly number[] = PAIRS): Req[] {
  const rand = mulberry32(seed);
  const count = pairs.length / 2;
  const reqs: Req[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += -Math.log(1 - rand()) / lambda;
    const j = Math.min(count - 1, Math.floor(rand() * count));
    reqs.push([t, pairs[2 * j], pairs[2 * j + 1]]);
  }
  return reqs;
}

export const REQUESTS = 500;
export const SEEDS = [1, 2, 3];

/** Mean of each metric over the seeds' runs. */
export function experiment(lambda: number, bmax: number, policy: Policy, cost: Cost = COST): Metrics {
  const sum: Metrics = { tokensPerS: 0, meanWaitS: 0, meanTpotS: 0, usefulBatch: 0, computedBatch: 0 };
  for (const seed of SEEDS) {
    const m = metrics(poisson(lambda, REQUESTS, seed), cost, policy, bmax);
    for (const key of Object.keys(sum) as (keyof Metrics)[]) sum[key] += m[key] / SEEDS.length;
  }
  return sum;
}

/** Iteration time for a batch of b requests that each hold c cached tokens. */
export const stepTime = (b: number, c: number, cost: Cost = COST): number => cost.dense[b - 1] + cost.k * b * c;
