// What the drawing shows of one step: which wires matter, and which of them
// carry something the healthy machine doesn't have at the same step.
import { type Cycle, type Jam, type Line, type Lines, bits } from "../machine/model.ts";
import { runSum } from "../machine/sum.ts";
import type { Run } from "../machine/types.ts";

export const HEALTHY = runSum();

export type Wire =
  | "pc" | "pc-a" | "plus4" | "plus4-pc" | "plus4-back" | "word" | "rs1-field" | "rs2-field" | "rd-field" | "imm-field"
  | "rs1" | "rs1-compare" | "rs2" | "rs2-compare" | "store" | "imm" | "a" | "b" | "address" | "alu-back" | "alu-pc" | "loaded" | "back" | "next";

const isBranch = (c: Cycle) => (c.word & 127) === 0x63;
const rd = (c: Cycle) => bits(c.word, 11, 7);
export const writes = (c: Cycle): boolean => c.got.RegWEn === 1 && rd(c) !== 0;

/** Wires whose value ends up in the PC, a register or memory at the end of this step, found from those three backward. */
export function live(c: Cycle, jam: Jam): Set<Wire> {
  const g = c.got;
  const on = new Set<Wire>(["pc", "word", "next"]);
  const add = (...w: Wire[]) => w.forEach((x) => on.add(x));
  let alu = g.PCSel === "ALU";
  if (!alu) add("plus4", "plus4-pc");
  else add("alu-pc");
  if (isBranch(c) && jam?.line !== "PCSel") add("rs1-field", "rs1", "rs1-compare", "rs2-field", "rs2", "rs2-compare");
  if (writes(c)) {
    add("rd-field", "back");
    if (g.WBSel === "PC+4") add("plus4", "plus4-back");
    else {
      alu = true;
      add(...((g.WBSel === "Mem" ? ["address", "loaded"] : ["alu-back"]) as Wire[]));
    }
  }
  if (g.MemRW === "write") {
    alu = true;
    add("address", "rs2-field", "rs2", "store");
  }
  if (alu) {
    add("a", "b");
    add(...((g.ASel === "PC" ? ["pc-a"] : ["rs1-field", "rs1"]) as Wire[]));
    add(...((g.BSel === "imm" ? ["imm-field", "imm"] : ["rs2-field", "rs2"]) as Wire[]));
  }
  return on;
}

/** Live wires that carry something else than in the healthy machine at the same step. */
export function spoiled(c: Cycle, jam: Jam, k: number): Set<Wire> {
  const h = HEALTHY.cycles[k];
  const on = live(c, jam);
  if (!h) return on;
  const was = live(h, null);
  const bad = new Set<Wire>();
  const of = (key: "pc" | "rs1" | "rs2" | "imm" | "a" | "b" | "y" | "mem" | "back" | "next" | "word", ...w: Wire[]) => {
    for (const x of w) if (on.has(x) && c[key] !== h[key]) bad.add(x);
  };
  of("pc", "pc", "pc-a", "plus4", "plus4-pc", "plus4-back");
  of("word", "word", "rs1-field", "rs2-field", "rd-field", "imm-field");
  of("rs1", "rs1", "rs1-compare");
  of("rs2", "rs2", "rs2-compare", "store");
  of("imm", "imm");
  of("a", "a");
  of("b", "b");
  of("y", "address", "alu-back", "alu-pc");
  of("mem", "loaded");
  of("back", "back");
  of("next", "next");
  // A write that should not happen is wrong whatever it writes.
  for (const w of ["back", "store"] as Wire[]) if (on.has(w) && !was.has(w)) bad.add(w);
  return bad;
}

/** Whether the jammed line stands against the decoder at this step. */
export const overruled = (c: Cycle, jam: Jam): boolean => !!jam && c.want[jam.line] !== "X" && c.want[jam.line] !== jam.at;

/** The step to show for a jam: the first it spoils, else the first it overrules, else the one the reader was on. */
export function whereItBites(r: Run, stay: number): number {
  const spoils = r.cycles.findIndex((c, i) => spoiled(c, r.jam, i).size > 0 || r.regs[i].some((v, j) => v !== HEALTHY.regs[i]?.[j]));
  const k = spoils >= 0 ? spoils : r.cycles.findIndex((c) => overruled(c, r.jam));
  return k >= 0 ? k : Math.min(stay, r.cycles.length - 1);
}

/** Registers to list: the four sum works in, and any other that a jam has changed. */
export function registers(r: Run, k: number): { i: number; value: number; bad: boolean }[] {
  const now = r.regs[k];
  const ok = HEALTHY.regs[Math.min(k, HEALTHY.regs.length - 1)];
  return now.map((value, i) => ({ i, value, bad: value !== ok[i] })).filter((x) => (x.i >= 10 && x.i <= 13) || x.bad);
}

/** What to print on a line: its value, or null where nothing listens and nothing is made of it. */
export function shown(c: Cycle, line: Line, jam: Jam): Lines[Line] | null {
  if (jam?.line === line) return c.got[line];
  if (c.want[line] !== "X") return c.got[line];
  return line === "WBSel" && writes(c) ? c.got[line] : null;
}
