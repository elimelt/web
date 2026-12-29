// One join, recorded at many sizes: 10 million orders in no particular
// order, k of 1 million customers. `cost` is PostgreSQL's own estimate by the
// number of customers it expects, `ms` the median time by the number there
// were. data.json is cut from join-experiments by make_figure_data.py.

import data from "./data.json" with { type: "json" };

export type Method = "loop" | "hash";
export type Price = "4" | "1.1";
export interface Point { k: number; loop: number; hash: number }

export const COST = data.cost as Record<Price, Point[]>;
export const MS = data.ms as Point[];
export const MIN = 100;
export const MAX = 1_000_000;
export const NAME: Record<Method, string> = { loop: "nested loop", hash: "hash join" };

/** Reads a recorded curve at k, straight between points on log scales. */
export function at(points: Point[], m: Method, k: number): number {
  let i = points.findIndex((p) => p.k >= k);
  if (i < 0) i = points.length - 1;
  const b = points[i];
  const a = points[Math.max(0, i - 1)];
  if (b.k === k || a === b) return b[m];
  const t = Math.log(k / a.k) / Math.log(b.k / a.k);
  return Math.exp(Math.log(a[m]) + t * Math.log(b[m] / a[m]));
}

export const cheaper = (points: Point[], k: number): Method => (at(points, "loop", k) <= at(points, "hash", k) ? "loop" : "hash");

/** The size at which the hash join takes over, for the shaded bands. */
export function crossing(points: Point[]): number {
  let lo = MIN;
  let hi = MAX;
  for (let i = 0; i < 60; i++) {
    const mid = Math.sqrt(lo * hi);
    if (cheaper(points, mid) === "loop") lo = mid;
    else hi = mid;
  }
  return Math.sqrt(lo * hi);
}

export interface State { guess: number; truth: number; price: Price }
export const OPENING: State = { guess: 2427, truth: 20000, price: "4" };

export interface Outcome { pick: Method; best: Method; ms: number; other: number }

/** The plan is picked at the guess and paid for at the truth. */
export function run(s: State): Outcome {
  const pick = cheaper(COST[s.price], s.guess);
  const loop = at(MS, "loop", s.truth);
  const hash = at(MS, "hash", s.truth);
  return { pick, best: loop <= hash ? "loop" : "hash", ms: pick === "loop" ? loop : hash, other: pick === "loop" ? hash : loop };
}

/** Where k falls across the plot, 0 to 1, and back. */
export const xOf = (k: number): number => Math.log(k / MIN) / Math.log(MAX / MIN);
export const kOf = (x: number): number => {
  const k = MIN * (MAX / MIN) ** x;
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(k)) - 1);
  return Math.min(MAX, Math.max(MIN, Math.round(k / unit) * unit));
};
