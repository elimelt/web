// The measured recall of three update rules. data.json is a copy of recall.json
// from the experiments; a test compares them.

import data from "./data.json" with { type: "json" };

export type Rule = "sum" | "decay" | "delta";
export type Setting = "own" | "reused";
export const RULES: Rule[] = ["sum", "decay", "delta"];
export const SETTINGS: Setting[] = ["own", "reused"];
export const WRITES = [16, 32, 64, 96, 128];
export const LONGEST = 128;
/** The figure opens on the longest sequence. */
export const START = WRITES.length - 1;

interface Row {
  all: Record<string, number>;
  by_age: Record<Rule, number[]>;
}
const row = (s: Setting, step: number): Row => (data[s] as unknown as Record<string, Row>)[String(WRITES[step])];

/** Share of all pairs recalled. */
export const overall = (s: Setting, step: number, rule: Rule): number => row(s, step).all[rule];

/** Points of a curve: the middle of each range of ages, and the share recalled there. */
export const curve = (s: Setting, step: number, rule: Rule): { age: number; share: number }[] =>
  row(s, step).by_age[rule].map((share, i) => ({ age: (data.bins[i] + data.bins[i + 1] - 1) / 2, share }));
