// Mean response time by job size, recorded from the simulations beside the
// note: data.json is written by policy-experiments/make_by_size.py.

import data from "./data.json" with { type: "json" };

export type Key = keyof (typeof data)["mean"];
export const ROWS = data.rows;
export const MEAN = data.mean;

/** Policies with their time for one range of sizes, soonest first. */
export function ranking(row: number, keys: readonly Key[]): { key: Key; time: number; slowdown: number }[] {
  const r = ROWS[row];
  return keys.map((key) => ({ key, time: r.time[key], slowdown: r.time[key] / r.size })).sort((a, b) => a.time - b.time);
}

/** A time in the unit a person would use. */
export function span(s: number): string {
  const two = (x: number): string => (x >= 9.95 ? String(Math.round(x)) : String(Number(x.toPrecision(2))));
  if (s < 0.995) return `${two(s * 1000)} ms`;
  if (s < 99.5) return `${two(s)} s`;
  if (s < 3570) return `${two(s / 60)} min`;
  return `${two(s / 3600)} h`;
}
