// A fourth flow turns up at 3.1 ms. Where should the count of its bytes begin?
import { ABCD, D_AT } from "../link/cases.ts";
import { clockAt, fluid, lateness, lowest, numbers, wire, type Packet } from "../link/model.ts";

export const FLUID = fluid(ABCD);
export const TOTAL = ABCD.reduce((s, p) => s + p.size, 0);
export const CLOCK = clockAt(ABCD, D_AT);
export const MOST = 2500;
export const STEP = 50;
/** End of the number line: the last packet of a flow that starts at MOST. */
export const LAST = MOST + 2000;

export interface Result {
  start: number;
  number: number[];
  out: number[];
  worst: Packet | null;
  by: number;
}

export function run(start: number): Result {
  const s = Math.max(0, Math.min(MOST, Number.isFinite(start) ? start : 0));
  const number = numbers(ABCD, { D: s });
  const out = wire(ABCD, lowest(number));
  const late = lateness(FLUID, out);
  const by = Math.max(...late);
  return { start: s, number, out, worst: by > 0.5 ? ABCD[late.indexOf(by)] : null, by };
}
