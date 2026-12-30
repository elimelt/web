// Five running tasks as their master sees them, and what one copy, started
// now on a normal machine, would do. The same arithmetic as copy_rule.py.

export interface Running {
  name: string;
  gb: number;
  done: number;
  minutes: number;
}
export const TASKS: Running[] = [
  { name: "A", gb: 30, done: 26, minutes: 26 },
  { name: "B", gb: 40, done: 6, minutes: 6 },
  { name: "C", gb: 10, done: 1, minutes: 1 },
  { name: "D", gb: 10, done: 2, minutes: 12 },
  { name: "E", gb: 10, done: 4, minutes: 10 },
];
/** GB a minute, on the machines of this job that have finished tasks. */
export const USUAL = 1;

export const left = (t: Running): number => ((t.gb - t.done) * t.minutes) / t.done;
export const fresh = (t: Running): number => t.gb / USUAL;
export const wins = (t: Running): boolean => fresh(t) < left(t);
/** Minutes until all five are done, with a copy of one of them. */
export const stageEnd = (copied?: string): number =>
  Math.max(...TASKS.map((t) => (t.name === copied ? Math.min(left(t), fresh(t)) : left(t))));
