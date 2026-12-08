// Lamport's physical clock synchronization (1978, rules IR1' and IR2') on four
// processes, as a discrete-event simulation. Every clock runs at its own rate
// 1 + rho with |rho| < kappa; every tau seconds each process sends its clock
// reading T_m to each neighbour, and the receiver sets its clock to
// max(C, T_m + mu), where mu is the known lower bound on a message's delay.
// The unpredictable part of each delay is uniform in [0, xi).
//
// The schedule (rates, offsets, send times and delays) is drawn from a seeded
// generator; simulate() is a pure function of the schedule, which is what the
// tests replay through an independent Python implementation (reference.py in
// the note's experiments directory).
//
// Everything here is free of the DOM. Times are in seconds.

import { mulberry32 } from "../../shared/random";

export type Topology = "complete" | "ring" | "line";
export const N = 4;
export const NAMES = ["P1", "P2", "P3", "P4"];
/** Rate bound, as in the note's experiments (100 ppm). */
export const KAPPA = 100e-6;
/** Known lower bound on every message delay. */
export const MU = 20e-6;
/** Initial offsets are drawn from [0, OFFSET). */
export const OFFSET = 1e-3;
/** The run lasts this many resynchronization periods. */
export const PERIODS = 24;
export const TAU_STEPS = [0.1, 0.2, 0.5, 1, 2];
export const XI_STEPS_US = [0, 25, 50, 100, 200, 400];
export const TOPOLOGIES: Topology[] = ["complete", "ring", "line"];

export interface Params {
  topology: Topology;
  tau: number;
  /** Bound on the unpredictable delay, seconds. */
  xi: number;
  seed: number;
}

export interface Send {
  from: number;
  to: number;
  t: number;
  delay: number;
}

export interface Schedule {
  n: number;
  rho: number[];
  off: number[];
  sends: Send[];
  mu: number;
  horizon: number;
}

export interface Receipt {
  p: number;
  from: number;
  t: number;
  tm: number;
  before: number;
  after: number;
}

export interface Result {
  receipts: Receipt[];
  /** Per process, the breakpoints (t, value after) of C_i, starting at t = 0. */
  pieces: { t: number[]; c: number[]; rate: number }[];
}

export function neighbours(topology: Topology, n: number = N): number[][] {
  const all = [...Array(n).keys()];
  if (topology === "complete") return all.map((i) => all.filter((j) => j !== i));
  if (topology === "ring") return all.map((i) => [...new Set([(i + n - 1) % n, (i + 1) % n])].sort((a, b) => a - b));
  return all.map((i) => [i - 1, i + 1].filter((j) => j >= 0 && j < n));
}

export function diameter(adj: number[][]): number {
  let best = 0;
  for (let s = 0; s < adj.length; s++) {
    const dist = new Map<number, number>([[s, 0]]);
    let frontier = [s];
    while (frontier.length) {
      const next: number[] = [];
      for (const u of frontier)
        for (const v of adj[u])
          if (!dist.has(v)) {
            dist.set(v, dist.get(u)! + 1);
            next.push(v);
          }
      frontier = next;
    }
    best = Math.max(best, ...dist.values());
  }
  return best;
}

export const horizon = (tau: number): number => PERIODS * tau;

/** Draws the rates, offsets, send times and delays for one run. */
export function schedule(p: Params): Schedule {
  const rnd = mulberry32(p.seed);
  const adj = neighbours(p.topology);
  // Rates evenly spread over [-0.9 kappa, 0.9 kappa], dealt to processes at random.
  const rho = [...Array(N).keys()].map((k) => 0.9 * KAPPA * ((2 * k) / (N - 1) - 1));
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [rho[i], rho[j]] = [rho[j], rho[i]];
  }
  const off = rho.map(() => rnd() * OFFSET);
  const H = horizon(p.tau);
  const sends: Send[] = [];
  for (let i = 0; i < N; i++) {
    for (const j of adj[i]) {
      const phase = rnd() * p.tau;
      for (let t = phase; t < H; t += p.tau) sends.push({ from: i, to: j, t, delay: MU + rnd() * p.xi });
    }
  }
  return { n: N, rho, off, sends, mu: MU, horizon: H };
}

