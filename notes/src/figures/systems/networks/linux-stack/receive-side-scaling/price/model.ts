// The recorded runs of `run.sh price`, one JSON object a line, as medians.

export const RULES = [0, 10, 20, 40, 80, 160];
/** Which CPUs the packets were spread over, and how many flows there were. */
export const LINES = { alone: ["0", 64], spread: ["e", 64], single: ["e", 1] } as const;
export type Line = keyof typeof LINES;

interface Run { rules: number; r: { flows: number; routed: number; rps: string; woken: number; offered: number; busy: number[] } }

export const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export const read = (jsonl: string): Run[] => jsonl.trim().split("\n").map((l) => JSON.parse(l) as Run);
export const pick = (runs: Run[], line: Line, rules: number): Run["r"][] =>
  runs.filter((x) => x.rules === rules && x.r.rps === LINES[line][0] && x.r.flows === LINES[line][1]).map((x) => x.r);

/** Millions of packets forwarded a second, for each number of rules. */
export const medians = (runs: Run[], line: Line): number[] =>
  RULES.map((n) => Number((median(pick(runs, line, n).map((r) => r.routed)) / 1e6).toFixed(2)));

/** Every single run, in the same unit. */
export const each = (runs: Run[], line: Line): number[][] => RULES.map((n) => pick(runs, line, n).map((r) => Number((r.routed / 1e6).toFixed(2))));
