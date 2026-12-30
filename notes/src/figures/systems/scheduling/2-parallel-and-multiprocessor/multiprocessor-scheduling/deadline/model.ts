// Earliest deadline first on two processors, as one queue for both (global) or
// with every task kept on one processor (split). Integer milliseconds.

export interface Task {
  name: string;
  cost: number;
  period: number;
  /** Its processor when the tasks are split. */
  home: number;
}

export const TASKS: Task[] = [
  { name: "A", cost: 2, period: 10, home: 0 },
  { name: "B", cost: 2, period: 10, home: 0 },
  { name: "C", cost: 10, period: 11, home: 1 },
];

export interface Slot {
  cpu: number;
  task: string;
  from: number;
  to: number;
}

export interface Plan {
  slots: Slot[];
  late: { task: string; due: number; done: number }[];
}

export function edf(tasks: Task[], cpus: number, until: number, split: boolean): Plan {
  interface Job { task: Task; due: number; left: number; cpu: number }
  let jobs: Job[] = [];
  const slots: Slot[] = [];
  const late: Plan["late"] = [];
  for (let t = 0; t < until; t++) {
    for (const task of tasks) if (t % task.period === 0) jobs.push({ task, due: t + task.period, left: task.cost, cpu: -1 });
    const waiting = [...jobs].sort((a, b) => a.due - b.due);
    const chosen: (Job | undefined)[] = Array(cpus).fill(undefined);
    if (split) for (let c = 0; c < cpus; c++) chosen[c] = waiting.find((j) => j.task.home === c);
    else {
      const picks = waiting.slice(0, cpus);
      // A job that is already on a processor stays there.
      for (const j of picks) if (j.cpu >= 0 && !chosen[j.cpu]) chosen[j.cpu] = j;
      for (const j of picks) if (!chosen.includes(j)) chosen[chosen.indexOf(undefined)] = j;
    }
    chosen.forEach((j, cpu) => {
      if (!j) return;
      j.cpu = cpu;
      j.left--;
      const last = slots.findLast((s) => s.cpu === cpu);
      if (last && last.task === j.task.name && last.to === t && j.left < j.task.cost - 1) last.to++;
      else slots.push({ cpu, task: j.task.name, from: t, to: t + 1 });
      if (!j.left && t + 1 > j.due) late.push({ task: j.task.name, due: j.due, done: t + 1 });
    });
    jobs = jobs.filter((j) => j.left);
  }
  return { slots, late };
}
