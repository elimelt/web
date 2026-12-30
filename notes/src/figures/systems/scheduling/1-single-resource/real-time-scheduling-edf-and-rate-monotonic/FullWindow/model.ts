// A set of tasks whose last member takes every bit of time the others leave
// it, so any more work anywhere would make it miss. One tick is 0.1 ms.

import { bound, fits, load, simulate, type Block, type Task } from "../shared/schedule.ts";

export const MS = 10;
/** The first task's period stays put; the others range from there to the end of the axis. */
export const FIRST = 10 * MS;
export const LONGEST = 30 * MS;
/** As many as can be dragged with room for the handles; larger sets are only shown. */
export const MOST = 5;

/** The largest cost with which a last task of period t still finishes in time behind `others`. */
export function room(others: Task[], t: number): number {
  const times = new Set([t]);
  for (const x of others) for (let at = x.t; at <= t; at += x.t) times.add(at);
  return Math.max(0, ...[...times].map((at) => at - others.reduce((s, x) => s + Math.ceil(at / x.t) * x.c, 0)));
}

export const fill = (tasks: Task[]): Task[] => {
  const others = tasks.slice(0, -1);
  const { t } = tasks[tasks.length - 1];
  return [...others, { c: room(others, t), t }];
};

const legal = (tasks: Task[]): boolean => {
  const all = fill(tasks);
  return all.every((x) => x.c >= 1) && all.every((x, i) => !i || x.t >= all[i - 1].t) && all[all.length - 1].t <= LONGEST && all[0].t === FIRST && fits(all);
};

/** Moves one cost or period towards a value, stopping where a deadline would be missed. */
export function set(tasks: Task[], i: number, what: "c" | "t", to: number): Task[] {
  let now = tasks;
  const step = Math.sign(to - tasks[i][what]);
  while (step && now[i][what] !== to) {
    const next = now.map((x, k) => (k === i ? { ...x, [what]: x[what] + step } : x));
    if (!legal(next)) break;
    now = next;
  }
  return fill(now);
}

export const START: Task[] = fill([
  { c: 25, t: FIRST },
  { c: 0, t: 23 * MS },
]);

/** Puts one more task in the widest gap between periods, small enough to fit; the same set if none does. */
export function add(tasks: Task[]): Task[] {
  if (tasks.length >= MOST) return tasks;
  let at = 1;
  for (let i = 1; i < tasks.length; i++) if (tasks[i].t - tasks[i - 1].t > tasks[at].t - tasks[at - 1].t) at = i;
  const t = Math.round((tasks[at - 1].t + tasks[at].t) / 2);
  for (let c = MS; c > 0; c--) {
    const next = [...tasks.slice(0, at), { c, t }, ...tasks.slice(at)];
    if (legal(next)) return fill(next);
  }
  return tasks;
}

export const remove = (tasks: Task[]): Task[] => (tasks.length < 3 ? tasks : fill([...tasks.slice(0, -2), tasks[tasks.length - 1]]));

/** The set that reaches the bound: each cost is the gap to the next period. */
export function lightest(n: number): Task[] {
  const t = Array.from({ length: n }, (_, i) => Math.round(FIRST * 2 ** (i / n)));
  return fill(t.map((x, i) => ({ t: x, c: (t[i + 1] ?? 2 * FIRST) - x })));
}

/** What the figure opens on: the lightest pair. */
export const OPENING: Task[] = lightest(2);

export interface View {
  tasks: Task[];
  load: number;
  /** The last task's deadline, the end of the window. */
  end: number;
  blocks: Block[];
  /** Ticks in the window spent on jobs due after it. */
  waited: number;
  /** Within a rounding step of the lowest load any such set can have. */
  floor: boolean;
}

export function view(tasks: Task[]): View {
  const end = tasks[tasks.length - 1].t;
  const blocks = simulate(tasks, "fixed", end);
  return {
    tasks,
    end,
    blocks,
    load: load(tasks),
    waited: blocks.filter((b) => b.deadline > end).reduce((s, b) => s + b.end - b.start, 0),
    floor: load(tasks) < bound(tasks.length) + 0.003,
  };
}
