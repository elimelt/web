// Instructions a call takes, by the path it takes: counted in a 7.4 guest (calls-74.txt.gz).
// The first three are the recorded values; the last is fitted by fit.ts.

import type { Step } from "./model.ts";

export function cost(kind: "alloc" | "free", step: Step): number {
  const alloc = kind === "alloc";
  if (step.path === "array") return alloc ? 71 : 74;
  if (step.path === "swap") return 115;
  if (step.path === "store") return step.arrayMade ? 811 : alloc ? 187 : 182;
  return alloc ? 639 + 205 * step.visits + 1039 * step.taken : 2570 + 162 * step.visits + 324 * step.returned;
}
