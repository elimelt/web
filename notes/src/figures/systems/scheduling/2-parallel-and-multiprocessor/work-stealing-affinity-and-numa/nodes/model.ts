// Eight workers on two nodes run a program over an array whose first half lies
// in node 0's memory and second half in node 1's. A piece takes 6 ticks when
// its memory is on the worker's own node and 12 when it is on the other.

import { mulberry32, rangeTree, run, type Run, type Tree } from "../steal.ts";

export const PIECES = 512;
export const HALF = PIECES / 2;
export const NEAR = 6;
export const FAR = 12;

/** Cut in half once, and then at uneven places. */
export const TREE: Tree = rangeTree(PIECES, (lo, hi) => {
  if (hi - lo === PIECES) return 0.5;
  const random = mulberry32(3e6 + lo * 1009 + hi);
  random();
  return 0.15 + 0.7 * random();
});

export const node = (worker: number): number => (worker < 4 ? 0 : 1);
export const home = (call: number): number => (TREE.lo[call] < HALF ? 0 : 1);
export const LEAVES = TREE.lo.map((_, c) => c).filter((c) => TREE.first[c] < 0);

export interface Setting {
  /** Each half of the program begins on the node that has its memory. */
  start: boolean;
  /** All attempts but one in `every` go to the worker's own node. */
  near: boolean;
}

export function once({ start, near }: Setting, seed: number, every = 4): Run {
  const tries = new Array<number>(8).fill(0);
  const victim = (w: number, random: () => number): number => {
    const across = tries[w]++ % every === every - 1;
    const base = (across ? 1 - node(w) : node(w)) * 4;
    if (across) return base + Math.floor(random() * 4);
    const v = base + Math.floor(random() * 3);
    return v >= w ? v + 1 : v;
  };
  const halves = [[TREE.first[0]], [], [], [], [TREE.second[0]], [], [], []];
  return run({ tree: TREE, workers: 8, seed, victim: near ? victim : undefined, start: start ? halves : undefined, cost: (c, w) => (home(c) === node(w) ? NEAR : FAR) });
}

/** The share of the pieces that were read from the other node. */
export const across = (r: Run): number => LEAVES.filter((c) => node(r.by[c]) !== home(c)).length / PIECES;

export function mean(s: Setting, runs = 200, every = 4): { across: number; ticks: number } {
  let a = 0, t = 0;
  for (let k = 1; k <= runs; k++) {
    const r = once(s, k, every);
    a += across(r);
    t += r.ticks;
  }
  return { across: a / runs, ticks: t / runs };
}
