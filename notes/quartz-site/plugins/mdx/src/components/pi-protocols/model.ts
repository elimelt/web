// The priority-inversion figure's model: three periodic tasks under
// preemptive fixed priorities, in discrete time, with mutexes A and B, under
// no protocol, priority inheritance (PIP) and the priority ceiling protocol
// (PCP) of Sha, Rajkumar and Lehoczky (1990). Also response-time analysis with
// the blocking term B_i for PIP and PCP. Nothing here touches the DOM; the
// tests compare it with an independent Python simulator.
//
// Rules, in one-unit slots:
// - Task 0 has the highest priority. A task's jobs are released at
//   offset + n * period; its deadline is the next release. A task's jobs run
//   in order, and late jobs run to completion.
// - Each unit of a job's execution is a cell holding the set of locks the job
//   must hold while executing it. Before a unit, the job acquires the locks the
//   cell needs and does not yet hold, A before B; after it, it releases the
//   locks the next cell does not need (all of them when it finishes).
// - none and PIP: a free lock is granted. PCP: a lock is granted only if it
//   is free and the job's priority is above the ceiling of every lock held by
//   another job (a lock's ceiling is the highest priority of any task using
//   it). A refused job is blocked by the lock's holder, or under PCP by the
//   holder of the lock with the highest ceiling.
// - PIP and PCP: a job runs at the highest priority of itself and every job
//   it blocks, directly or through a chain.
// - In each slot the scheduler runs the highest-priority job that is not
//   blocked, trying jobs in priority order (ties by base priority). If every
//   pending job is blocked, the jobs are deadlocked and the run stops.

export type Lock = "A" | "B";
export const LOCKS: Lock[] = ["A", "B"];
export type Cell = "" | "A" | "B" | "AB";
export const CELLS: Cell[] = ["", "A", "B", "AB"];
export type Protocol = "none" | "pip" | "pcp";
export const PROTOCOLS: Protocol[] = ["none", "pip", "pcp"];

export interface Task {
  name: string;
  offset: number;
  period: number;
  cells: Cell[];
}

export interface JobRun {
  task: number;
  n: number;
  release: number;
  deadline: number;
  finish: number | null;
}

export interface Slot {
  /** Index into jobs of the job that ran, or -1 when idle. */
  job: number;
  task: number;
  /** Locks the running job held during the slot. */
  held: Lock[];
  /** Its effective priority level during the slot (0 is highest). */
  level: number;
  /** For each task, whether its current job was blocked (refused a lock) in this slot. */
  blocked: boolean[];
}

export interface Run {
  slots: Slot[];
  jobs: JobRun[];
  deadlock: number | null;
}

export const needs = (c: Cell): Lock[] => (c === "AB" ? ["A", "B"] : c ? [c] : []);

/** Ceiling of each lock: the highest priority (lowest index) of a task that uses it, or Infinity. */
export function ceilings(tasks: Task[]): Record<Lock, number> {
  const out: Record<Lock, number> = { A: Infinity, B: Infinity };
  tasks.forEach((t, i) => {
    for (const c of t.cells) for (const l of needs(c)) out[l] = Math.min(out[l], i);
  });
  return out;
}

interface Live {
  id: number;
  task: number;
  k: number;
  held: Set<Lock>;
}

export function simulate(tasks: Task[], protocol: Protocol, horizon: number): Run {
  const ceil = ceilings(tasks);
  const jobs: JobRun[] = [];
  const live: Live[] = [];
  const holder: Partial<Record<Lock, Live>> = {};
  const slots: Slot[] = [];
  let deadlock: number | null = null;

  for (let t = 0; t < horizon; t++) {
    tasks.forEach((task, i) => {
      if (t >= task.offset && (t - task.offset) % task.period === 0 && task.cells.length) {
        const n = (t - task.offset) / task.period;
        jobs.push({ task: i, n, release: t, deadline: t + task.period, finish: null });
        live.push({ id: jobs.length - 1, task: i, k: 0, held: new Set() });
      }
    });
    // The current job of each task is its oldest unfinished one.
    const current = tasks.map((_, i) => live.find((j) => j.task === i) ?? null).filter((j): j is Live => j !== null);
    const blockedBy = new Map<Live, Live>();
    const level = (j: Live): number => {
      if (protocol === "none") return j.task;
      let best = j.task;
      // every job blocked by j, directly or through a chain
      const stack = [j];
      const seen = new Set<Live>([j]);
      while (stack.length) {
        const x = stack.pop()!;
        for (const [b, h] of blockedBy) {
          if (h === x && !seen.has(b)) {
            seen.add(b);
            best = Math.min(best, b.task);
            stack.push(b);
          }
        }
      }
      return best;
    };
    const tried = new Set<Live>();
    let runner: Live | null = null;
    for (;;) {
      const cands = current.filter((j) => !tried.has(j));
      if (!cands.length) break;
      cands.sort((a, b) => level(a) - level(b) || a.task - b.task);
      const j = cands[0];
      tried.add(j);
      let ok = true;
      for (const l of needs(tasks[j.task].cells[j.k])) {
        if (j.held.has(l)) continue;
        const h = holder[l];
        if (protocol === "pcp") {
          let sys = Infinity;
          let sysHolder: Live | null = null;
          for (const m of LOCKS) {
            const hm = holder[m];
            if (hm && hm !== j && ceil[m] < sys) {
              sys = ceil[m];
              sysHolder = hm;
            }
          }
          if (h && h !== j) {
            blockedBy.set(j, h);
            ok = false;
            break;
          }
          if (!(level(j) < sys)) {
            blockedBy.set(j, sysHolder!);
            ok = false;
            break;
          }
        } else if (h && h !== j) {
          blockedBy.set(j, h);
          ok = false;
          break;
        }
        j.held.add(l);
        holder[l] = j;
      }
      if (ok) {
        runner = j;
        break;
      }
    }
    const blocked = tasks.map((_, i) => [...blockedBy.keys()].some((b) => b.task === i));
    if (!runner) {
      slots.push({ job: -1, task: -1, held: [], level: -1, blocked });
      if (current.length) {
        deadlock = t;
        break;
      }
      continue;
    }
    slots.push({ job: runner.id, task: runner.task, held: LOCKS.filter((l) => runner!.held.has(l)), level: level(runner), blocked });
    runner.k++;
    const cells = tasks[runner.task].cells;
    const keep = runner.k < cells.length ? new Set(needs(cells[runner.k])) : new Set<Lock>();
    for (const l of [...runner.held]) {
      if (!keep.has(l)) {
        runner.held.delete(l);
        delete holder[l];
      }
    }
    if (runner.k >= cells.length) {
      jobs[runner.id].finish = t + 1;
      live.splice(live.indexOf(runner), 1);
    }
  }
  return { slots, jobs, deadlock };
}

