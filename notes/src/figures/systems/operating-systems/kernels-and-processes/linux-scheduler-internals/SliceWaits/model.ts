// One CPU under the pick, placement and preemption rules of Linux 6.18.44's
// kernel/sched/fair.c with default features. Two tasks always want the CPU; a
// third wakes every 10 to 15 ms. Times are µs. eevdf_sim.py is an independent
// version of the same rules, and the tests compare the two run by run.

const WEIGHTS = [
  88761, 71755, 56483, 46273, 36291, 29154, 23254, 18705, 14949, 11916,
  9548, 7620, 6100, 4904, 3906, 3121, 2501, 1991, 1586, 1277,
  1024, 820, 655, 526, 423, 335, 272, 215, 172, 137,
  110, 87, 70, 56, 45, 36, 29, 23, 18, 15,
];
export const TICK = 4000; // HZ=250
export const BASE_SLICE = 2100; // 0.7 ms * (1 + log2(4 CPUs))

export interface Spec {
  nice: number;
  /** Requested slice, 0 for the default. */
  slice: number;
  kind: "hog" | "periodic";
  wakes?: number[];
  work?: number;
}
interface Task {
  i: number;
  w: number;
  slice: number;
  naps: boolean;
  wakes: number[];
  work: number;
  v: number;
  deadline: number;
  lag: number;
  /** Until its v reaches this, a wakeup with an equal or longer slice can't take the CPU. */
  vprot: number;
  queued: boolean;
  /** Asleep but still queued, until V passes it. */
  delayed: boolean;
  seq: number;
  left: number;
  next: number;
  pending: number | null;
  released: number;
  waits: number[];
  finishes: number[];
  debts: number[];
}
export interface Result {
  runs: [task: number, start: number, end: number][];
  /** For every wakeup, µs until the task first runs, and until its work is done. */
  waits: number[][];
  finishes: number[][];
  /** For every time a task falls asleep, how far it is ahead of V, 0 if it isn't. */
  debts: number[][];
}

/** onTime: a waking task's requests end when they are used up, not at the next tick. On 6.18 that
 * happens to a task that keeps reading its own CPU clock, as the measured one did. */
