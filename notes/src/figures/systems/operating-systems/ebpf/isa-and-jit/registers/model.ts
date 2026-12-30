// What the kernel's JIT emitted for one operation on each pair of registers.
// data.json holds the bytes, one string of hex to a pair.

import data from "./data.json" with { type: "json" };
import { disassemble, unhex, type X86 } from "../disasm.ts";

export const X86_NAME = ["rax", "rdi", "rsi", "rdx", "rcx", "r8", "rbx", "r13", "r14", "r15"];

/** Why an instruction is there: it is the operation, it moves registers, or it guards against a zero divisor. */
export type Part = "op" | "reg" | "check";
export interface Step extends X86 {
  part: Part;
}

export interface Op {
  id: string;
  /** What the button says, and the instruction for one pair. */
  label: string;
  text: (d: number, s: number) => string;
  own: RegExp;
  checks: number;
}

const alu = (op: string) => (d: number, s: number) => `r${d} ${op} r${s}`;
export const OPS: Op[] = [
  { id: "+=", label: "+=", text: alu("+="), own: /^add/, checks: 0 },
  { id: "*=", label: "*=", text: alu("*="), own: /^imul/, checks: 0 },
  { id: "/=", label: "/=", text: alu("/="), own: /^div/, checks: 4 },
  { id: "%=", label: "%=", text: alu("%="), own: /^div/, checks: 2 },
  { id: "<<=", label: "<<=", text: alu("<<="), own: /^shl/, checks: 0 },
  { id: "<<= without BMI2", label: "<<=, no BMI2", text: alu("<<="), own: /^shl/, checks: 0 },
  { id: "w+=", label: "32-bit +=", text: (d, s) => `w${d} += w${s}`, own: /^add/, checks: 0 },
  { id: "load", label: "load", text: (d, s) => `r${d} = *(u64 *)(r${s} +0)`, own: /^mov/, checks: 0 },
];

const cells = data as Record<string, string[][]>;
export const op = (id: string): Op => OPS.find((o) => o.id === id)!;
export const size = (id: string, d: number, s: number): number => cells[id][d][s].length / 2;

export function steps(id: string, d: number, s: number): Step[] {
  const o = op(id);
  return disassemble(unhex(cells[id][d][s])).map((x, i) => ({ ...x, part: i < o.checks ? "check" : o.own.test(x.text) ? "op" : "reg" }));
}

/** How far a cell is above the cheapest pair of its operation, from 0 to 1. A single byte stays pale. */
export function above(id: string, d: number, s: number): number {
  const all = cells[id].flat().map((c) => c.length / 2);
  const least = Math.min(...all);
  return ((size(id, d, s) - least) / Math.max(2, ...all.map((n) => n - least))) ** 1.5;
}
