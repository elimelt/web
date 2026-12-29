import type { Cycle, Jam } from "./model.ts";

/** Cycles kept for drawing. The healthy run has 22. */
export const LIMIT_SHOWN = 24;

export interface Run {
  jam: Jam;
  end: "returns" | "lost" | "unknown" | "misaligned" | "endless";
  /** The address it was lost at, or asked memory for. */
  at: number;
  /** Instructions finished. */
  n: number;
  cycles: Cycle[];
  /** Registers after each kept cycle, and after the last of all. */
  regs: number[][];
  last: number[];
  mem: Map<number, number>;
}
