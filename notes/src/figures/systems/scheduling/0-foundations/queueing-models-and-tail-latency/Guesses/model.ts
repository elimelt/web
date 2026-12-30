// Results of five_changes.py, and the scale they are drawn on.

import data from "./data.json" with { type: "json" };

export type Kind = "rare" | "smooth";
export type Change = "today" | "more" | "two" | "one" | "turns" | "hedge";
export interface Result { p50: number; p99: number; p999: number }

export const BUDGET = 20;
export const LOW = 0.5;
export const HIGH = 400;
export const ROWS: [Change, string, string][] = [
  ["today", "Baseline", "16 workers, each with its own queue, chosen at random"],
  ["more", "4 more workers", "otherwise like the baseline"],
  ["two", "Shorter of two", "sample two queues, join the one with fewer requests"],
  ["one", "One queue", "whichever worker is free takes the next request"],
  ["turns", "Round robin", "1 ms of service, then to the back of the worker’s queue"],
  ["hedge", "Hedging", "a second copy after 10 ms, cancelled when the other finishes"],
];

export const result = (kind: Kind, change: Change): Result => data[kind][change];

/** Position of a time on the log scale, in percent. */
export const place = (ms: number): number => (100 * Math.log(Math.min(Math.max(ms, LOW), HIGH) / LOW)) / Math.log(HIGH / LOW);

export const label = (ms: number): string => (ms < 9.95 ? ms.toFixed(1) : String(Math.round(ms)));
