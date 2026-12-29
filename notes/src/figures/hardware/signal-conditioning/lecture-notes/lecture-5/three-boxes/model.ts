// Three boxes that hold different circuits and can't be told apart from their
// terminals. Every number comes from solving the circuit that is drawn, load included.

import { solve, type Part } from "#lib/schematic.ts";

export type Box = "A" | "B" | "C";
export const BOXES: readonly Box[] = ["A", "B", "C"];

/** What is under each lid. "out" and "0" are the terminals. */
export const INSIDE: Record<Box, readonly Part[]> = {
  A: [
    { id: "source", kind: "V", a: "in", b: "0", value: 9 },
    { id: "r1", kind: "R", a: "in", b: "out", value: 3000 },
  ],
  B: [
    { id: "source", kind: "V", a: "in", b: "0", value: 12 },
    { id: "r1", kind: "R", a: "in", b: "out", value: 4000 },
    { id: "r2", kind: "R", a: "out", b: "0", value: 12000 },
  ],
  C: [
    { id: "source", kind: "I", a: "0", b: "out", value: 0.003 },
    { id: "r1", kind: "R", a: "out", b: "0", value: 3000 },
  ],
};

/** Loads on the slider, in ohms: 0 is a piece of wire, Infinity is nothing at all. */
export const LOADS: readonly number[] = [0, 300, 600, 1000, 1500, 2000, 3000, 4000, 6000, 9000, 15000, 30000, 90000, Infinity];

export interface Reading {
  volts: number;
  amps: number;
  /** Watts that the resistors inside give off, one by one and together. */
  heat: Record<string, number>;
  inside: number;
}

export function read(box: Box, load: number): Reading {
  const parts: Part[] = [...INSIDE[box]];
  if (load === 0) parts.push({ id: "load", kind: "wire", a: "out", b: "0" });
  else if (load < Infinity) parts.push({ id: "load", kind: "R", a: "out", b: "0", value: load });
  const s = solve(parts);
  const heat = Object.fromEntries(INSIDE[box].filter((p) => p.kind === "R").map((p) => [p.id, s.power(p.id)]));
  return {
    volts: s.at("out"),
    amps: load === Infinity ? 0 : s.through("load"),
    heat,
    inside: Object.values(heat).reduce((a, b) => a + b, 0),
  };
}

export interface State {
  load: number;
  /** Loads tried so far, whose dots stay on the plot. */
  tried: readonly number[];
  open: boolean;
}
export const START: State = { load: 6000, tried: [6000], open: false };
export const hang = (s: State, load: number): State => ({ ...s, load, tried: s.tried.includes(load) ? s.tried : [...s.tried, load] });
