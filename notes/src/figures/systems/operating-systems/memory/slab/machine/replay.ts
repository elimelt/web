// Runs a recorded sequence of calls through the model. Tests and fit.ts only.

import { Cache, type Obj, type Step } from "./model.ts";
import type { Run } from "./recorded.ts";

export interface Pair {
  kind: "alloc" | "free";
  step: Step;
  row: Run["rows"][number];
  /** The kernel's page and the model's page were the same one so far. */
  samePage: boolean;
}

export function replay(run: Run): { cache: Cache; pairs: Pair[] } {
  const { objects, pages, sheaf, min_partial } = run.shape;
  const cache = new Cache({ objects, pages, sheaf, minPartial: min_partial });
  const held = new Map<number, Obj[]>(); // by the kernel's page
  const ours = new Map<number, number>(); // the kernel's page to the model's
  const pairs = run.rows.map((row): Pair => {
    if (row.kind === "f" || row.kind === "g") {
      const obj = held.get(row.slab)!.pop()!;
      return { kind: "free", step: cache.free(obj), row, samePage: ours.get(row.slab) === obj.slab };
    }
    const { obj, step } = cache.alloc();
    // a frame that went back and was taken again is a new page to the model
    if (!cache.slabs.has(ours.get(row.slab) ?? -1)) ours.set(row.slab, obj.slab);
    held.set(row.slab, [...(held.get(row.slab) ?? []), obj]);
    return { kind: "alloc", step, row, samePage: ours.get(row.slab) === obj.slab };
  });
  return { cache, pairs };
}