// ---- Critical sections and response-time analysis.

export interface Section {
  lock: Lock;
  start: number;
  length: number;
}

/** The maximal runs of cells in which a task holds each lock. */
export function sections(task: Task): Section[] {
  const out: Section[] = [];
  for (const l of LOCKS) {
    let start = -1;
    task.cells.forEach((c, k) => {
      const has = needs(c).includes(l);
      if (has && start < 0) start = k;
      if (!has && start >= 0) {
        out.push({ lock: l, start, length: k - start });
        start = -1;
      }
    });
    if (start >= 0) out.push({ lock: l, start, length: task.cells.length - start });
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * The blocking bound B_i (Liu, Real-Time Systems, 2000, 8.4 and 8.5).
 * PCP: the longest critical section of a lower-priority task on a lock whose
 * ceiling is at or above task i's priority. PIP: each lower-priority task can
 * block i for one such section, and each lock can block it once, so B_i is the
 * smaller of the two sums. With nested sections PIP's chains can exceed this,
 * so it is reported as null.
 */
export function blocking(tasks: Task[], i: number, protocol: "pip" | "pcp"): number | null {
  const ceil = ceilings(tasks);
  const lower = tasks.map((t, j) => ({ t, j })).filter(({ j }) => j > i);
  const relevant = (s: Section) => ceil[s.lock] <= i;
  if (protocol === "pcp") {
    let b = 0;
    for (const { t } of lower) for (const s of sections(t)) if (relevant(s)) b = Math.max(b, s.length);
    return b;
  }
  if (tasks.some((t) => t.cells.includes("AB"))) return null;
  let byTask = 0;
  for (const { t } of lower) byTask += Math.max(0, ...sections(t).filter(relevant).map((s) => s.length));
  let byLock = 0;
  for (const l of LOCKS) byLock += Math.max(0, ...lower.flatMap(({ t }) => sections(t).filter((s) => s.lock === l && relevant(s)).map((s) => s.length)));
  return Math.min(byTask, byLock);
}

/** R_i = C_i + B_i + sum over higher-priority j of ceil(R_i / T_j) C_j, or null past the deadline. */
export function responseTime(tasks: Task[], i: number, b: number): number | null {
  const c = tasks[i].cells.length;
  let r = c + b;
  for (let iter = 0; iter < 1000; iter++) {
    let next = c + b;
    for (let j = 0; j < i; j++) next += Math.ceil(r / tasks[j].period) * tasks[j].cells.length;
    if (next === r) return r;
    if (next > tasks[i].period) return null;
    r = next;
  }
  return null;
}

/** Slots in which a lower-priority task ran while a job of task i was pending: its inversion. */
export function inversion(run: Run, i: number): number[] {
  const out: number[] = [];
  run.slots.forEach((s, t) => {
    if (s.task <= i) return;
    const pending = run.jobs.some((j) => j.task === i && j.release <= t && (j.finish === null || j.finish > t));
    if (pending) out.push(t);
  });
  return out;
}

// ---- Presets.

const cells = (s: string): Cell[] => s.split(" ").map((x) => (x === "-" ? "" : (x as Cell)));

export const PRESETS: Record<string, { label: string; horizon: number; tasks: Task[] }> = {
  pathfinder: {
    label: "Mars Pathfinder",
    horizon: 20,
    tasks: [
      { name: "bus", offset: 2, period: 8, cells: cells("A -") },
      { name: "comms", offset: 3, period: 20, cells: cells("- - - - - - -") },
      { name: "meteo", offset: 0, period: 20, cells: cells("- A A A -") },
    ],
  },
  chain: {
    label: "Two locks",
    horizon: 20,
    tasks: [
      { name: "high", offset: 3, period: 10, cells: cells("A B -") },
      { name: "medium", offset: 1, period: 20, cells: cells("B B B -") },
      { name: "low", offset: 0, period: 20, cells: cells("A A A -") },
    ],
  },
};

export const cloneTasks = (ts: Task[]): Task[] => ts.map((t) => ({ ...t, cells: [...t.cells] }));
