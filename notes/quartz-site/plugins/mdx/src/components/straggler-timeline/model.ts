// One MapReduce-style job on a few workers, simulated tick by tick under four
// speculation policies or with copies chosen by the reader (play). A port of
// straggler-lab/sim.py and policy.py beside the note; the test replays that
// script's outputs and must match exactly.
//
// Time is in ticks. A normal worker does 20 work units per tick and a nominal
// task is 2000 units, so it takes 100 ticks; a slow node does 5 per tick and a
// contention episode divides a worker's speed by 5. Every quantity that
// decides when a task ends is an integer, so the port and the script agree to
// the tick. A slot that frees at the end of a tick is filled at the start of
// the next, by the job's next pending task, or else by the policy.

import { mulberry32 } from "../../shared/random";

export const POLICIES = ["none", "backup", "late", "hedge"] as const;
export type Policy = (typeof POLICIES)[number];
export const SCENARIOS = ["slow-node", "noisy", "skew"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export const NORMAL = 20;
export const TASK = 2000;
export const TICKS_PER_TASK = TASK / NORMAL;

export interface Setup {
  sizes: number[];
  workers: number;
  slow: number[];
  /** Contention episodes per worker as [start, end) tick ranges. */
  episodes: Record<number, [number, number][]>;
}

export interface AttemptRec {
  task: number;
  worker: number;
  start: number;
  end: number;
  spec: boolean;
  won: boolean;
  /** Units completed when it finished or was killed. */
  done: number;
}

export interface Result {
  makespan: number;
  work: number;
  need: number;
  backups: number;
  won: number;
  attempts: AttemptRec[];
}

export interface Params {
  minAge: number;
  lateCap: number;
  latePct: number;
  hedgePct: number;
  hedgeMinDone: number;
}

export const DEFAULTS: Params = { minAge: 30, lateCap: 0.1, latePct: 0.25, hedgePct: 0.95, hedgeMinDone: 10 };

interface Attempt {
  task: Task;
  worker: number;
  start: number;
  spec: boolean;
  done: number;
  reportT: number;
  end: number | null;
  won: boolean;
}

interface Task {
  tid: number;
  units: number;
  attempts: Attempt[];
  finished: number | null;
  firstStart: number | null;
}

/** Linear-interpolation percentile (numpy's default), q in [0, 1]. */
export function percentile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

const progress = (a: Attempt): number => Math.min(1, a.done / a.task.units);
const rate = (a: Attempt): number => {
  const el = a.reportT - a.start;
  return el > 0 ? progress(a) / el : Infinity;
};
const alive = (t: Task): Attempt[] => t.attempts.filter((a) => a.end === null);
const killed = (a: Attempt): boolean => a.end !== null && !a.won;
const attemptRate = (a: Attempt): number => (a.end !== null && a.won ? 1 / (a.end - a.start) : rate(a));
const oldest = (ts: Task[]): Task =>
  ts.reduce((b, t) => {
    const sa = alive(t)[0].start;
    const sb = alive(b)[0].start;
    return sa < sb || (sa === sb && t.tid < b.tid) ? t : b;
  });

class Speculator {
  history: Attempt[] = [];
  readonly cap: number;
  constructor(
    readonly policy: Policy,
    slots: number,
    readonly p: Params,
  ) {
    this.cap = Math.max(1, Math.floor(p.lateCap * slots));
  }

  nodeRates(): Map<number, number> {
    const per = new Map<number, number[]>();
    for (const a of this.history) {
      if (killed(a)) continue;
      const r = attemptRate(a);
      if (!Number.isFinite(r)) continue;
      if (!per.has(a.worker)) per.set(a.worker, []);
      per.get(a.worker)!.push(r);
    }
    const out = new Map<number, number>();
    for (const [w, rs] of per) out.set(w, rs.reduce((x, y) => x + y, 0) / rs.length);
    return out;
  }

  pick(tasks: Task[], pending: number, worker: number, now: number): Task | null {
    if (this.policy === "none" || pending) return null;
    const cands = tasks.filter((t) => t.finished === null && alive(t).length === 1 && alive(t)[0].worker !== worker);
    if (!cands.length) return null;
    if (this.policy === "backup") return oldest(cands);
    if (this.policy === "hedge") {
      const durs = tasks.filter((t) => t.finished !== null).map((t) => t.finished! - t.firstStart!);
      if (durs.length < this.p.hedgeMinDone) return null;
      const thr = percentile(durs, this.p.hedgePct);
      const old = cands.filter((t) => now - alive(t)[0].start > thr);
      return old.length ? oldest(old) : null;
    }
    // LATE
    if (this.history.filter((a) => a.spec && a.end === null).length >= this.cap) return null;
    const nodes = this.nodeRates();
    if (nodes.has(worker) && nodes.size >= 2 && nodes.get(worker)! < percentile([...nodes.values()], this.p.latePct)) return null;
    const rates: number[] = [];
    for (const t of tasks)
      for (const a of t.attempts) {
        if (killed(a)) continue;
        const r = attemptRate(a);
        if (Number.isFinite(r)) rates.push(r);
      }
    if (!rates.length) return null;
    const slow = percentile(rates, this.p.latePct);
    let best: Task | null = null;
    let bestLeft = -1;
    for (const t of cands) {
      const a = alive(t)[0];
      if (now - a.start < this.p.minAge) continue;
      const r = rate(a);
      if (!(r < slow)) continue;
      const left = r > 0 ? (1 - progress(a)) / r : Infinity;
      if (left > bestLeft) {
        best = t;
        bestLeft = left;
      }
    }
    return best;
  }
}

/** Speed of worker w during tick t, in work units. */
export function speed(setup: Setup, w: number, t: number): number {
  const v = setup.slow.includes(w) ? 5 : NORMAL;
  for (const [a, b] of setup.episodes[w] ?? []) if (a <= t && t < b) return Math.max(1, Math.floor(v / 5));
  return v;
}

/** Copies the reader launches by hand, and where the job stops to ask for more. */
export interface Manual {
  /** Copies to launch at the start of tick t, as [task, worker] pairs. */
  choices: Map<number, [number, number][]>;
  /** Pause ticks at which the reader has finished choosing. */
  committed: Set<number>;
  /** The most copies the reader may launch. */
  budget: number;
  /** Stop at the first pause not yet committed; false runs the job to the end. */
  pause: boolean;
}

export interface Live extends AttemptRec {
  units: number;
  running: boolean;
}

export interface Play {
  now: number;
  paused: boolean;
  /** Idle workers at a pause. */
  free: number[];
  /** Tasks that may be copied at a pause: unfinished, with one running attempt. */
  candidates: number[];
  copiesLeft: number;
  attempts: Live[];
  /** The finished job, when it did not pause. */
  result: Result | null;
}

interface Run {
  tasks: Task[];
  t: number;
  makespan: number;
  paused: boolean;
  busy: (Attempt | null)[];
  copies: number;
}

/**
 * The tick loop shared by the policies and the reader. A built-in policy
 * fills an idle worker when no task is left to start. With `manual`, the
 * reader's choices for a tick are launched instead, and the job stops at the
 * start of a tick when a worker has just fallen idle, no task is left to
 * start, copies remain and some task could be copied, unless that tick is
 * committed.
 */
function engine(setup: Setup, policy: Policy, params: Params, manual?: Manual): Run {
  const spec = new Speculator(policy, setup.workers, params);
  const tasks: Task[] = setup.sizes.map((units, tid) => ({ tid, units, attempts: [], finished: null, firstStart: null }));
  const pending = [...tasks];
  const busy: (Attempt | null)[] = new Array(setup.workers).fill(null);
  let t = 0;
  let makespan = 0;
  let left = tasks.length;
  let freedAt = -1;
  let copies = 0;
  const limit = 1e6;
  const launch = (task: Task, w: number, isSpec: boolean) => {
    const a: Attempt = { task, worker: w, start: t, spec: isSpec, done: 0, reportT: t, end: null, won: false };
    if (task.firstStart === null) task.firstStart = t;
    task.attempts.push(a);
    spec.history.push(a);
    busy[w] = a;
  };
  const copyable = (task: Task, w: number) => task.finished === null && alive(task).length === 1 && alive(task)[0].worker !== w;
  while (left > 0 && t < limit) {
    for (let w = 0; w < setup.workers; w++) {
      if (busy[w]) continue;
      if (pending.length) launch(pending.shift()!, w, false);
      else if (!manual) {
        const task = spec.pick(tasks, 0, w, t);
        if (task) launch(task, w, true);
      }
    }
    if (manual && !pending.length) {
      for (const [tid, w] of manual.choices.get(t) ?? []) {
        const task = tasks[tid];
        if (task && w >= 0 && w < setup.workers && !busy[w] && copies < manual.budget && copyable(task, w)) {
          launch(task, w, true);
          copies += 1;
        }
      }
      if (manual.pause && freedAt === t && !manual.committed.has(t) && copies < manual.budget) {
        const free = busy.flatMap((a, w) => (a ? [] : [w]));
        if (tasks.some((task) => free.some((w) => copyable(task, w)))) return { tasks, t, makespan, paused: true, busy, copies };
      }
    }
    t += 1;
    const finished: Attempt[] = [];
    for (let w = 0; w < setup.workers; w++) {
      const a = busy[w];
      if (!a) continue;
      a.done = Math.min(a.task.units, a.done + speed(setup, w, t - 1));
      a.reportT = t;
      if (a.done >= a.task.units) finished.push(a);
    }
    for (const a of finished) {
      if (a.end !== null) continue;
      a.end = t;
      a.won = true;
      a.task.finished = t;
      left -= 1;
      busy[a.worker] = null;
      for (const o of alive(a.task)) {
        o.end = t;
        busy[o.worker] = null;
      }
    }
    if (finished.length) freedAt = t;
    if (left === 0) makespan = t;
  }
  return { tasks, t, makespan, paused: false, busy, copies };
}

function resultOf(setup: Setup, run: Run): Result {
  const attempts: AttemptRec[] = [];
  for (const task of run.tasks)
    for (const a of task.attempts)
      attempts.push({ task: task.tid, worker: a.worker, start: a.start, end: a.end ?? run.t, spec: a.spec, won: a.won, done: a.done });
  const specs = attempts.filter((a) => a.spec);
  return {
    makespan: run.makespan,
    work: attempts.reduce((s, a) => s + a.done, 0),
    need: setup.sizes.reduce((s, x) => s + x, 0),
    backups: specs.length,
    won: specs.filter((a) => a.won).length,
    attempts,
  };
}

export function simulate(policy: Policy, setup: Setup, params: Params = DEFAULTS): Result {
  return resultOf(setup, engine(setup, policy, params));
}

/** The job with the reader's copies, up to its next pause or to the end. */
export function play(setup: Setup, manual: Manual): Play {
  const run = engine(setup, "none", DEFAULTS, manual);
  const attempts: Live[] = [];
  for (const task of run.tasks)
    for (const a of task.attempts)
      attempts.push({
        task: task.tid,
        worker: a.worker,
        start: a.start,
        end: a.end ?? run.t,
        spec: a.spec,
        won: a.won,
        done: a.done,
        units: task.units,
        running: a.end === null,
      });
  const free = run.paused ? run.busy.flatMap((a, w) => (a ? [] : [w])) : [];
  const candidates = run.paused
    ? run.tasks.filter((task) => task.finished === null && alive(task).length === 1 && free.some((w) => w !== alive(task)[0].worker)).map((task) => task.tid)
    : [];
  return {
    now: run.t,
    paused: run.paused,
    free,
    candidates,
    copiesLeft: manual.budget - run.copies,
    attempts,
    result: run.paused ? null : resultOf(setup, run),
  };
}

/**
 * A random job for a scenario, from the page's own seeded generator (the
 * script uses Python's; the test compares the two on recorded setups).
 */
export function scenario(name: Scenario, seed: number, workers = 10, ntasks = 40): Setup {
  const rnd = mulberry32(seed);
  const uniform = (a: number, b: number) => a + (b - a) * rnd();
  const expo = (rateV: number) => -Math.log(1 - rnd()) / rateV;
  const sizes = Array.from({ length: ntasks }, () => Math.round(TASK * uniform(0.9, 1.1)));
  const setup: Setup = { sizes, workers, slow: [], episodes: {} };
  if (name === "slow-node") setup.slow = [Math.floor(rnd() * workers)];
  else if (name === "skew") {
    const idx = Array.from({ length: ntasks }, (_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    for (const i of idx.slice(0, Math.max(1, Math.floor(ntasks / 12)))) sizes[i] *= 4;
  } else if (name === "noisy") {
    // Episodes last one nominal task on average; 8% of time is in one.
    const gap = 0.08 / (TICKS_PER_TASK * 0.92);
    for (let w = 0; w < workers; w++) {
      let x = expo(gap);
      const eps: [number, number][] = [];
      while (x < 2000) {
        const d = expo(1 / TICKS_PER_TASK);
        eps.push([Math.floor(x), Math.floor(x + d) + 1]);
        x += d + expo(gap);
      }
      setup.episodes[w] = eps;
    }
  }
  return setup;
}
