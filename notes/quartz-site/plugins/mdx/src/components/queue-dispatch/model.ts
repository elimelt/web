// Dispatch to separate FCFS queues, one job at a time. Poisson arrivals and
// exponential sizes with mean 1 come from a seeded generator, so the reader's
// choices and every fixed policy are scored on the same jobs. Under FCFS a job
// never waits for anything that arrives after it, so its start and finish are
// fixed the moment it is placed. Time is in mean service times.

import { mulberry32 } from "../../shared/random";

export interface Job {
  arrival: number;
  size: number;
}

export interface Placed {
  server: number;
  start: number;
  finish: number;
  /** The job had to wait although some server had no work when it arrived. */
  besideIdle: boolean;
}

export function makeJobs(seed: number, n: number, servers: number, rho: number): Job[] {
  const rand = mulberry32(seed);
  const lambda = rho * servers;
  const jobs: Job[] = [];
  let t = 0;
  for (let k = 0; k < n; k++) {
    t += -Math.log(1 - rand()) / lambda;
    jobs.push({ arrival: t, size: -Math.log(1 - rand()) });
  }
  return jobs;
}

/** The servers' assigned work. */
export class Cluster {
  /** When each server finishes the work assigned to it so far. */
  readonly free: number[];
  /** Every job placed on each server, in order. */
  readonly lanes: Placed[][];
  readonly placed: Placed[] = [];

  constructor(readonly servers: number) {
    this.free = new Array<number>(servers).fill(0);
    this.lanes = Array.from({ length: servers }, () => []);
    this.heads = new Array<number>(servers).fill(0);
  }

  /** Work left at each server at time t. */
  work(t: number): number[] {
    return this.free.map((f) => Math.max(f - t, 0));
  }

  /** First job on each lane not yet finished at the last count. */
  private readonly heads: number[];

  /** Jobs at each server (waiting or in service) at time t; t must not decrease between calls. */
  count(t: number): number[] {
    return this.lanes.map((lane, i) => {
      while (this.heads[i] < lane.length && lane[this.heads[i]].finish <= t + 1e-12) this.heads[i]++;
      return lane.length - this.heads[i];
    });
  }

  place(job: Job, server: number): Placed {
    const besideIdle = this.free.some((f) => f <= job.arrival);
    const start = Math.max(job.arrival, this.free[server]);
    const p: Placed = { server, start, finish: start + job.size, besideIdle: besideIdle && start > job.arrival };
    this.free[server] = p.finish;
    this.lanes[server].push(p);
    this.placed.push(p);
    return p;
  }
}

export const POLICIES = {
  random: "Random server",
  rr: "Round robin",
  jsq: "Shortest queue",
  lwl: "Least work left",
} as const;
export type Policy = keyof typeof POLICIES;

/** The server a policy picks for job k. Ties go to the lowest-numbered server. */
export function choose(policy: Policy, c: Cluster, job: Job, k: number, rand: () => number): number {
  const argmin = (xs: number[]) => xs.reduce((b, x, i) => (x < xs[b] - 1e-12 ? i : b), 0);
  switch (policy) {
    case "random":
      return Math.floor(rand() * c.servers);
    case "rr":
      return k % c.servers;
    case "jsq":
      return argmin(c.count(job.arrival));
    case "lwl":
      return argmin(c.work(job.arrival));
  }
}

export function runPolicy(policy: Policy, jobs: Job[], servers: number, seed: number): Placed[] {
  const c = new Cluster(servers);
  const rand = mulberry32(seed ^ 0x5bd1e995);
  jobs.forEach((job, k) => c.place(job, choose(policy, c, job, k, rand)));
  return c.placed;
}

export interface Score {
  jobs: number;
  mean: number;
  worst: number;
  besideIdle: number;
}

/** Response-time statistics of the first `upTo` placed jobs. */
export function score(jobs: Job[], placed: Placed[], upTo = placed.length): Score {
  const n = Math.min(upTo, placed.length);
  let sum = 0;
  let worst = 0;
  let idle = 0;
  for (let k = 0; k < n; k++) {
    const r = placed[k].finish - jobs[k].arrival;
    sum += r;
    worst = Math.max(worst, r);
    if (placed[k].besideIdle) idle++;
  }
  return { jobs: n, mean: n ? sum / n : NaN, worst, besideIdle: idle };
}
