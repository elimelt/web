// How long may the line get? The measured server with four requests in
// progress and a first-come queue in front, cut off at different lengths,
// under a quiet load and a rush, with requests at their usual cost and at
// three times that.
import { BASE, CAPACITY, simulate } from "../sim.ts";

export const LENGTHS = [0, 1, 2, 4, 7, 10, 15, 20, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000];
export const LOADS = [1400, 3000];
export const COSTS = [1, 3];
export const SHOWN = 1000;
const FROM = 5;
const TO = 25;

export const capacity = (cost: number): number => CAPACITY / cost;
/** Seconds that whoever joins behind `ahead` others waits for a turn, on average. */
export const wait = (ahead: number, cost: number): number => ahead / capacity(cost);
/** The longest line whose last caller is still there, on average. */
export const useful = (cost: number): number => Math.floor(BASE.patience * capacity(cost));

/** Callers a second answered in time, and turned away because the line was full. */
export interface Outcome {
  inTime: number;
  refused: number;
  late: number;
}

export function run(length: number, cost: number, load: number): Outcome {
  // Whoever is refused has no retry here, so a caller is refused, answered or late.
  const { seconds } = simulate({ policy: "queue", queueMax: length, rate: load, work: BASE.work * cost, duration: TO + 1 });
  const s = seconds.slice(FROM, TO);
  const rate = (f: (x: (typeof s)[number]) => number) => Math.round(s.reduce((a, x) => a + f(x), 0) / s.length);
  const inTime = rate((x) => x.answered);
  const refused = rate((x) => x.refused);
  return { inTime, refused, late: rate((x) => x.callers) - inTime - refused };
}

/** [cost][load][length] */
export type Data = Outcome[][][];
export const compute = (): Data => COSTS.map((c) => LOADS.map((load) => LENGTHS.map((n) => run(n, c, load))));
