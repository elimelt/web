// The measured errors, written by shape.py from an hour of real page views.

import data from "../../../../../../content/algorithms/probabilistic/sketch-experiments/shape.json" with { type: "json" };

/** `typical` is the median page's error, `worst` the worst page's in each table built. */
export interface Shape { rows: number; width: number; typical: number; worst: number[]; over: number }

export const PAGES = data.pages;
export const VIEWS = data.views;
export const LARGEST = data.largest;
export const TABLES = data.tables;
export const SHAPES: Shape[] = data.shapes;

/** One axis for all five, in views too many: 300 to 500,000, logarithmic. */
const [LO, HI] = [300, 500_000];
export const TICKS = [1_000, 10_000, 100_000];
export const across = (views: number): number => (Math.log(views / LO) / Math.log(HI / LO)) * 100;

/** Dots nearer than a dot is wide form one pile: its place, and how many. */
export function piles(worst: number[], near = 1.4): { at: number; size: number }[] {
  const groups: number[][] = [];
  for (const x of [...worst].sort((a, b) => a - b).map(across)) {
    const last = groups.at(-1);
    if (last && x - last[0] < near) last.push(x);
    else groups.push([x]);
  }
  return groups.map((g) => ({ at: g.reduce((a, b) => a + b) / g.length, size: g.length }));
}

/** Tables in which some page met the Main Page in every row. */
export const met = (s: Shape): number => s.worst.filter((w) => w >= LARGEST).length;
