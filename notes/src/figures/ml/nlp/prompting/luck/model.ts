// Two prompts answer the same questions. Only the questions they disagree on
// can tell them apart: the new prompt fixed some and broke others. If the two
// were equally good, each of those would have been a coin toss.

export const QUESTIONS = 50;
export const RIGHT_BEFORE = 30;
export const MOST = 20;

/** Chance of exactly k heads in n tosses, for k = 0..n. */
export function tosses(n: number): number[] {
  let row = [1];
  for (let i = 0; i < n; i++) row = [0, ...row].map((left, k) => (left + (row[k] ?? 0)) / 2);
  return row;
}

/** Chance that equally good prompts would do at least this well. */
export const luck = (fixed: number, broke: number): number => tosses(fixed + broke).slice(fixed).reduce((a, b) => a + b, 0);

/** 100 equally likely replays of the disagreements, as fixed minus broken, lowest first. */
export function replays(n: number): number[] {
  const p = tosses(n);
  const out: number[] = [];
  let k = 0;
  let below = p[0];
  for (let i = 0; i < 100; i++) {
    while ((i + 0.5) / 100 > below && k < n) below += p[++k];
    out.push(2 * k - n);
  }
  return out;
}

export type Cell = "kept" | "broke" | "fixed" | "wrong";

/** The questions, sorted by what the new prompt did to them. */
export const cells = (fixed: number, broke: number): Cell[] =>
  Array.from({ length: QUESTIONS }, (_, i) => (i < broke ? "broke" : i < RIGHT_BEFORE ? "kept" : i < RIGHT_BEFORE + fixed ? "fixed" : "wrong"));

export const clamp = (x: number): number => Math.max(0, Math.min(MOST, Math.round(x) || 0));
