// The simulated waits of waits.py as points: the typical wait across, the
// worst 1% up, both on log scales.

import waits from "../../../../../../../content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.json" with { type: "json" };

export const RATE = 3.5;
const all = waits as Record<string, { median: number; worst: number }>;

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
  point("60 s", "whole, shortest first, limit 60"),
  point("20 s", "whole, shortest first, limit 20"),
  point("10 s", "whole, shortest first, limit 10"),
];
/** Arrival order, prompts cut into pieces. */
export const CUT: Point[] = [
  point("2,048", "pieces of 2048"),
  point("1,024", "pieces of 1024"),
  point("512", "pieces of 512"),
];

export const X = { from: 0.15, to: 12, ticks: [0.2, 0.5, 1, 2, 5, 10] };
export const Y = { from: 2, to: 200, ticks: [2, 5, 10, 20, 50, 100, 200] };

const share = (v: number, s: { from: number; to: number }): number => Math.log(v / s.from) / Math.log(s.to / s.from);
/** Place in the plot, in percent from the left and from the top. */
export const place = (p: { median: number; worst: number }): [number, number] => [share(p.median, X) * 100, 100 - share(p.worst, Y) * 100];
