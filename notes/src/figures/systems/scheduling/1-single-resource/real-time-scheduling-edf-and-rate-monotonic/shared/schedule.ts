// Preemptive scheduling of periodic tasks on one processor, in whole ticks.
// Deadlines equal periods, every task is released at 0, and a late job runs
// to completion. Tasks are listed from the shortest period to the longest.

export interface Task {
  /** Processor time each job needs. */
  c: number;
  /** Time between releases, and from a release to its deadline. */
  t: number;
}

export type Policy = "fixed" | "edf";

export interface Block {
  task: number;
  /** Which job of the task, from 0. */
  job: number;
  start: number;
  end: number;
  deadline: number;
}

export function simulate(tasks: Task[], policy: Policy, until: number): Block[] {
  const jobs: { task: number; job: number; deadline: number; left: number }[] = [];
  const blocks: Block[] = [];
  for (let now = 0; now < until; now++) {
    tasks.forEach(({ c, t }, task) => {
      if (now % t === 0 && c > 0) jobs.push({ task, job: now / t, deadline: now + t, left: c });
    });
    const ready = jobs.filter((j) => j.left > 0);
    if (!ready.length) continue;
    const rank = (j: (typeof jobs)[number]) => (policy === "fixed" ? j.task : j.deadline);
    const run = ready.reduce((a, b) => (rank(b) < rank(a) || (rank(b) === rank(a) && b.task === a.task && b.job < a.job) ? b : a));
    run.left--;
    const last = blocks[blocks.length - 1];
    if (last && last.task === run.task && last.job === run.job && last.end === now) last.end = now + 1;
    else blocks.push({ task: run.task, job: run.job, start: now, end: now + 1, deadline: run.deadline });
  }
  return blocks;
}

export const load = (tasks: Task[]): number => tasks.reduce((u, x) => u + x.c / x.t, 0);

/** Liu and Layland's bound for n tasks. */
export const bound = (n: number): number => n * (2 ** (1 / n) - 1);

/** Response-time analysis: each estimate of task i's slowest finish, until it repeats or passes the deadline. */
export function estimates(tasks: Task[], i: number): { steps: number[]; ok: boolean } {
  const steps = [tasks[i].c];
  for (;;) {
    const r = steps[steps.length - 1];
    if (r > tasks[i].t) return { steps, ok: false };
    const next = tasks.slice(0, i).reduce((s, x) => s + Math.ceil(r / x.t) * x.c, tasks[i].c);
    if (next === r) return { steps, ok: true };
    steps.push(next);
  }
}

export const fits = (tasks: Task[]): boolean => tasks.every((_, i) => estimates(tasks, i).ok);
