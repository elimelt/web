// One server, whole seconds. ranks.py beside the note is the same scheduler in
// Python; model.test.ts runs both on the same jobs.

export interface Job {
  arrived: number;
  size: number;
  guess: number;
}

/** Which job runs in each second; -1 when none is there. */
export type Slots = number[];

/** MLFQ: 1 s in the top queue, 2 s in the next, then 4, 8, ... */
export const level = (age: number): number => Math.floor(Math.log2(age + 1));

type Rank = (j: { size: number; guess: number; age: number }) => [number, number?];

export const RANKS = {
  FIFO: (j) => [-j.age],
  SJF: (j) => [-j.age, j.size],
  RR: () => [0],
  FB: (j) => [j.age],
  MLFQ: (j) => [level(j.age)],
  SRPT: (j) => [j.size - j.age],
  guessed: (j) => [j.guess - j.age],
  bounce: (j) => [Math.min(Math.abs(j.guess - j.age), j.guess)],
} satisfies Record<string, Rank>;
export type Policy = keyof typeof RANKS;

export function run(jobs: Job[], policy: Policy): Slots {
  const rank: Rank = RANKS[policy];
  const age = jobs.map(() => 0);
  const slots: Slots = [];
  let line: number[] = [];
  let last = -1;
  let left = jobs.length;
  for (let now = 0; left; now++) {
    jobs.forEach((j, i) => j.arrived === now && line.push(i));
    if (last >= 0) line.push(last);
    last = -1;
    let best = -1;
    let low: [number, number?] = [Infinity];
    for (const i of line) {
      const r = rank({ ...jobs[i], age: age[i] });
      if (r[0] < low[0] || (r[0] === low[0] && (r[1] ?? 0) < (low[1] ?? 0))) {
        low = r;
        best = i;
      }
    }
    slots.push(best);
    if (best < 0) continue;
    line = line.filter((i) => i !== best);
    if (++age[best] === jobs[best].size) left--;
    else last = best;
  }
  return slots;
}

/** Lets job j run from second t until it is done; what it pushes aside keeps its order. */
export function pull(slots: Slots, j: number, t: number): Slots {
  const rest = slots.slice(t);
  return [...slots.slice(0, t), ...rest.filter((i) => i === j), ...rest.filter((i) => i !== j)];
}

/** When each job is finished. */
export const finish = (jobs: Job[], slots: Slots): number[] => jobs.map((_, i) => slots.lastIndexOf(i) + 1);

/** Time from arrival to finish, per job. */
export const responses = (jobs: Job[], slots: Slots): number[] => finish(jobs, slots).map((d, i) => d - jobs[i].arrived);

export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** How many jobs are there in each second. */
export function present(jobs: Job[], slots: Slots): number[] {
  const done = finish(jobs, slots);
  return slots.map((_, t) => jobs.filter((j, i) => j.arrived <= t && done[i] > t).length);
}

const jobs = (...spec: [number, number, number?][]): Job[] => spec.map(([arrived, size, guess]) => ({ arrived, size, guess: guess ?? size }));

export const SETS = {
  together: jobs([0, 8], [0, 4], [0, 1]),
  arriving: jobs([0, 9, 2], [1, 5, 6], [2, 1], [3, 1], [8, 2]),
  /** The same arrivals with nothing to tell the jobs apart. */
  equal: jobs([0, 3], [1, 3], [2, 3], [3, 3], [8, 3]),
} as const;
export type SetName = keyof typeof SETS;
