// Replayed shares for every state of the dial. data.json comes from
// measure.py: each number is a replay of the whole trace, not a curve fit.

import data from "./data.json" with { type: "json" };

/** What a yes does: rank above all text marked no, or make the text count as five minutes younger. */
export type Kind = "ranks" | "lapses";
export const SIZES = data.gib;
export const LRU = data.lru;
export const BEST = data.best;
const TABLE: Record<Kind, Record<string, number[]>> = { ranks: data.ranks, lapses: data.lapses };
/** Percent of requests whose mark is wrong. */
export const LEVELS = Object.keys(data.ranks).map(Number).sort((a, b) => a - b);

/** Share reused at each size with a hint of this kind at step `i` of its scale. */
export const told = (kind: Kind, i: number): number[] => TABLE[kind][String(LEVELS[i])];

/** Points gained over LRU, rounded as the page prints them. */
export const gain = (kind: Kind, i: number): number[] => told(kind, i).map((x, k) => Math.round(100 * (x - LRU[k])));

/** The error rate, in percent, from which plain LRU reuses as much: linear between the replayed levels. */
export function breakEven(kind: Kind, k: number): number | null {
  for (let i = 1; i < LEVELS.length; i++) {
    const [a, b] = [told(kind, i - 1)[k] - LRU[k], told(kind, i)[k] - LRU[k]];
    if (a > 0 && b <= 0) return LEVELS[i - 1] + ((LEVELS[i] - LEVELS[i - 1]) * a) / (a - b);
  }
  return null;
}

export interface State {
  kind: Kind;
  step: number;
}
/** "ranks 20" or "lapses 20" */
export function parse(state: string): State {
  const [kind, level] = state.split(" ") as [Kind, string];
  const step = LEVELS.indexOf(Number(level));
  if (step < 0 || !(kind in TABLE)) throw new Error(`no such hint: ${state}`);
  return { kind, step };
}
export const START: State = parse("ranks 0");
