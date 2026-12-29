// Five circuits for one truth table, as netlists that can be run, priced and
// drawn. The first four are gates; the last is transistors. No DOM here.

import { transistors, type GateKind } from "#lib/gates.ts";

export type Bit = 0 | 1;
export type Input = "A" | "B" | "C";
export type Inputs = Record<Input, Bit>;
export const INPUTS: Input[] = ["A", "B", "C"];

export const inputsOf = (row: number): Inputs => ({ A: ((row >> 2) & 1) as Bit, B: ((row >> 1) & 1) as Bit, C: (row & 1) as Bit });
export const rowOf = (v: Inputs): number => v.A * 4 + v.B * 2 + v.C;
export const majority = (v: Inputs): Bit => (v.A + v.B + v.C >= 2 ? 1 : 0);

/** One gate; oai21 is NOT((x + y)·z), built as a single gate. */
export interface Cell {
  kind: GateKind | "oai21";
  in: string[];
  out: string;
}

export type GateStep = "minterms" | "pairs" | "nand" | "factored";
export type Step = GateStep | "transistors";
export const STEPS: Step[] = ["minterms", "pairs", "nand", "factored", "transistors"];

const pairs = (kind: GateKind): Cell[] => [
  { kind, in: ["A", "B"], out: "ab" },
  { kind, in: ["A", "C"], out: "ac" },
  { kind, in: ["B", "C"], out: "bc" },
];

export const NETLISTS: Record<GateStep, Cell[]> = {
  minterms: [
    { kind: "not", in: ["A"], out: "A'" },
    { kind: "not", in: ["B"], out: "B'" },
    { kind: "not", in: ["C"], out: "C'" },
    { kind: "and", in: ["A'", "B", "C"], out: "m3" },
    { kind: "and", in: ["A", "B'", "C"], out: "m5" },
    { kind: "and", in: ["A", "B", "C'"], out: "m6" },
    { kind: "and", in: ["A", "B", "C"], out: "m7" },
    { kind: "or", in: ["m3", "m5", "m6", "m7"], out: "M" },
  ],
  pairs: [...pairs("and"), { kind: "or", in: ["ab", "ac", "bc"], out: "M" }],
  nand: [...pairs("nand"), { kind: "nand", in: ["ab", "ac", "bc"], out: "M" }],
  factored: [
    { kind: "nand", in: ["A", "C"], out: "ac" },
    { kind: "oai21", in: ["A", "C", "B"], out: "rest" },
    { kind: "nand", in: ["ac", "rest"], out: "M" },
  ],
};

export function run(cells: Cell[], v: Inputs): Record<string, Bit> {
  const net: Record<string, Bit> = { ...v };
  for (const c of cells) {
    const x = c.in.map((n) => net[n]);
    const all = x.every(Boolean);
    const any = x.some(Boolean);
    const y = {
      and: all,
      nand: !all,
      or: any,
      nor: !any,
      not: !x[0],
      buf: !!x[0],
      xor: x[0] !== x[1],
      xnor: x[0] === x[1],
      oai21: !((x[0] || x[1]) && x[2]),
    }[c.kind];
    net[c.out] = y ? 1 : 0;
  }
  return net;
}

export const cellCost = (c: Cell): number => (c.kind === "oai21" ? 6 : transistors(c.kind, c.in.length));

/** Gates on the longest path from an input to the output. */
export function levels(cells: Cell[]): number {
  const at: Record<string, number> = { A: 0, B: 0, C: 0 };
  for (const c of cells) at[c.out] = 1 + Math.max(...c.in.map((n) => at[n]));
  return at.M;
}

/** An nMOS conducts when its gate is 1, a pMOS when it is 0. */
export interface Mos {
  type: "n" | "p";
  gate: string;
  ends: [string, string];
}

/** Ten transistors make NOT M on the node "no"; two more invert it. */
export const MIRROR: Mos[] = [
  { type: "p", gate: "B", ends: ["1", "u"] },
  { type: "p", gate: "A", ends: ["u", "no"] },
  { type: "p", gate: "A", ends: ["1", "v"] },
  { type: "p", gate: "B", ends: ["1", "v"] },
  { type: "p", gate: "C", ends: ["v", "no"] },
  { type: "n", gate: "A", ends: ["no", "x"] },
  { type: "n", gate: "B", ends: ["x", "0"] },
  { type: "n", gate: "C", ends: ["no", "y"] },
  { type: "n", gate: "A", ends: ["y", "0"] },
  { type: "n", gate: "B", ends: ["y", "0"] },
  { type: "p", gate: "no", ends: ["1", "M"] },
  { type: "n", gate: "no", ends: ["M", "0"] },
];

export interface Switched {
  /** Value of each node; null where no conducting path reaches it. */
  node: Record<string, Bit | null>;
  /** Whether each transistor conducts. */
  on: boolean[];
}

/** Which nodes the two supplies reach through conducting transistors. */
export function conduct(mos: Mos[], v: Inputs): Switched {
  const node: Record<string, Bit | null> = { "0": 0, "1": 1, ...v };
  for (const m of mos) for (const e of m.ends) node[e] ??= null;
  let on: boolean[] = [];
  for (let again = true; again; ) {
    again = false;
    on = mos.map((m) => node[m.gate] !== null && (node[m.gate] === 1) === (m.type === "n"));
    mos.forEach((m, i) => {
      if (!on[i]) return;
      for (const [from, to] of [m.ends, [...m.ends].reverse()]) {
        if (node[from] === null) continue;
        if (node[to] === null) {
          node[to] = node[from];
          again = true;
        } else if (node[to] !== node[from]) throw new Error("the supplies are shorted together");
      }
    });
  }
  return { node, on };
}

export function output(step: Step, v: Inputs): Bit {
  return step === "transistors" ? conduct(MIRROR, v).node.M! : run(NETLISTS[step], v).M;
}

export const price = (step: Step): number => (step === "transistors" ? MIRROR.length : NETLISTS[step].reduce((s, c) => s + cellCost(c), 0));

/** The product a row of 1 contributes, or the sum a row of 0 does. */
export function term(row: number): string {
  const v = inputsOf(row);
  const one = majority(v);
  const lit = INPUTS.map((n) => (v[n] === one ? n : `${n}′`));
  return lit.join(one ? "" : " + ");
}
