// A discrete-event model of a parameter server under the stale synchronous
// parallel rule (Ho et al., NeurIPS 2013), with BSP (s = 0, gradients
// averaged per clock) and fully asynchronous updates (no bound) as the two
// ends. It mirrors sim_ref.py beside the note, which replays the device times
// of the measured runs; the test checks the two agree exactly.
//
// A worker's clock is the number of gradients it has pushed. A worker about to
// start iteration c reads the parameters once every worker's clock is at
// least c - s, computes for its iteration's duration and pushes. Compute and
// communication take no time beyond the duration.

import { mulberry32 } from "../../shared/random";

export const SCENARIOS = ["jitter", "transient", "persistent"] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** Staleness bounds the figure offers; 0 is BSP and Infinity is asynchronous. */
export const BOUNDS = [0, 1, 2, 3, 4, Infinity] as const;

/** The device-time model of the measured runs (ps_bench.py). */
export const BASE_MS = 20;
export const SIGMA = 0.25;
export const P_TRANSIENT = 0.05;
export const TRANSIENT_X = 4;
export const PERSISTENT_X = 2;

export const WORKERS = 4;

export interface Span {
  worker: number;
  iter: number;
  start: number;
  end: number;
  delay: number;
}

export interface Result {
  wallMs: number;
  perWorker: number[];
  delays: number[];
  idleMs: number[];
  spans: Span[];
}

/**
 * Runs the protocol until `total` gradients have been applied.
 * dur(w, c) is worker w's duration for its iteration c (0-based), in ms.
 * With `aggregate`, the server averages each clock's n gradients into one
 * update (BSP), so every gradient has delay 0; otherwise each gradient is
 * applied on arrival and its delay is the number of gradients applied between
 * its read and its own application.
 */
export function simulate(n: number, bound: number, aggregate: boolean, total: number, dur: (w: number, c: number) => number): Result {
  const clocks = new Array<number>(n).fill(0);
  const idleMs = new Array<number>(n).fill(0);
  const perWorker = new Array<number>(n).fill(0);
  const pending = new Map<number, number>();
  const delays: number[] = [];
  const spans: Span[] = [];
  // In-flight iterations: at most one per worker, so a linear scan is enough.
  const flight: { t: number; seq: number; w: number; c: number; readV: number; start: number }[] = [];
  let version = 0;
  let applied = 0;
  let agg = 0;
  let seq = 0;

  const grant = (w: number, t: number) => {
    flight.push({ t: t + dur(w, clocks[w]), seq: seq++, w, c: clocks[w], readV: version, start: t });
  };
  for (let w = 0; w < n; w++) grant(w, 0);

  for (;;) {
    let k = 0;
    for (let i = 1; i < flight.length; i++) {
      const a = flight[i];
      const b = flight[k];
      if (a.t < b.t || (a.t === b.t && a.seq < b.seq)) k = i;
    }
    const { t, w, c, readV, start } = flight.splice(k, 1)[0];
    clocks[w] += 1;
    perWorker[w] += 1;
    applied += 1;
    let delay: number;
    if (aggregate) {
      delay = 0;
      agg += 1;
      if (agg === n) {
        agg = 0;
        version += 1;
      }
    } else {
      delay = version - readV;
      version += 1;
    }
    delays.push(delay);
    spans.push({ worker: w, iter: c, start, end: t, delay });
    if (applied >= total) return { wallMs: t, perWorker, delays, idleMs, spans };
    pending.set(w, t);
    const lo = Math.min(...clocks);
    for (const v of [...pending.keys()].sort((a, b) => a - b)) {
      if (clocks[v] - lo <= bound) {
        idleMs[v] += t - pending.get(v)!;
        pending.delete(v);
        grant(v, t);
      }
    }
  }
}