/** Runs rules IR1' and IR2' over a schedule. */
export function simulate(sc: Schedule): Result {
  type E = { t: number; kind: 0 | 1; k: number };
  const events: E[] = [];
  sc.sends.forEach((s, k) => {
    events.push({ t: s.t, kind: 0, k });
    if (s.t + s.delay <= sc.horizon) events.push({ t: s.t + s.delay, kind: 1, k });
  });
  // Sends before deliveries at equal times; a delivery always follows its send.
  events.sort((a, b) => a.t - b.t || a.kind - b.kind || a.k - b.k);
  const pieces = sc.rho.map((r, i) => ({ t: [0], c: [sc.off[i]], rate: 1 + r }));
  const read = (i: number, t: number) => {
    const pc = pieces[i];
    const k = pc.t.length - 1;
    return pc.c[k] + pc.rate * (t - pc.t[k]);
  };
  const tm = new Array<number>(sc.sends.length).fill(NaN);
  const receipts: Receipt[] = [];
  for (const e of events) {
    const s = sc.sends[e.k];
    if (e.kind === 0) {
      tm[e.k] = read(s.from, e.t);
    } else {
      const before = read(s.to, e.t);
      const after = Math.max(before, tm[e.k] + sc.mu);
      pieces[s.to].t.push(e.t);
      pieces[s.to].c.push(after);
      receipts.push({ p: s.to, from: s.from, t: e.t, tm: tm[e.k], before, after });
    }
  }
  return { receipts, pieces };
}

/** C_i(t); with left = true, the value just before a jump at t. */
export function clockAt(r: Result, i: number, t: number, left = false): number {
  const pc = r.pieces[i];
  let lo = 0;
  let hi = pc.t.length - 1;
  // last index k with pc.t[k] <= t (or < t when left)
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (left ? pc.t[mid] < t : pc.t[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return pc.c[lo] + pc.rate * (t - pc.t[lo]);
}

/** Every time at which some clock jumps, plus the ends of the run. */
export function breakpoints(r: Result, H: number): number[] {
  const ts = new Set<number>([0, H]);
  for (const pc of r.pieces) for (const t of pc.t) if (t <= H) ts.add(t);
  return [...ts].sort((a, b) => a - b);
}

export function spreadAt(r: Result, t: number, left = false): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < r.pieces.length; i++) {
    const v = clockAt(r, i, t, left);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return hi - lo;
}

/**
 * The largest spread max_i C_i - min_j C_j over [from, H]. Each clock is
 * linear between jumps, so the spread is convex there and peaks at an
 * endpoint; evaluating every breakpoint from both sides is exact.
 */
export function maxSpread(r: Result, from: number, H: number): number {
  let best = spreadAt(r, from);
  for (const t of breakpoints(r, H)) {
    if (t < from) continue;
    best = Math.max(best, spreadAt(r, t));
    if (t > from) best = Math.max(best, spreadAt(r, t, true));
  }
  return best;
}

/** The theorem's bound, d (2 kappa tau + xi). */
export const boundThm = (d: number, tau: number, xi: number): number => d * (2 * KAPPA * tau + xi);

/** The exact bound from relation (11) of the paper's appendix, with nu = mu + xi. */
export const boundExact = (d: number, tau: number, xi: number): number =>
  d * (2 * KAPPA * (tau + MU + xi) + xi) + (KAPPA * MU) / (1 - KAPPA);

export interface Run {
  params: Params;
  sched: Schedule;
  result: Result;
  d: number;
  /**
   * End of the startup period. The theorem says about tau * d; the appendix's
   * exact form is d (tau + nu) with nu = mu + xi, the longest delay, which is
   * what this uses (at exactly tau * d a link's first message can still be in flight).
   */
  start: number;
  spread: number;
  bound: number;
}

export function run(p: Params): Run {
  const sched = schedule(p);
  const result = simulate(sched);
  const d = diameter(neighbours(p.topology));
  const start = d * (p.tau + MU + p.xi);
  return { params: p, sched, result, d, start, spread: maxSpread(result, start, sched.horizon), bound: boundThm(d, p.tau, p.xi) };
}

/** Each clock's offset from the mean of the four clocks, sampled for plotting. */
export function offsetSeries(r: Run): { t: number[]; v: number[][]; spread: number[] } {
  const H = r.sched.horizon;
  const ts: number[] = [];
  const left: boolean[] = [];
  for (const t of breakpoints(r.result, H)) {
    if (t > 0) {
      ts.push(t);
      left.push(true);
    }
    ts.push(t);
    left.push(false);
  }
  const v: number[][] = r.result.pieces.map(() => []);
  const spread: number[] = [];
  ts.forEach((t, k) => {
    const vals = r.result.pieces.map((_, i) => clockAt(r.result, i, t, left[k]));
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    vals.forEach((x, i) => v[i].push(x - mean));
    spread.push(Math.max(...vals) - Math.min(...vals));
  });
  return { t: ts, v, spread };
}
