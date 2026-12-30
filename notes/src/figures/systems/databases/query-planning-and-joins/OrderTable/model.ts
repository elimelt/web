// System R's table for four tables in a chain: customers, orders, lines,
// products. For every connected set it keeps the cheapest way to make it,
// where a plan costs the rows its joins produce. The sizes come from
// PostgreSQL's guesses or from counting (record_plans.py).

import data from "./data.json" with { type: "json" };

export type Sizes = "guess" | "true";
export const SIZE = data as Record<string, Record<Sizes, number>>;
export const CHAIN = "COLP";
export const SETS = ["CO", "OL", "LP", "COL", "OLP", "COLP"];

export interface Split { left: string; right: string }
/** For a chain, every way to make a set cuts it in two. */
export const splits = (set: string): Split[] => Array.from({ length: set.length - 1 }, (_, i) => ({ left: set.slice(0, i + 1), right: set.slice(i + 1) }));

/** Which cut each set uses, by the length of its left part. */
export type Picks = Record<string, number>;

export function cost(set: string, picks: Picks, by: Sizes): number {
  if (set.length === 1) return 0;
  const cut = picks[set] ?? 1;
  return cost(set.slice(0, cut), picks, by) + cost(set.slice(cut), picks, by) + SIZE[set][by];
}

/** Fills the table from the small sets up. */
export function cheapest(by: Sizes): Picks {
  const picks: Picks = {};
  for (const set of SETS) {
    let best = Infinity;
    for (const { left } of splits(set)) {
      const c = cost(set, { ...picks, [set]: left.length }, by);
      if (c < best) {
        best = c;
        picks[set] = left.length;
      }
    }
  }
  return picks;
}

/** The sets the plan for `set` passes through, first join first. */
export function steps(set: string, picks: Picks): string[] {
  if (set.length === 1) return [];
  const cut = picks[set] ?? 1;
  return [...steps(set.slice(0, cut), picks), ...steps(set.slice(cut), picks), set];
}
