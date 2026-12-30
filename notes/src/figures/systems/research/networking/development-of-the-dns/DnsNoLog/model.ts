// One site's cache over two days. What it keeps is who runs a domain, or that a
// name doesn't exist. While it has that, a lookup doesn't involve the servers at
// the top, though the domain's own server is still asked. Times are minutes.

import log from "../../../../../../../content/systems/research/networking/development-of-the-dns-experiments/log.json" with { type: "json" };

export interface Row { name: string; exists: boolean; at: number[] }
export interface Keep { yes: number; no: number }
export interface Count { yes: number; no: number }

export const LOG: Row[] = log;
export const HOURS = 48;
export const YES = [[0, "not at all"], [60, "an hour"], [2880, "two days"]] as const;
export const NO = [[0, "not at all"], [60, "an hour"], [1440, "a day"]] as const;
export const OPENING: Keep = { yes: 2880, no: 0 };

/** The lookups of one name that find nothing kept. */
export function asked(at: number[], keep: number): number[] {
  let until = -Infinity;
  return at.filter((t) => {
    if (t < until) return false;
    until = t + keep;
    return true;
  });
}

export const keepOf = (row: Row, keep: Keep): number => (row.exists ? keep.yes : keep.no);

const count = (n: (r: Row) => number): Count => {
  const sum = (exists: boolean) => LOG.filter((r) => r.exists === exists).reduce((s, r) => s + n(r), 0);
  return { yes: sum(true), no: sum(false) };
};

export const lookups = (): Count => count((r) => r.at.length);
export const atTheTop = (keep: Keep): Count => count((r) => asked(r.at, keepOf(r, keep)).length);
export const share = (c: Count): number => Math.round((100 * c.no) / (c.yes + c.no));
