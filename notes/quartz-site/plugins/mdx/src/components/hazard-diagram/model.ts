// The hazard diagram's model: parses a short RV32I listing and schedules it on
// the classic five-stage in-order pipeline (IF ID EX MEM WB) of Patterson and
// Hennessy, chapter 4. Every source operand is needed at the start of EX. The
// register file is written in the first half of WB and read in the second half
// of ID. An ALU result can be forwarded from EX/MEM (one cycle after the
// producer's EX) and from MEM/WB (two cycles after); a load's value exists only
// after MEM, so it can come from MEM/WB at the earliest. Without the needed
// path the hazard unit holds the consumer in ID until the value can be read.
// Branches and jumps are left out, so the listing runs straight through.

export interface Instr {
  /** Index of the listing line it came from. */
  line: number;
  text: string;
  op: string;
  rd: number | null;
  srcs: number[];
  load: boolean;
}

export interface ParseError {
  line: number;
  text: string;
  why: string;
}

export interface Parsed {
  instrs: Instr[];
  errors: ParseError[];
  /** Line index for each listing line: an instruction index, or -1 for blank, comment or error. */
  rowOf: number[];
}

export const MAX_INSTRS = 12;

const ABI: Record<string, number> = { zero: 0, ra: 1, sp: 2, gp: 3, tp: 4, t0: 5, t1: 6, t2: 7, s0: 8, fp: 8, s1: 9 };
for (let i = 0; i < 8; i++) ABI[`a${i}`] = 10 + i;
for (let i = 2; i < 12; i++) ABI[`s${i}`] = 16 + i;
for (let i = 3; i < 7; i++) ABI[`t${i}`] = 25 + i;

const R_OPS = ["add", "sub", "and", "or", "xor", "slt", "sltu", "sll", "srl", "sra"];
const I_OPS = ["addi", "andi", "ori", "xori", "slti", "sltiu", "slli", "srli", "srai"];
const LOADS = ["lw", "lh", "lb", "lhu", "lbu"];
const STORES = ["sw", "sh", "sb"];

function reg(s: string): number {
  const t = s.trim().toLowerCase();
  const m = /^x(\d{1,2})$/.exec(t);
  if (m && Number(m[1]) < 32) return Number(m[1]);
  if (t in ABI) return ABI[t];
  throw new Error(`“${s.trim()}” is not a register`);
}

function imm(s: string): void {
  if (!/^-?(0x[0-9a-f]+|\d+)$/i.test(s.trim())) throw new Error(`“${s.trim()}” is not a number`);
}

function mem(s: string): number {
  const m = /^(-?(?:0x[0-9a-f]+|\d+))?\s*\(\s*([a-z0-9]+)\s*\)$/i.exec(s.trim());
  if (!m) throw new Error(`“${s.trim()}” is not offset(register)`);
  return reg(m[2]);
}

const nz = (rs: number[]) => rs.filter((r) => r !== 0);

