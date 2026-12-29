// Nine tasks and the workers who share them. A free worker takes the first
// task on the list that can start. Checked against nine_tasks.py in
// DAGs-experiments, which also ran all 362,880 lists in each setting.

export interface Setting {
  workers: 3 | 4;
  /** Every task takes an hour less. */
  shorter: boolean;
  /** Tasks 5 and 6 no longer wait for 4. */
  dropped: boolean;
  list: number[];
}

export const HOURS = [3, 2, 2, 2, 4, 4, 4, 4, 9];
export const ARROWS: [number, number][] = [[1, 9], [4, 5], [4, 6], [4, 7], [4, 8]];
export const IN_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9];
/** By the hours from a task's start to the end of the longest chain it heads. The same in every setting. */
export const CHAIN_FIRST = [1, 9, 4, 5, 6, 7, 8, 2, 3];
/** One of the lists that takes three workers 18 hours. */
export const SLOW = [2, 3, 4, 5, 6, 7, 1, 8, 9];
export const START: Setting = { workers: 3, shorter: false, dropped: false, list: IN_ORDER };

export const isDropped = (s: Setting, [, to]: [number, number]): boolean => s.dropped && (to === 5 || to === 6);
export const arrows = (s: Setting): [number, number][] => ARROWS.filter((a) => !isDropped(s, a));
export const hours = (s: Setting, task: number): number => HOURS[task - 1] - (s.shorter ? 1 : 0);

export interface Job {
  task: number;
  worker: number;
  start: number;
  end: number;
}

export function run(s: Setting): { jobs: Job[]; end: number } {
  const after = arrows(s);
  const jobs: Job[] = [];
  const free = Array.from({ length: s.workers }, () => 0); // when each worker is next free
  const endOf = (t: number) => jobs.find((j) => j.task === t)?.end ?? Infinity;
  for (let now = 0; jobs.length < s.list.length; now++) {
    for (let worker = 0; worker < s.workers; worker++) {
      if (free[worker] > now) continue;
      const task = s.list.find((t) => endOf(t) === Infinity && after.every(([u, v]) => v !== t || endOf(u) <= now));
      if (!task) break;
      free[worker] = now + hours(s, task);
      jobs.push({ task, worker, start: now, end: free[worker] });
    }
  }
  return { jobs, end: Math.max(...free) };
}

/** 1 and then 9. In every setting some list ends as soon as this chain does. */
export const chain = (s: Setting): number => hours(s, 1) + hours(s, 9);

/** The slowest of all lists, by workers, shorter and dropped. */
const SLOWEST: Record<string, number> = { "300": 18, "301": 18, "310": 14, "311": 14, "400": 15, "401": 16, "410": 12, "411": 13 };
export const slowest = (s: Setting): number => SLOWEST[`${s.workers}${+s.shorter}${+s.dropped}`];

export const toFront = (list: number[], task: number): number[] => [task, ...list.filter((t) => t !== task)];
export const same = (a: number[], b: number[]): boolean => a.join() === b.join();

/** The setting a phrase in the text names, such as "4 chain". It starts from the opening one. */
export function named(words: string): Setting {
  const s: Setting = { ...START };
  for (const w of words.split(" ")) {
    if (w === "4") s.workers = 4;
    else if (w === "shorter") s.shorter = true;
    else if (w === "dropped") s.dropped = true;
    else if (w === "chain") s.list = CHAIN_FIRST;
    else if (w === "slow") s.list = SLOW;
    else if (w !== "3") throw new Error(`nine-tasks: no setting "${w}"`);
  }
  return s;
}
