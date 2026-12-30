// Workers that share a parameter server, replayed event by event. It is the
// same rule as sim_ref.py beside the note, and the test checks the two agree
// gradient by gradient.
//
// A worker's clock is the number of gradients it has sent. It may start
// gradient c when no worker's clock is below c - bound. Messages and the
// server's own work take no time.

/** Any number stands for "no bound" as Infinity. */
export const BOUNDS = [0, 1, 3, Infinity] as const;

export const WORKERS = 4;
/** The drawing covers this many ordinary steps. */
export const WINDOW = 15;
export const STALL = 4;
export const MAX_STRETCH = 6;

export interface Gradient {
  worker: number;
  /** Which of the worker's gradients, from 0. */
  step: number;
  start: number;
  end: number;
  /** Updates the server applied between the read and this gradient's own. */
  late: number;
}

/**
 * Runs until `total` gradients have arrived. With `average`, the server turns
 * each round of n gradients into one update, so none of them is late.
 */
export function simulate(n: number, bound: number, average: boolean, total: number, dur: (w: number, step: number) => number): Gradient[] {
  const clock = new Array<number>(n).fill(0);
  const done: Gradient[] = [];
  const waiting = new Set<number>();
  const running: { worker: number; step: number; start: number; end: number; read: number; order: number }[] = [];
  let version = 0;
  let round = 0;
  let order = 0;
  const start = (worker: number, t: number) => {
    const step = clock[worker];
    running.push({ worker, step, start: t, end: t + dur(worker, step), read: version, order: order++ });
  };
  for (let w = 0; w < n; w++) start(w, 0);
  while (done.length < total) {
    running.sort((a, b) => a.end - b.end || a.order - b.order);
    const g = running.shift()!;
    clock[g.worker] += 1;
    done.push({ worker: g.worker, step: g.step, start: g.start, end: g.end, late: average ? 0 : version - g.read });
    if (average) {
      round = (round + 1) % n;
      if (round === 0) version += 1;
    } else version += 1;
    waiting.add(g.worker);
    const slowest = Math.min(...clock);
    for (const w of [...waiting].sort((a, b) => a - b)) {
      if (clock[w] - slowest <= bound) {
        waiting.delete(w);
        start(w, g.end);
      }
    }
  }
  return done;
}

/** The most updates late a gradient can be under a bound: Ho et al.'s rule, counted out. */
export const mostLate = (bound: number, n: number): number => (2 * bound + 1) * (n - 1);

/** Made-up step lengths: one ordinary step, give or take a few percent, the same at every load. */
export function steps(n = WORKERS, count = 80): number[][] {
  let seed = 11;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: n }, () => Array.from({ length: count }, () => 0.92 + 0.16 * rand()));
}
const BASE = steps();

export interface State {
  bound: number;
  /** How many times longer a gradient takes, by "worker:step". */
  stretch: Record<string, number>;
  /** The last worker takes twice as long over everything. */
  slow: boolean;
}

export interface Picture {
  /** Gradients that start inside the window. */
  shown: Gradient[];
  waits: { worker: number; from: number; to: number }[];
  /** Gradients that arrive inside the window. */
  arrived: number;
  latest: number;
  /** Share of the workers' time spent waiting. */
  waited: number;
}

export function picture(s: State): Picture {
  const dur = (w: number, c: number) => (BASE[w][c] ?? 1) * (s.stretch[`${w}:${c}`] ?? 1) * (s.slow && w === WORKERS - 1 ? 2 : 1);
  let total = WORKERS * WINDOW * 2;
  let all = simulate(WORKERS, s.bound, s.bound === 0, total, dur);
  // Long enough that everything that starts inside the window has also ended.
  while (all[all.length - 1].end < WINDOW + 2 * MAX_STRETCH * 1.1) all = simulate(WORKERS, s.bound, s.bound === 0, (total *= 2), dur);
  const shown = all.filter((g) => g.start < WINDOW).sort((a, b) => a.worker - b.worker || a.step - b.step);
  const waits: Picture["waits"] = [];
  for (let w = 0; w < WORKERS; w++) {
    let from = 0;
    for (const g of [...shown.filter((x) => x.worker === w), { start: WINDOW, end: WINDOW }]) {
      if (g.start - from > 1e-9) waits.push({ worker: w, from, to: g.start });
      from = Math.max(from, g.end);
    }
  }
  const arrived = shown.filter((g) => g.end <= WINDOW);
  return {
    shown,
    waits,
    arrived: arrived.length,
    latest: Math.max(...arrived.map((g) => g.late)),
    waited: waits.reduce((a, x) => a + x.to - x.from, 0) / (WORKERS * WINDOW),
  };
}

/** The figure's first state: worker 2 stalls once and everyone keeps in step. */
export const START: State = { bound: 0, stretch: { "1:2": STALL }, slow: false };

/** Reads a state from the text: "stall 3", "slow 0", "slow none". */
export function named(name: string): State {
  const [what, bound] = name.split(" ");
  return { bound: bound === "none" ? Infinity : Number(bound), stretch: what === "stall" ? { ...START.stretch } : {}, slow: what === "slow" };
}
