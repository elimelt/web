// Stale load information model for the StaleBoard figure, free of the DOM.
//
// The supermarket model with a periodically refreshed board (Mitzenmacher,
// "How useful is old information?", IEEE TPDS 2000): n FCFS servers with
// exponential service of mean 1, Poisson arrivals at total rate rho * n. Every
// T time units a board records every server's number of jobs (waiting plus in
// service). An arriving job looks only at the board:
//
//   random    joins a server chosen uniformly at random;
//   two       samples two servers (with replacement) and joins the one the
//             board shows as shorter;
//   shortest  joins the server the board shows as shortest.
//
// Ties are broken uniformly at random. T = 0 means the board is always
// current. The three policies are driven by one stream of arrival times and
// job sizes (common random numbers), so their differences come from the
// dispatch decisions alone.

import { mulberry32 } from "../../shared/random";

export const POLICIES = ["random", "two", "shortest"] as const;
export type Policy = (typeof POLICIES)[number];

export const POLICY_LABEL: Record<Policy, string> = {
  random: "Random server",
  two: "Better of two",
  shortest: "Shortest on board",
};

export interface Params {
  n: number; // servers
  rho: number; // load per server, 0 < rho < 1
  T: number; // board refresh period in mean service times; 0 = always current
}

const expo = (u: number): number => -Math.log(1 - u);

/** One policy's servers. Jobs carry their arrival time and size. */
export class Servers {
  readonly n: number;
  readonly policy: Policy;
  readonly arrive: number[][]; // per server, FIFO of arrival times
  readonly size: number[][]; // per server, FIFO of sizes
  readonly finish: number[]; // per server, finish time of the job in service (Infinity if idle)
  readonly board: number[];
  private readonly rnd: () => number;
  done = 0;
  sumResponse = 0;
  last = -1; // the server the latest arrival joined
  responses: number[] | null;

  constructor(n: number, policy: Policy, seed: number, keepResponses = false) {
    this.n = n;
    this.policy = policy;
    this.arrive = Array.from({ length: n }, () => []);
    this.size = Array.from({ length: n }, () => []);
    this.finish = new Array(n).fill(Infinity);
    this.board = new Array(n).fill(0);
    this.rnd = mulberry32(seed);
    this.responses = keepResponses ? [] : null;
  }

  queue(i: number): number {
    return this.arrive[i].length;
  }

  refreshBoard(): void {
    for (let i = 0; i < this.n; i++) this.board[i] = this.arrive[i].length;
  }

  /** The server an arrival joins, given what the board shows (or the live counts if live). */
  choose(live: boolean): number {
    const view = (i: number) => (live ? this.arrive[i].length : this.board[i]);
    const n = this.n;
    if (this.policy === "random") return Math.floor(this.rnd() * n);
    if (this.policy === "two") {
      const a = Math.floor(this.rnd() * n);
      const b = Math.floor(this.rnd() * n);
      const va = view(a);
      const vb = view(b);
      if (vb < va) return b;
      if (va < vb) return a;
      return this.rnd() < 0.5 ? a : b;
    }
    let best = -1;
    let bv = Infinity;
    let ties = 0;
    for (let i = 0; i < n; i++) {
      const v = view(i);
      if (v < bv) {
        best = i;
        bv = v;
        ties = 1;
      } else if (v === bv) {
        ties += 1;
        if (this.rnd() * ties < 1) best = i;
      }
    }
    return best;
  }

  add(t: number, size: number, live: boolean, count: boolean): number {
    const s = this.choose(live);
    this.last = s;
    this.arrive[s].push(count ? t : -1);
    this.size[s].push(size);
    if (this.arrive[s].length === 1) this.finish[s] = t + size;
    return s;
  }

  /** The server whose job finishes first, or -1. */
  nextFinish(): number {
    let best = -1;
    let bt = Infinity;
    for (let i = 0; i < this.n; i++) {
      if (this.finish[i] < bt) {
        bt = this.finish[i];
        best = i;
      }
    }
    return best;
  }

