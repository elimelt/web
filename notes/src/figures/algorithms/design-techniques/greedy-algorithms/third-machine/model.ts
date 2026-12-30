// Jobs handed out one at a time, each to the first machine where nothing
// overlaps it, and to a new machine where there is none.

export type Job = readonly [start: number, end: number];

/** The smallest list on which sorting by end wastes a machine. */
export const JOBS: Job[] = [[0, 1], [0, 2], [1, 4], [2, 3]];
/** The job whose turn the figure draws. */
export const TURN = 2;

const overlap = (a: Job, b: Job): boolean => a[0] < b[1] && b[0] < a[1];

export function handOut(jobs: Job[], by: "start" | "end"): { machines: number[][]; order: number[] } {
  const [first, then] = by === "start" ? [0, 1] : [1, 0];
  const order = jobs.map((_, i) => i).sort((a, b) => jobs[a][first] - jobs[b][first] || jobs[a][then] - jobs[b][then]);
  const machines: number[][] = [];
  for (const i of order) {
    const free = machines.find((m) => m.every((k) => !overlap(jobs[k], jobs[i])));
    if (free) free.push(i);
    else machines.push([i]);
  }
  return { machines, order };
}

/** The most jobs that ever run at one moment. */
export const mostAtOnce = (jobs: Job[]): number => Math.max(0, ...jobs.map(([t]) => jobs.filter(([s, e]) => s <= t && t < e).length));
