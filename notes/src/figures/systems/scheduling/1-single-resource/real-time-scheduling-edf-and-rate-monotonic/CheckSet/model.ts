// Reads a task set from text and applies the tests of the note to it.

import { bound, estimates, load, type Task } from "../shared/schedule.ts";

export const MOST = 8;
const BIGGEST = 100_000;

/** One "cost / period" per line or comma, whole numbers. */
export function parse(text: string): { tasks: Task[]; problem?: string } {
  const tasks: Task[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(\d+)\s*(?:\/|\s|of|:)\s*(\d+)$/.exec(line);
    if (!m) return { tasks: [], problem: `“${line.slice(0, 24)}” isn’t a cost and a period, like 2/5, in whole numbers.` };
    const [c, t] = [Number(m[1]), Number(m[2])];
    if (!c || !t || t > BIGGEST) return { tasks: [], problem: `Costs and periods go from 1 to ${BIGGEST.toLocaleString("en-US")}.` };
    if (c > t) return { tasks: [], problem: `${c}/${t} needs more than the whole processor.` };
    tasks.push({ c, t });
  }
  if (!tasks.length) return { tasks, problem: "Write one task per line, like 2/5." };
  if (tasks.length > MOST) return { tasks: [], problem: `Up to ${MOST} tasks.` };
  return { tasks: tasks.sort((a, b) => a.t - b.t) };
}

export interface Verdict {
  load: number;
  bound: number;
  rows: { task: Task; steps: number[]; ok: boolean }[];
  fixed: boolean;
  edf: boolean;
}

export function check(tasks: Task[]): Verdict {
  const rows = tasks.map((task, i) => ({ task, ...estimates(tasks, i) }));
  const u = load(tasks);
  return { load: u, bound: bound(tasks.length), rows, fixed: rows.every((r) => r.ok), edf: u <= 1 + 1e-9 };
}
