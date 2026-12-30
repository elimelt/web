// From what size are four threads faster than one core, if starting them costs `start` µs?
// Every time is a recorded median. The four threads' time is what a spinning
// pool took, less the cost of its own empty call, plus `start`.

import data from "./data.json" with { type: "json" };

export const KIB: number[] = data.kib;
export const ONE: number[] = data.one;
export const SPAWNED: number[] = data.spawned;
export const START: { pool: number; create: number; asleep: number } = data.start;
export const MIN = 0.3;
export const MAX = 200;
/** Less than this lead is within the spread of the runs, and counts as a tie. */
export const LEAD = 1.05;

const WORK: number[] = data.four.map((t: number) => Math.max(0, t - data.start.pool));

export const four = (start: number): number[] => WORK.map((w) => w + start);
export const lead = (start: number): number[] => four(start).map((t, i) => ONE[i] / t);

/** Index of the first size at which four threads are clearly faster. */
export const firstWin = (start: number): number => lead(start).findIndex((r) => r >= LEAD);

export function best(start: number): { at: number; times: number } {
  const all = lead(start);
  const times = Math.max(...all);
  return { at: all.indexOf(times), times };
}

export const size = (kib: number): string => (kib < 1024 ? `${kib} KiB` : `${kib / 1024} MiB`);
export const time = (us: number): string => `${us < 10 ? us.toFixed(us < 1 ? 2 : 1) : us.toFixed(0)} µs`;
