// The call tree drawn from the root down. A call is as wide as its range and
// one row high, with its children side by side under it. Neighbours of one
// colour are drawn as one shape, so a tree of thousands of calls stays small.

import type { Tree } from "./steal.ts";

export const deepest = (t: Tree): number => t.depth.reduce((a, b) => Math.max(a, b), 0);

const n = (x: number): string => String(Math.round(x * 100) / 100);

/** One path per colour. `colour` gives a call's class, or null to leave it out. */
export function shapes(t: Tree, width: number, row: number, colour: (call: number) => string | null, gap = 0): string {
  const paths = new Map<string, string[]>();
  const scale = width / t.hi[0];
  const last: { c: string | null; lo: number; hi: number }[] = [];
  const flush = (d: number) => {
    const { c, lo, hi } = last[d];
    if (c === null) return;
    const w = Math.max((hi - lo) * scale - gap, 0.3);
    if (!paths.has(c)) paths.set(c, []);
    paths.get(c)!.push(`M${n(lo * scale)} ${n(d * row)}h${n(w)}v${n(row - (row > 6 ? 1 : 0))}h${n(-w)}z`);
  };
  // Calls come in order, so the calls of one depth come from left to right.
  for (let i = 0; i < t.lo.length; i++) {
    const d = t.depth[i];
    const c = colour(i);
    const l = last[d];
    if (l && l.c === c && l.hi === t.lo[i] && !gap) l.hi = t.hi[i];
    else {
      if (l) flush(d);
      last[d] = { c, lo: t.lo[i], hi: t.hi[i] };
    }
  }
  last.forEach((_, d) => flush(d));
  return [...paths].map(([c, p]) => `<path class="${c}" d="${p.join("")}"/>`).join("");
}
