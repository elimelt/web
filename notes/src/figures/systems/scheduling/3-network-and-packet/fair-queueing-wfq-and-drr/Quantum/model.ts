// Deficit round robin on the same three flows, when one small packet turns up.
import { SMALL } from "../link/cases.ts";
import { fluid, roundRobin, type Turn } from "../link/model.ts";

export const FLUID = fluid(SMALL);
export const TOTAL = SMALL.reduce((s, p) => s + p.size, 0);
export const QUANTA = [100, 200, 300, 500, 700, 1000, 1500, 2000, 3000];
const D = SMALL.at(-1)!.id;

export interface Result {
  quantum: number;
  out: number[];
  turns: Turn[];
  empty: number;
  /** How long after the fluid link the small packet leaves. */
  late: number;
}

export function run(quantum: number, newFirst: boolean): Result {
  const { out, turns } = roundRobin(SMALL, quantum, newFirst);
  return { quantum, out, turns, empty: turns.filter((t) => !t.sent.length).length, late: out[D] - FLUID.finish[D] };
}
