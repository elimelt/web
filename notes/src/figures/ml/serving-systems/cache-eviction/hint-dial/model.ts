// Replayed shares for every state of the dial. data.json comes from
// measure.py: each number is a replay of the whole trace, not a curve fit.

import data from "./data.json" with { type: "json" };

export type Kind = "whether" | "when";
export const SIZES = data.gib;
export const LRU = data.lru;
export const BEST = data.best;
const TABLE: Record<Kind, Record<string, number[]>> = { whether: data.whether, when: data.when };
export const LEVELS: Record<Kind, number[]> = {
  whether: Object.keys(data.whether).map(Number).sort((a, b) => a - b),
  when: Object.keys(data.when).map(Number).sort((a, b) => a - b),
};

/** Share reused at each size with a hint of this kind at step `i` of its scale. */
export const told = (kind: Kind, i: number): number[] => TABLE[kind][String(LEVELS[kind][i])];

/** Points gained over LRU, rounded as the page prints them. */
export const gain = (kind: Kind, i: number): number[] => told(kind, i).map((x, k) => Math.round(100 * (x - LRU[k])));

export interface State {
  kind: Kind;
  step: number;
}
/** "whether 20" or "when 3" */
export function parse(state: string): State {
  const [kind, level] = state.split(" ") as [Kind, string];
  const step = LEVELS[kind].indexOf(Number(level));
  if (step < 0) throw new Error(`no such hint: ${state}`);
  return { kind, step };
}
export const START: State = parse("whether 20");