/** Parses one instruction; throws an Error whose message is shown to the reader. */
export function parseLine(raw: string, line = 0): Instr | null {
  const text = raw.replace(/#.*$/, "").replace(/\/\/.*$/, "").trim();
  if (!text) return null;
  const sp = text.search(/\s/);
  const op = (sp < 0 ? text : text.slice(0, sp)).toLowerCase();
  const args = sp < 0 ? [] : text.slice(sp).split(",").map((a) => a.trim());
  const need = (n: number) => {
    if (args.length !== n || args.some((a) => !a)) throw new Error(`${op} takes ${n} operand${n === 1 ? "" : "s"}`);
  };
  const base = { line, text, op };
  if (op === "nop") {
    need(0);
    return { ...base, rd: null, srcs: [], load: false };
  }
  if (R_OPS.includes(op)) {
    need(3);
    const rd = reg(args[0]);
    return { ...base, rd: rd || null, srcs: nz([reg(args[1]), reg(args[2])]), load: false };
  }
  if (I_OPS.includes(op)) {
    need(3);
    const rd = reg(args[0]);
    imm(args[2]);
    return { ...base, rd: rd || null, srcs: nz([reg(args[1])]), load: false };
  }
  if (LOADS.includes(op)) {
    need(2);
    const rd = reg(args[0]);
    return { ...base, rd: rd || null, srcs: nz([mem(args[1])]), load: true };
  }
  if (STORES.includes(op)) {
    need(2);
    return { ...base, rd: null, srcs: nz([mem(args[1]), reg(args[0])]), load: false };
  }
  if (op === "lui" || op === "auipc") {
    need(2);
    const rd = reg(args[0]);
    imm(args[1]);
    return { ...base, rd: rd || null, srcs: [], load: false };
  }
  if (/^(b|j)/.test(op)) throw new Error("branches and jumps are left out of this pipeline");
  throw new Error(`“${op}” is not one of the supported instructions`);
}

export function parse(listing: string): Parsed {
  const lines = listing.split("\n");
  const instrs: Instr[] = [];
  const errors: ParseError[] = [];
  const rowOf: number[] = [];
  lines.forEach((raw, i) => {
    try {
      const ins = parseLine(raw, i);
      if (ins && instrs.length >= MAX_INSTRS) {
        errors.push({ line: i, text: raw.trim(), why: `only the first ${MAX_INSTRS} instructions are scheduled` });
        rowOf.push(-1);
      } else if (ins) {
        rowOf.push(instrs.length);
        instrs.push(ins);
      } else rowOf.push(-1);
    } catch (e) {
      errors.push({ line: i, text: raw.trim(), why: (e as Error).message });
      rowOf.push(-1);
    }
  });
  return { instrs, errors, rowOf };
}

export interface Forwarding {
  exmem: boolean;
  memwb: boolean;
}

export type Path = "EX/MEM" | "MEM/WB" | "RF";

export interface Use {
  reg: number;
  /** Index of the instruction that produced the value. */
  from: number;
  path: Path;
  /** Whether the consumer was held in ID while this operand was not yet available. */
  waited: boolean;
}

export interface Slot {
  /** First cycle in IF (cycles count from 1). */
  ifStart: number;
  idStart: number;
  ex: number;
  mem: number;
  wb: number;
  /** Cycles spent in ID beyond the first, waiting for an operand. */
  stalls: number;
  uses: Use[];
}

export interface Schedule {
  slots: Slot[];
  cycles: number;
  stalls: number;
  /** (cycles - 4) / instructions: the steady-state CPI of the listing. */
  cpi: number;
}

/** Whether a consumer whose EX is cycle t can get the value of producer p (with p's EX at e). */
function available(load: boolean, e: number, t: number, f: Forwarding): Path | null {
  if (t >= e + 3) return "RF";
  if (t === e + 2 && f.memwb) return "MEM/WB";
  if (t === e + 1 && f.exmem && !load) return "EX/MEM";
  return null;
}

export function schedule(instrs: Instr[], f: Forwarding): Schedule {
  const slots: Slot[] = [];
  instrs.forEach((ins, i) => {
    const ifStart = i === 0 ? 1 : slots[i - 1].idStart;
    const idStart = i === 0 ? 2 : slots[i - 1].ex;
    // newest earlier producer of each source register
    const producers = ins.srcs.map((r) => {
      for (let p = i - 1; p >= 0; p--) if (instrs[p].rd === r) return { r, p };
      return { r, p: -1 };
    });
    let t = idStart + 1;
    for (;;) {
      const ok = producers.every(({ p }) => p < 0 || available(instrs[p].load, slots[p].ex, t, f) !== null);
      if (ok) break;
      t++;
    }
    const uses: Use[] = [];
    for (const { r, p } of producers) {
      if (p < 0 || uses.some((u) => u.reg === r)) continue;
      const path = available(instrs[p].load, slots[p].ex, t, f)!;
      const waited = path === "RF" ? t <= slots[p].ex + 3 && t > idStart + 1 : t > idStart + 1;
      // only list dependences that are still in flight when the consumer reads them
      if (path !== "RF" || t <= slots[p].ex + 3) uses.push({ reg: r, from: p, path, waited });
    }
    slots.push({ ifStart, idStart, ex: t, mem: t + 1, wb: t + 2, stalls: t - idStart - 1, uses });
  });
  const cycles = slots.length ? slots[slots.length - 1].wb : 0;
  const stalls = slots.reduce((a, s) => a + s.stalls, 0);
  return { slots, cycles, stalls, cpi: instrs.length ? (cycles - 4) / instrs.length : 0 };
}

export const DEFAULT_LISTING = [
  "lw   x1, 0(x31)",
  "lw   x2, 4(x31)",
  "add  x3, x1, x2",
  "sw   x3, 12(x31)",
  "lw   x4, 8(x31)",
  "add  x5, x1, x4",
  "sw   x5, 16(x31)",
].join("\n");
