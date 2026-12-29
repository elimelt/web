// Fits the instruction counts of the calls that reach the pages; prints them for cost.ts.
//   node fit.ts

import { replay, type Pair } from "./replay.ts";
import { runs } from "./recorded.ts";

export const features = (p: Pair): number[] => [1, p.step.visits, p.step.taken + p.step.returned];

export function solve(rows: { x: number[]; y: number }[]): number[] {
  const n = rows[0].x.length;
  const a = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => rows.reduce((t, r) => t + r.x[i] * r.x[j], 0)), rows.reduce((t, r) => t + r.x[i] * r.y, 0)]);
  for (let i = 0; i < n; i++) {
    const p = a.slice(i).reduce((b, r, k) => (Math.abs(r[i]) > Math.abs(a[b][i]) ? i + k : b), i);
    [a[i], a[p]] = [a[p], a[i]];
    for (let r = 0; r < n; r++) if (r !== i) a[r] = a[r].map((v, k) => v - (a[r][i] / a[i][i]) * a[i][k]);
  }
  return a.map((r, i) => r[n] / r[i]);
}

if (process.argv[1]?.endsWith("fit.ts")) {
  const all = runs("74").filter((r) => r.shape.size === 192).flatMap((r) => replay(r).pairs).filter((p) => !p.row.interrupted);
  for (const kind of ["alloc", "free"] as const)
    for (const path of ["array", "swap", "store", "slabs"] as const) {
      const of = all.filter((p) => p.kind === kind && p.step.path === path);
      const c = of.map((p) => p.row.cost).sort((a, b) => a - b);
      if (!c.length) continue;
      console.log(kind, path, "n", c.length, "min", c[0], "median", c[c.length >> 1], "max", c.at(-1), "mean", (c.reduce((a, b) => a + b, 0) / c.length).toFixed(1));
      if (path === "slabs") console.log("  fit", solve(of.map((p) => ({ x: features(p), y: p.row.cost }))).map((v) => v.toFixed(0)).join(" "));
    }
}
