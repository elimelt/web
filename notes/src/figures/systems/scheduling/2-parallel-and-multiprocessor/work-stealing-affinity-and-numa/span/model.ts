// Four workers on programs of 64 to 4,096 pieces, cut in half or less evenly.
// 90 : 10 means that the first child gets nine tenths and the second waits.

import { rangeTree, run, size, type Run, type Tree } from "../steal.ts";

export const PIECES = [64, 256, 1024, 4096];
export const CUTS = [0.5, 0.7, 0.9, 0.97];
export const WORKERS = 4;
export const RUNS = 100;

const trees = new Map<string, Tree>();
export function tree(pieces: number, cut: number): Tree {
  const key = `${pieces} ${cut}`;
  if (!trees.has(key)) trees.set(key, rangeTree(pieces, cut));
  return trees.get(key)!;
}

export type Rule = "oldest" | "newest";
export const once = (pieces: number, cut: number, rule: Rule = "oldest", seed = 1): Run =>
  run({ tree: tree(pieces, cut), workers: WORKERS, seed, pick: rule === "oldest" ? undefined : (d) => d.length - 1 });

export interface Point { pieces: number; cut: number; work: number; span: number; attempts: number; steals: number }

const means = new Map<string, Point>();
/** One program's mean over 100 runs. The largest take about 50 ms. */
export function mean(pieces: number, cut: number, rule: Rule = "oldest"): Point {
  const key = `${pieces} ${cut} ${rule}`;
  if (!means.has(key)) {
    let attempts = 0, steals = 0;
    for (let s = 1; s <= RUNS; s++) {
      const r = once(pieces, cut, rule, s);
      attempts += r.attempts;
      steals += r.steals.length;
    }
    means.set(key, { pieces, cut, ...size(tree(pieces, cut)), attempts: attempts / RUNS, steals: steals / RUNS });
  }
  return means.get(key)!;
}

export const sweep = (): Point[] => CUTS.flatMap((cut) => PIECES.map((pieces) => mean(pieces, cut)));
