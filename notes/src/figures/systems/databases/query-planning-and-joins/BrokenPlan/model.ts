// Plans PostgreSQL 16 chose for one query, recorded with their guessed and
// actual row counts by record_plans.py. Nothing is computed here except how
// far apart the two are.

import data from "./data.json" with { type: "json" };

export interface Line { depth: number; step: string; table?: string; guess: number; actual: number; loops: number }
export interface Plan { lines: Line[]; read: number }
export interface State { currency: boolean; language: boolean; index: boolean; stats: boolean }

export const OPENING: State = { currency: true, language: true, index: false, stats: false };

export const key = (s: State): string =>
  ["country", s.currency && "currency", s.language && "language"].filter(Boolean).join("+") + (s.index ? "/index" : "") + (s.stats ? "/stats" : "");

const PLANS = data as Record<string, Plan>;
export const plan = (s: State): Plan => PLANS[key(s)];
export const all = (): [string, Plan][] => Object.entries(PLANS);

/** The most rows any of the recorded plans read, the bar's full width. */
export const MOST = Math.max(...Object.values(PLANS).map((p) => p.read));

/** How many times too low or too high a guess was. Zero rows count as one, as in the planner. */
export function off(l: Line): { times: number; low: boolean } {
  const a = Math.max(1, l.actual);
  const g = Math.max(1, l.guess);
  return { times: a > g ? a / g : g / a, low: a > g };
}

/** The method in the words the note uses. */
export function method(p: Plan): "nested loop" | "hash join" {
  return p.lines[0].step === "Hash Join" ? "hash join" : "nested loop";
}