export function simulate(specs: Spec[], horizon: number, tick0 = 0, onTime = false): Result {
  const all: Task[] = specs.map((s, i) => ({
    i, w: WEIGHTS[s.nice + 20], slice: s.slice || BASE_SLICE, naps: s.kind === "periodic", wakes: s.wakes ?? [], work: s.work ?? 0,
    v: 0, deadline: 0, lag: 0, vprot: 0, queued: false, delayed: false, seq: 0, left: 0, next: 0, pending: null, released: 0, waits: [], finishes: [], debts: [],
  }));
  const runs: Result["runs"] = [];
  let tree: Task[] = [];
  let curr = null as Task | null;
  let need = false;
  let now = 0, last = 0, zero = 0, seq = 0;

  const virtual = (x: Task, d: number) => (d * 1024) / x.w;
  const members = () => (curr?.queued ? [...tree, curr] : tree);
  const sums = () => {
    let sum = 0, load = 0;
    for (const x of members()) {
      sum += (x.v - zero) * x.w;
      load += x.w;
    }
    return { sum, load };
  };
  const V = () => {
    const { sum, load } = sums();
    return zero + (load ? sum / load : 0);
  };
  const eligible = (v: number) => {
    const { sum, load } = sums();
    return sum >= (v - zero) * load;
  };
  const advance = () => {
    const m = members();
    if (m.length) zero = Math.max(zero, Math.min(...m.map((x) => x.v)));
  };
  const insert = (x: Task) => {
    x.seq = ++seq;
    tree.push(x);
  };
  const remove = (x: Task) => (tree = tree.filter((y) => y !== x));
  const byDeadline = () => [...tree].sort((a, b) => a.deadline - b.deadline || a.seq - b.seq);
  const shortest = () => Math.min(Infinity, ...tree.map((x) => x.slice));

  function account() {
    const c = curr;
    const d = now - last;
    last = now;
    if (!c || d <= 0) return;
    const r = runs.at(-1);
    if (r && r[0] === c.i && r[2] === now - d) r[2] = now;
    else runs.push([c.i, now - d, now]);
    c.v += virtual(c, d);
    if (c.naps) c.left -= d;
    const used = c.v >= c.deadline;
    if (used) c.deadline = c.v + virtual(c, c.slice);
    advance();
    if (members().length > 1 && (used || c.v >= c.vprot)) need = true;
  }
  function rememberLag(x: Task) {
    const limit = virtual(x, Math.max(x.slice, ...members().map((m) => m.slice)) + TICK);
    x.lag = Math.max(-limit, Math.min(limit, V() - x.v));
  }
  function place(x: Task, first = false) {
    const m = members();
    const load = m.reduce((s, y) => s + y.w, 0);
    x.v = V() - (load ? (x.lag * (load + x.w)) / load : 0);
    x.deadline = x.v + virtual(x, x.slice) / (first ? 2 : 1);
  }
  function pick(protect: boolean): Task | null {
    const n = members().length;
    if (n <= 1) return curr?.queued ? curr : (tree[0] ?? null);
    const c = curr?.queued && eligible(curr.v) ? curr : null;
    if (c && protect && c.v < c.vprot) return c;
    const best = byDeadline().find((x) => eligible(x.v)) ?? null;
    return !best || (c && c.deadline < best.deadline) ? c : best;
  }
  function schedule() {
    need = false;
    for (;;) {
      const x = pick(true);
      if (!x) curr = null;
      if (!x || x === curr) return;
      if (x.delayed) {
        rememberLag(x);
        remove(x);
        x.queued = x.delayed = false;
        x.lag = Math.min(0, x.lag);
        advance();
        continue;
      }
      if (curr?.queued) insert(curr);
      curr = null;
      remove(x);
      const least = Math.min(shortest(), x.slice);
      x.vprot = least === x.slice ? x.deadline : Math.min(x.deadline, x.v + virtual(x, least));
      curr = x;
      if (x.pending !== null) x.waits.push(now - x.pending);
      x.pending = null;
      return;
    }
  }
  function wake(x: Task) {
    x.pending = x.released = x.wakes[x.next++];
    account();
    x.left = x.work;
    if (x.delayed) {
      rememberLag(x);
      if (x.lag > 0) {
        remove(x);
        x.lag = 0;
        place(x);
        insert(x);
      }
      x.delayed = false;
    } else {
      place(x);
      x.queued = true;
      insert(x);
    }
    advance();
    const c = curr;
    if (!c || need) return schedule();
    const short = x.slice < c.slice;
    if (pick(!short) === x) {
      c.vprot = Math.min(c.vprot, c.v);
      return schedule();
    }
    if (short) c.vprot = Math.min(c.vprot, c.v + virtual(c, Math.min(c.slice, shortest())));
  }
  function sleep(c: Task) {
    c.debts.push(eligible(c.v) ? 0 : c.v - V());
    if (eligible(c.v)) {
      rememberLag(c);
      c.queued = false;
    } else {
      c.delayed = true;
      insert(c);
    }
    curr = null;
    advance();
    schedule();
  }

  for (const x of all) {
    if (x.naps) continue;
    place(x, true);
    x.queued = true;
    insert(x);
    if (!curr) schedule();
  }
  let tick = tick0 > 0 ? tick0 : TICK;
  for (;;) {
    const c = curr as Task | null;
    const done = c?.naps ? last + c.left : Infinity;
    let look = Infinity;
    if (onTime && c?.naps && members().length > 1) {
      const stop = c.vprot > c.v ? Math.min(c.deadline, c.vprot) : c.deadline;
      look = last + Math.max(0.5, ((stop - c.v) * c.w) / 1024);
    }
    let due = Infinity;
    let waker: Task | null = null;
    for (const x of all) {
      if (x.naps && x.next < x.wakes.length && ((!x.queued && x.pending === null) || x.delayed) && x.wakes[x.next] < due) {
        due = x.wakes[x.next];
        waker = x;
      }
    }
    now = Math.min(done, due, tick, look);
    if (now > horizon) {
      now = horizon;
      account();
      return { runs, waits: all.map((x) => x.waits), finishes: all.map((x) => x.finishes), debts: all.map((x) => x.debts) };
    }
    if (c && now === done) {
      account();
      c.finishes.push(now - c.released);
      if (c.next < c.wakes.length && c.wakes[c.next] <= now) {
        c.left = c.work;
        c.released = c.wakes[c.next++];
        c.waits.push(now - c.released);
      } else sleep(c);
    } else if (waker && now === due) {
      wake(waker);
    } else {
      account();
      if (need) schedule();
      if (now === tick) tick += TICK;
    }
  }
}

