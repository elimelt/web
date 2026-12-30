// A caller for the model: it holds objects, frees them in some order, and remembers what
// each call cost. The costs are counted instructions, fitted in cost.ts.

import { Cache, type Obj, type Shape, type Step } from "./model.ts";
import { cost } from "./cost.ts";

export const NAMES: Shape = { objects: 21, pages: 1, sheaf: 60, minPartial: 5 };
export const MOST = 2100; // objects the caller may hold: 100 pages

export type Order = "oldest" | "newest" | "random";
export interface Call {
  kind: "alloc" | "free";
  step: Step;
  cost: number;
}

export class Caller {
  cache = new Cache(NAMES);
  held: Obj[] = [];
  calls: Call[] = [];
  private seed = 5;

  private pick(order: Order): number {
    if (order === "oldest") return 0;
    if (order === "newest") return this.held.length - 1;
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0;
    return Math.floor((this.seed / 2 ** 32) * this.held.length);
  }

  /** Allocates n objects, or frees -n of them. Stops at the limits. */
  go(n: number, order: Order = "oldest"): void {
    for (; n > 0 && this.held.length < MOST; n--) {
      const { obj, step } = this.cache.alloc();
      this.held.push(obj);
      this.calls.push({ kind: "alloc", step, cost: cost("alloc", step) });
    }
    for (; n < 0 && this.held.length; n++) {
      const [obj] = this.held.splice(this.pick(order), 1);
      const step = this.cache.free(obj);
      this.calls.push({ kind: "free", step, cost: cost("free", step) });
    }
  }

  /** Runs words such as "+600 -600random". */
  script(words: string): void {
    for (const w of words.trim().split(/\s+/)) {
      const m = /^([+-]\d+)(oldest|newest|random)?$/.exec(w);
      if (m) this.go(Number(m[1]), (m[2] as Order) ?? "oldest");
    }
  }

  /** For every page: objects the caller holds, and objects waiting in an array. */
  pages(): { held: number; waiting: number }[] {
    const count = (list: Obj[]) => {
      const m = new Map<number, number>();
      for (const o of list) m.set(o.slab, (m.get(o.slab) ?? 0) + 1);
      return m;
    };
    const { main, spare, full, slabs } = this.cache;
    const held = count(this.held);
    const waiting = count([...main, ...(spare ?? []), ...full.flat()]);
    return [...slabs.keys()].sort((a, b) => a - b).map((id) => ({ held: held.get(id) ?? 0, waiting: waiting.get(id) ?? 0 }));
  }
}
