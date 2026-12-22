// The dispatch game's model: c FCFS servers, a seeded trace of arrivals and
// service times, and the dispatch policies the reader plays against. Time is
// in mean service times. Nothing here touches the DOM.

import { mulberry32 } from "../../shared/random";

export const SERVERS = 4;
export const JOBS = 40;

export interface ServiceDist {
  key: string;
  label: string;
  draw: (u: number) => number;
}

/** A fraction p of jobs take `long`; the rest take the size that makes the mean 1. */
export function bimodal(key: string, label: string, p: number, long: number): ServiceDist {
  const short = (1 - p * long) / (1 - p);
  return { key, label, draw: (u) => (u < p ? long : short) };
}

export const DISTS: Record<string, ServiceDist> = {
  bi5: bimodal("bi5", "5% of jobs 10× longer", 0.05, 10),
  exp: { key: "exp", label: "exponential", draw: (u) => -Math.log(1 - u) },
};

export interface Trace {
  arrivals: number[];
  sizes: number[];
  /** A uniform draw per job, for the random dispatcher, so it is part of the trace. */
  coin: number[];
}

/** Poisson arrivals at rate c * rho and i.i.d. sizes of mean 1. */
export function makeTrace(n: number, rho: number, dist: ServiceDist, seed: number, c = SERVERS): Trace {
  const rand = mulberry32(seed);
  const arrivals: number[] = [];
  const sizes: number[] = [];
  const coin: number[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += -Math.log(1 - rand()) / (c * rho);
    arrivals.push(t);
    sizes.push(dist.draw(rand()));
    coin.push(rand());
  }
  return { arrivals, sizes, coin };
}

// ---- Separate queues: each server serves its own queue in arrival order.

export interface Assignment {
  server: number;
  start: number;
  finish: number;
}

/** What a dispatcher may look at when job i arrives: the jobs present at each server. */
export interface View {
  /** Number of jobs at each server (in service or waiting). */
  counts: number[];
  /** Remaining work at each server, which only a size-aware dispatcher can see. */
  work: number[];
  index: number;
  coin: number;
}

export type Policy = (v: View) => number;

/** Server state at time t, from the assignments so far. */
export function viewAt(assigned: Assignment[], t: number, c = SERVERS): { counts: number[]; work: number[] } {
  const counts = new Array(c).fill(0);
  const work = new Array(c).fill(0);
  for (const a of assigned) {
    if (a.finish > t) {
      counts[a.server]++;
      work[a.server] += a.finish - Math.max(a.start, t);
    }
  }
  return { counts, work };
}

/** Assigns job i to server k given the earlier assignments (FCFS at the server). */
export function assign(trace: Trace, assigned: Assignment[], i: number, k: number): Assignment {
  let free = 0;
  for (const a of assigned) if (a.server === k && a.finish > free) free = a.finish;
  const start = Math.max(trace.arrivals[i], free);
  return { server: k, start, finish: start + trace.sizes[i] };
}

const argmin = (xs: number[]): number => xs.reduce((best, x, i) => (x < xs[best] ? i : best), 0);

export const POLICIES: Record<string, { label: string; pick: Policy }> = {
  random: { label: "Random", pick: (v) => Math.floor(v.coin * v.counts.length) },
  rr: { label: "Round robin", pick: (v) => v.index % v.counts.length },
  jsq: { label: "Shortest queue", pick: (v) => argmin(v.counts) },
  lwl: { label: "Least work left (sees sizes)", pick: (v) => argmin(v.work) },
};

/** Runs a dispatch policy over the whole trace with separate queues. Fast path keeps per-server state. */
export function runPolicy(trace: Trace, pick: Policy, c = SERVERS): number[] {
  const n = trace.arrivals.length;
  const queues: number[][] = Array.from({ length: c }, () => []); // finish times, increasing
  const free = new Array(c).fill(0);
  const R = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = trace.arrivals[i];
    const counts = new Array(c).fill(0);
    const work = new Array(c).fill(0);
    for (let k = 0; k < c; k++) {
      const q = queues[k];
      let h = 0;
      while (h < q.length && q[h] <= t) h++;
      if (h) q.splice(0, h);
      counts[k] = q.length;
      work[k] = Math.max(0, free[k] - t);
    }
    const k = pick({ counts, work, index: i, coin: trace.coin[i] });
    const start = Math.max(t, free[k]);
    free[k] = start + trace.sizes[i];
    queues[k].push(free[k]);
    R[i] = free[k] - t;
  }
  return R;
}

/** One shared FCFS queue: each job starts on the first server to become free. */
export function runShared(trace: Trace, c = SERVERS): number[] {
  const free = new Array(c).fill(0);
  return trace.arrivals.map((t, i) => {
    const k = argmin(free);
    const start = Math.max(t, free[k]);
    free[k] = start + trace.sizes[i];
    return free[k] - t;
  });
}

/** The reader's response times, from their choices (null where not yet chosen). */
export function runChoices(trace: Trace, choices: number[]): Assignment[] {
  const out: Assignment[] = [];
  choices.forEach((k, i) => out.push(assign(trace, out, i, k)));
  return out;
}

export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Nearest-rank quantile. */
export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))];
}

/** Erlang C waiting probability and the M/M/c mean response time (service mean 1). */
export function erlangC(c: number, a: number): number {
  let b = 1;
  for (let k = 1; k <= c; k++) b = (a * b) / (k + a * b);
  return (c * b) / (c - a * (1 - b));
}
export const mmcMean = (c: number, rho: number): number => 1 + erlangC(c, c * rho) / (c * (1 - rho));
