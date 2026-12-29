// The most valuable set of disjoint jobs in two passes. The first goes through
// the jobs in order of end and adds a pin where the pins inside a job fall short
// of its value. The second goes back over the pins and keeps the jobs that fit.

export const HOURS = 12;
export const TOP = 12;

export interface Job {
  start: number;
  end: number;
  value: number;
}
/** Stands just before `at`, and was added for `job`. */
export interface Pin {
  at: number;
  price: number;
  job: number;
}

export function solve(jobs: Job[]): { pins: Pin[]; kept: number[]; total: number; worth: number } {
  const order = jobs.map((_, i) => i).sort((a, b) => jobs[a].end - jobs[b].end);
  const pins: Pin[] = [];
  for (const i of order) {
    const { start, end, value } = jobs[i];
    const paid = pins.reduce((sum, p) => (p.at > start ? sum + p.price : sum), 0);
    if (paid < value) pins.push({ at: end, price: value - paid, job: i });
  }
  const kept: number[] = [];
  let free = Infinity;
  for (const { at, job } of pins.toReversed()) {
    if (at > free) continue;
    kept.unshift(job);
    free = jobs[job].start;
  }
  return { pins, kept, total: pins.reduce((sum, p) => sum + p.price, 0), worth: kept.reduce((sum, i) => sum + jobs[i].value, 0) };
}

/** "0-3:4 1-5:2", start, end and value */
export const parse = (state: string): Job[] =>
  state.split(" ").map((j) => {
    const [start, end, value] = j.split(/[-:]/).map(Number);
    return { start, end, value };
  });

export const OPENING = "0-3:3 1-5:4 5-8:2 4-10:6 9-12:2";