  complete(i: number): void {
    const t = this.finish[i];
    const a = this.arrive[i].shift()!;
    this.size[i].shift();
    if (a >= 0) {
      this.done += 1;
      this.sumResponse += t - a;
      this.responses?.push(t - a);
    }
    this.finish[i] = this.arrive[i].length > 0 ? t + this.size[i][0] : Infinity;
  }
}

/**
 * Several policies fed by one arrival stream. advance(to) processes every
 * event up to time `to`; the figure calls it once per animation frame and
 * batch() calls it once for a whole run.
 */
export class Run {
  readonly p: Params;
  readonly servers: Servers[];
  t = 0;
  nextArrival: number;
  nextBoard: number;
  arrivals = 0;
  warm: number;
  private readonly rnd: () => number;

  constructor(p: Params, seed: number, policies: readonly Policy[] = POLICIES, warm = 0, keepResponses = false) {
    this.p = p;
    this.rnd = mulberry32(seed);
    this.warm = warm;
    this.servers = policies.map((pol, k) => new Servers(p.n, pol, seed * 7919 + k * 104729 + 1, keepResponses));
    this.nextArrival = expo(this.rnd()) / (p.rho * p.n);
    this.nextBoard = p.T > 0 ? p.T : Infinity;
  }

  /** Board age at the current time, in mean service times. */
  boardAge(): number {
    return this.p.T > 0 ? this.t - (this.nextBoard - this.p.T) : 0;
  }

  advance(to: number, maxArrivals = Infinity): void {
    const live = this.p.T === 0;
    for (;;) {
      // earliest event: a departure in any policy, the board refresh, or the next arrival
      let ev = this.nextArrival;
      let kind = 0; // 0 arrival, 1 board, 2 departure
      let who = -1;
      let srv = -1;
      if (this.nextBoard <= ev) {
        ev = this.nextBoard;
        kind = 1;
      }
      for (let k = 0; k < this.servers.length; k++) {
        const s = this.servers[k].nextFinish();
        if (s >= 0 && this.servers[k].finish[s] < ev) {
          ev = this.servers[k].finish[s];
          kind = 2;
          who = k;
          srv = s;
        }
      }
      if (ev === Infinity || ev > to || (kind === 0 && this.arrivals >= maxArrivals)) {
        this.t = Math.max(this.t, Math.min(to, ev));
        return;
      }
      this.t = ev;
      if (kind === 2) {
        this.servers[who].complete(srv);
      } else if (kind === 1) {
        for (const s of this.servers) s.refreshBoard();
        this.nextBoard += this.p.T;
      } else {
        const size = expo(this.rnd());
        this.arrivals += 1;
        const count = this.arrivals > this.warm;
        for (const s of this.servers) s.add(ev, size, live, count);
        this.nextArrival = ev + expo(this.rnd()) / (this.p.rho * this.p.n);
      }
    }
  }
}

export interface Summary {
  policy: Policy;
  jobs: number;
  mean: number;
  p99: number;
}

/** Runs `jobs` counted arrivals (after `warm` uncounted ones) to completion and summarizes each policy. */
export function batch(p: Params, jobs: number, warm: number, seed: number, policies: readonly Policy[] = POLICIES): Summary[] {
  const run = new Run(p, seed, policies, warm, true);
  run.advance(Infinity, jobs + warm);
  // drain: let every job that has arrived finish
  run.nextArrival = Infinity;
  run.nextBoard = Infinity;
  run.advance(Infinity);
  return run.servers.map((s) => {
    const r = s.responses!.slice().sort((a, b) => a - b);
    return { policy: s.policy, jobs: r.length, mean: s.sumResponse / s.done, p99: r[Math.ceil(0.99 * r.length) - 1] };
  });
}

/** Fixed point of the supermarket model with fresh information as n grows: mean response time. */
export function freshLimit(rho: number, d: number): number {
  if (d === 1) return 1 / (1 - rho);
  let tot = 0;
  for (let i = 1; i < 60; i++) tot += Math.pow(rho, (Math.pow(d, i) - 1) / (d - 1));
  return tot / rho;
}
