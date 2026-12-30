// A rule for what to fix, tried on a random thousand of the vulnerabilities
// published in 2026 and on all of them that CISA lists as exploited. The counts
// come from which-hole-first-experiments/summary.py.

import counts from "./counts.json" with { type: "json" };

/** Slot 0 holds those without a score, slot 1 scores from 0 to 0.4, slot 20 those from 9.5 up. */
export const SLOTS = 21;
/** The highest cut the half-point slots can tell apart. */
export const TOP = 9.5;

export interface Rule { cut: number; auto: boolean; total: boolean }
export type Group = "drawn" | "exploited";

const table = (g: Group): [string, number[]][] => Object.entries(counts[g]);
const sum = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);

export const PUBLISHED = counts.published;
export const SIZE: Record<Group, number> = { drawn: sum(table("drawn").map(([, n]) => sum(n))), exploited: sum(table("exploited").map(([, n]) => sum(n))) };

/** A cut of 0 takes everything, also what has no score. */
const inCut = (slot: number, cut: number): boolean => cut === 0 || slot >= 1 + cut * 2;

/** For each slot, how many the rule picks and how many there are. */
export function slots(g: Group, r: Rule): { picked: number; all: number }[] {
  return Array.from({ length: SLOTS }, (_, i) => {
    let picked = 0;
    let all = 0;
    for (const [answers, n] of table(g)) {
      all += n[i];
      if (inCut(i, r.cut) && (!r.auto || answers[0] === "a") && (!r.total || answers[1] === "t")) picked += n[i];
    }
    return { picked, all };
  });
}

export const picked = (g: Group, r: Rule): number => sum(slots(g, r).map((s) => s.picked));

export interface Result { ofHundred: number; fixes: number; caught: number; missed: number; oneIn: number }
export function result(r: Rule): Result {
  const share = picked("drawn", r) / SIZE.drawn;
  const caught = picked("exploited", r);
  const fixes = share * PUBLISHED;
  return { ofHundred: share * 100, fixes, caught, missed: SIZE.exploited - caught, oneIn: caught ? fixes / caught : 0 };
}

/** "9 auto total" is a cut at 9 with both questions asked. */
export function parse(state: string): Rule {
  const [cut, ...asks] = state.split(" ");
  return { cut: Number(cut), auto: asks.includes("auto"), total: asks.includes("total") };
}