/** A standard normal draw by Box-Muller from a uniform generator. */
function normal(rand: () => number): number {
  const u = 1 - rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Device times in ms for each worker and iteration, drawn with the measured
 * runs' parameters: lognormal around BASE_MS; under "transient" any iteration
 * is TRANSIENT_X slower with probability P_TRANSIENT; under "persistent" the
 * last worker is always PERSISTENT_X slower.
 */
export interface Durations {
  ms: number[][];
  /** True where the scenario slowed the iteration (a transient or persistent straggler). */
  slowed: boolean[][];
}

export function durations(scenario: Scenario, seed: number, n: number, iters: number): Durations {
  const ms: number[][] = [];
  const slowed: boolean[][] = [];
  for (let w = 0; w < n; w++) {
    const rand = mulberry32(seed * 7919 + w * 104729 + 1);
    const row: number[] = [];
    const flag: boolean[] = [];
    for (let c = 0; c < iters; c++) {
      let t = BASE_MS * Math.exp(SIGMA * normal(rand));
      const u = rand();
      let slow = false;
      if (scenario === "transient" && u < P_TRANSIENT) {
        t *= TRANSIENT_X;
        slow = true;
      }
      if (scenario === "persistent" && w === n - 1) {
        t *= PERSISTENT_X;
        slow = true;
      }
      row.push(t);
      flag.push(slow);
    }
    ms.push(row);
    slowed.push(flag);
  }
  return { ms, slowed };
}

/** Ho et al.'s rule caps a gradient's delay at (2s + 1)(n - 1) applied gradients. */
export const delayCap = (s: number, n: number): number => (2 * s + 1) * (n - 1);

/** The figure shows this many ms from the start of the run. */
export const WINDOW_MS = 500;
/** Device times drawn per worker; iterations past these take BASE_MS (none of them starts in the window). */
export const ITERS = 60;

/**
 * Device times after the reader's edits: `slow` holds "w:c" keys of
 * iterations made TRANSIENT_X slower, and a worker marked in `straggler` is
 * PERSISTENT_X slower on every iteration.
 */
export function applySlowdowns(base: number[][], slow: ReadonlySet<string>, straggler: readonly boolean[]): number[][] {
  return base.map((row, w) => row.map((t, c) => t * (slow.has(`${w}:${c}`) ? TRANSIENT_X : 1) * (straggler[w] ? PERSISTENT_X : 1)));
}

export interface Wait {
  worker: number;
  from: number;
  to: number;
}

export interface WindowRun {
  bound: number;
  /** Iterations that start inside the window, in completion order. */
  spans: Span[];
  /** Intervals in the window during which a worker had finished an iteration and could not start the next. */
  waits: Wait[];
  /** The clock gap (largest worker clock minus smallest) as a step function: [time, gap] from 0. */
  gap: [number, number][];
  /** Gradients pushed by the end of the window, and their delays. */
  applied: number;
  meanDelay: number;
  maxDelay: number;
  /** Waiting time over n times the window. */
  idleFrac: number;
}

/**
 * Runs the protocol on the given device times long enough that every
 * iteration starting in the window has finished, and reports what happened
 * inside the window. Bound 0 is BSP (gradients averaged per clock).
 */
export function windowRun(ms: number[][], bound: number, window: number = WINDOW_MS): WindowRun {
  const n = ms.length;
  const dur = (w: number, c: number): number => ms[w][c] ?? BASE_MS;
  const longest = Math.max(BASE_MS, ...ms.flat());
  let total = n * 16;
  let res = simulate(n, bound, bound === 0, total, dur);
  while (res.wallMs < window + longest) {
    total *= 2;
    res = simulate(n, bound, bound === 0, total, dur);
  }
  const spans = res.spans.filter((sp) => sp.start < window);
  const waits: Wait[] = [];
  for (let w = 0; w < n; w++) {
    const mine = res.spans.filter((sp) => sp.worker === w).sort((a, b) => a.start - b.start);
    let prev = 0;
    for (const sp of mine) {
      if (prev >= window) break;
      if (sp.start - prev > 1e-9) waits.push({ worker: w, from: prev, to: Math.min(sp.start, window) });
      prev = sp.end;
    }
    // No later iteration was granted before the run stopped: the worker waited to the window's end.
    if (prev < window) waits.push({ worker: w, from: prev, to: window });
  }
  const done = spans.filter((sp) => sp.end <= window).sort((a, b) => a.end - b.end);
  const clocks = new Array<number>(n).fill(0);
  const gap: [number, number][] = [[0, 0]];
  for (const sp of done) {
    clocks[sp.worker] += 1;
    const g = Math.max(...clocks) - Math.min(...clocks);
    if (gap[gap.length - 1][0] === sp.end) gap[gap.length - 1][1] = g;
    else gap.push([sp.end, g]);
  }
  const delays = done.map((sp) => sp.delay);
  const idle = waits.reduce((a, x) => a + (x.to - x.from), 0);
  return {
    bound,
    spans,
    waits,
    gap,
    applied: done.length,
    meanDelay: delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : 0,
    maxDelay: delays.length ? Math.max(...delays) : 0,
    idleFrac: idle / (n * window),
  };
}
