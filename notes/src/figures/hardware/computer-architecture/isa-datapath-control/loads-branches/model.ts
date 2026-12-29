// 18 Embench programs on two machines. With the delays of the bars above, the
// single-cycle clock is 3 long parts and 2 register steps; the multicycle clock is one long part.
import data from "./mix.json" with { type: "json" };

export interface Program {
  name: string;
  loads: number;
  branches: number;
}
export const PROGRAMS: Program[] = data;
const LONG = 200;

/** Cycles per instruction: 5 for a load, 3 for a conditional branch, 4 for the rest. */
export const cpi = (p: Program): number => 4 + p.loads - p.branches;
export const single = (register: number): number => 3 * LONG + 2 * register;
/** Loads minus branches at which both machines take the same time. */
export const even = (register: number): number => single(register) / LONG - 4;
export const shortWins = (p: Program, register: number): boolean => cpi(p) * LONG < single(register);
