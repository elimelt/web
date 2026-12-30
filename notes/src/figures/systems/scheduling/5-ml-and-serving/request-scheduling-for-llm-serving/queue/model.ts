// The simulated waits of waits.py as points: the typical wait across, the
// worst 1% up, both on log scales whose lines are about three times apart.

import waits from "../../../../../../../content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.json" with { type: "json" };

export const RATE = 3.5;
const all = waits as unknown as Record<string, { median: number; worst: number }>;

export interface Point {
  label: string;
  median: number;
  worst: number;
}

const point = (label: string, name: string): Point => {
  const { median, worst } = all[`${name} @${RATE}`];
  return { label, median, worst };
};

export const START = point("arrival order", "whole");
/** Shortest answer first; then nobody waits longer than the limit before going first. */
export const ORDER: Point[] = [
  point("no limit", "whole, shortest first"),
  point("2 min", "whole, shortest first, limit 120"),
  point("30 s", "whole, shortest first, limit 30"),
];
/** Arrival order, prompts cut into pieces. */
export const CUT: Point[] = [
  point("2,048", "pieces of 2048"),
  point("512", "pieces of 512"),
];

export const X = { from: 0.2, to: 15, ticks: [0.3, 1, 3, 10] };
export const Y = { from: 8, to: 1200, ticks: [10, 30, 100, 300, 900] };

const share = (v: number, s: { from: number; to: number }): number => Math.log(v / s.from) / Math.log(s.to / s.from);
/** Place in the plot, in percent from the left and from the top. */
export const place = (p: { median: number; worst: number }): [number, number] => [share(p.median, X) * 100, 100 - share(p.worst, Y) * 100];
