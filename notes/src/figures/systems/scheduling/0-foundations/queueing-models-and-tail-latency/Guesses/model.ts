// Results of five_changes.py, the scale they are drawn on, and what the reader
// has guessed so far.

import data from "./data.json" with { type: "json" };

export type Kind = "rare" | "smooth";
export type Change = "today" | "more" | "two" | "one" | "turns" | "hedge";
export interface Result { p50: number; p99: number; p999: number }

export const BUDGET = 20;
export const LOW = 0.5;
export const HIGH = 400;
export const ROWS: [Change, string, string][] = [
  ["today", "Today", "16 workers, each with its own queue, chosen at random"],
  ["more", "4 more workers", "otherwise as today"],
  ["two", "Shorter of two", "look at two queues, join the one with fewer requests"],
  ["one", "One queue", "whichever worker is free takes the next request"],
  ["turns", "Take turns", "1 ms each, then to the back of the worker’s queue"],
  ["hedge", "Second copy", "to another worker after 10 ms; the loser is cancelled"],
];

export const result = (kind: Kind, change: Change): Result => data[kind][change];

/** Position of a time on the log scale, in percent, and back. */
export const place = (ms: number): number => (100 * Math.log(Math.min(Math.max(ms, LOW), HIGH) / LOW)) / Math.log(HIGH / LOW);
export const time = (percent: number): number => LOW * (HIGH / LOW) ** (Math.min(Math.max(percent, 0), 100) / 100);

export const label = (ms: number): string => (ms < 9.95 ? ms.toFixed(1) : String(Math.round(ms)));

export interface State { kind: Kind; open: Set<Change>; guesses: Map<Change, number> }
export const start = (): State => ({ kind: "rare", open: new Set<Change>(["today", "more"]), guesses: new Map() });
export const isOpen = (s: State, c: Change): boolean => s.kind === "smooth" || s.open.has(c);
export const allOpen = (s: State): boolean => ROWS.every(([c]) => s.open.has(c));
