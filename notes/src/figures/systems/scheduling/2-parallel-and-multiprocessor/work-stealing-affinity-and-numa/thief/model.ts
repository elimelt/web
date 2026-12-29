// A run of two workers that stops whenever one of them can steal, so that the
// reader can say what it takes. A run is replayed from the start each time:
// the choices so far are all there is to remember.

import { mulberry32, rangeTree, run, type Run, type Tree } from "../steal.ts";

/** 64 pieces, cut again and again at uneven places. */
export const TREE: Tree = rangeTree(64, (lo, hi) => {
  const random = mulberry32(2e6 + lo * 1009 + hi);
  random();
  return 0.15 + 0.7 * random();
});

/** A choice is a place in the victim's deque, 0 the oldest. A lone task is no choice. */
export function play(choices: number[]): Run {
  let i = 0;
  return run({ tree: TREE, workers: 2, pick: (deque) => (deque.length < 2 ? 0 : i < choices.length ? choices[i++] : null) });
}

/** Goes on from `choices` with one rule until the program is done. */
export function auto(rule: "oldest" | "newest", choices: number[] = []): number[] {
  const all = [...choices];
  for (;;) {
    const r = play(all);
    if (r.waiting < 0) return all;
    all.push(rule === "oldest" ? 0 : r.deques[1 - r.waiting].length - 1);
  }
}

/** Ticks of work that worker w got out of its last theft, once it is out again. */
export function kept(r: Run, w: number): number | null {
  const last = r.steals.filter((s) => s.thief === w).at(-1);
  if (!last) return null;
  // It took the task in one tick and began on it in the next. Failed attempts since don't count.
  let end = last.tick;
  r.by.forEach((by, c) => {
    if (by === w && r.at[c] > end) end = r.at[c];
  });
  return end - last.tick;
}