/** mulberry32: the page, the build and the tests see the same wakeups. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), a | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Slices the reader can ask for, in µs. */
export const STOPS = [100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2100, 4000, 8000];
/** CPU per wakeup: 500 µs of work, 20 for waking up and going back to sleep. */
export const WORK = 520;
export const ROWS = 20;
/** Wakeups before the ones drawn, so that lag has settled. */
const WARM = 300;
export const BEFORE = 1000;
export const AFTER = 7000;

export function wakeups(count: number, seed: number): { wakes: number[]; tick0: number } {
  const r = random(seed);
  const wakes: number[] = [];
  for (let t = 300_000; wakes.length < count; ) wakes.push((t += 10_000 + r() * 5_000));
  return { wakes, tick0: r() * TICK };
}
const specs = (slice: number, wakes: number[], work: number): Spec[] => [
  { nice: 0, slice: 0, kind: "hog" },
  { nice: 0, slice: 0, kind: "hog" },
  { nice: 0, slice, kind: "periodic", wakes, work },
];

export interface Row {
  /** Pieces of the window, in µs after the wakeup. */
  runs: [task: number, start: number, end: number][];
  wait: number;
  done: number;
  ticks: number[];
}
/** Twenty wakeups, the same for every slice, cut out around the moment of waking.
 * The seed is one whose twenty rows match the shares of 4,800 at every slice. */
export function rows(slice: number, onTime: boolean, seed = 65): Row[] {
  const { wakes, tick0 } = wakeups(WARM + ROWS, seed);
  const end = wakes[WARM + ROWS - 1] + 40_000;
  const r = simulate(specs(slice, wakes, WORK), end, tick0, onTime);
  return wakes.slice(WARM).map((w, k) => {
    const lo = w - BEFORE, hi = w + AFTER;
    const ticks: number[] = [];
    for (let t = tick0 + Math.ceil((lo - tick0) / TICK) * TICK; t < hi; t += TICK) ticks.push(t - w);
    return {
      wait: r.waits[2][WARM + k],
      done: r.finishes[2][WARM + k],
      ticks,
      runs: r.runs.filter(([, a, b]) => b > lo && a < hi).map(([i, a, b]) => [i, Math.max(a, lo) - w, Math.min(b, hi) - w]),
    };
  });
}

export interface Score {
  /** Share of wakeups that ran at once. */
  atOnce: number;
  /** Mean ms from waking to the end of the work. */
  done: number;
  /** Share of sleeps that begin ahead of the even share, and how far ahead, in ms, on average over all of them. */
  ahead: number;
  debt: number;
}
export function score(slice: number, onTime: boolean, n = 4800, work = WORK, seed = 5): Score {
  const { wakes, tick0 } = wakeups(n, seed);
  const r = simulate(specs(slice, wakes, work), wakes[n - 1] + 60_000, tick0, onTime);
  return {
    atOnce: r.waits[2].filter((x) => x < 1).length / n,
    done: r.finishes[2].reduce((a, x) => a + x, 0) / n / 1000,
    ahead: r.debts[2].filter((x) => x > 0).length / n,
    debt: r.debts[2].reduce((a, x) => a + x, 0) / n / 1000,
  };
}

/** Wakeups whose work ends later than if it had run in one go at once: their share, and by how many ms. */
export function lateness(slice: number, n = 4800, seed = 5): { share: number; mean: number } {
  const { wakes, tick0 } = wakeups(n, seed);
  const r = simulate(specs(slice, wakes, WORK), wakes[n - 1] + 60_000, tick0);
  const late = r.finishes[2].map((x) => x - WORK).filter((x) => x > 1);
  return { share: late.length / n, mean: late.reduce((a, x) => a + x, 0) / late.length / 1000 };
}

/** What Linux 6.18.44 did with about 4,800 wakeups of a task that reads its own CPU clock, from summary.json. */
export const KERNEL: Record<number, { atOnce: number; p99: number }> = {
  100: { atOnce: 0.9722, p99: 2.6 },
  500: { atOnce: 0.9329, p99: 3.52 },
  1000: { atOnce: 0.7553, p99: 5.06 },
  2100: { atOnce: 0.715, p99: 5.82 },
  8000: { atOnce: 0.7679, p99: 9.47 },
};
