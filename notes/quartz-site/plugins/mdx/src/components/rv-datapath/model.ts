// A single-cycle RV32I processor: a field decoder, the control function that
// maps a decoded instruction (and the branch comparator's outputs) to the
// datapath's select and enable signals, and one clock cycle of execution.
// Free of the DOM so the tests and the build can run it.
//
// The datapath follows the common single-cycle RV32I organization in which
// the ALU also computes branch and jump targets (ASel = PC, BSel = imm) and a
// separate comparator evaluates the branch condition. Encodings and
// semantics follow the RISC-V Unprivileged ISA, chapter 2 (RV32I).

export const ABI = [
  "zero", "ra", "sp", "gp", "tp", "t0", "t1", "t2", "s0", "s1", "a0", "a1", "a2", "a3", "a4", "a5",
  "a6", "a7", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "t3", "t4", "t5", "t6",
];

export type Fmt = "R" | "I" | "S" | "B" | "U" | "J";

/** The names the spec's base opcode map gives the major opcodes RV32I uses. */
export const OPCODE_NAME: Record<number, string> = {
  0x03: "LOAD", 0x0f: "MISC-MEM", 0x13: "OP-IMM", 0x17: "AUIPC", 0x23: "STORE", 0x33: "OP",
  0x37: "LUI", 0x63: "BRANCH", 0x67: "JALR", 0x6f: "JAL", 0x73: "SYSTEM",
};

export interface Decoded {
  word: number;
  /** Mnemonic, or "illegal". */
  op: string;
  fmt: Fmt;
  opcode: number;
  rd: number;
  rs1: number;
  rs2: number;
  funct3: number;
  funct7: number;
  /** The sign-extended immediate for the format (0 for R-type). */
  imm: number;
  usesRs1: boolean;
  usesRs2: boolean;
  writesRd: boolean;
}

const s32 = (x: number) => x | 0;
const u32 = (x: number) => x >>> 0;
const bits = (w: number, hi: number, lo: number) => (w >>> lo) & ((1 << (hi - lo + 1)) - 1);
const sext = (x: number, width: number) => (x << (32 - width)) >> (32 - width);

/** The immediate of each format, assembled from the instruction bits (spec, figure "Types of immediate"). */
export function immediate(w: number, fmt: Fmt): number {
  switch (fmt) {
    case "I":
      return w >> 20;
    case "S":
      return ((w >> 25) << 5) | bits(w, 11, 7);
    case "B":
      return ((w >> 31) << 12) | (bits(w, 7, 7) << 11) | (bits(w, 30, 25) << 5) | (bits(w, 11, 8) << 1);
    case "U":
      return s32(w & 0xfffff000);
    case "J":
      return ((w >> 31) << 20) | (bits(w, 19, 12) << 12) | (bits(w, 20, 20) << 11) | (bits(w, 30, 21) << 1);
    default:
      return 0;
  }
}

const R_OPS: Record<string, string> = {
  "0:0": "add", "32:0": "sub", "0:1": "sll", "0:2": "slt", "0:3": "sltu", "0:4": "xor", "0:5": "srl", "32:5": "sra", "0:6": "or", "0:7": "and",
};
const I_OPS = ["addi", "slli", "slti", "sltiu", "xori", "srli", "ori", "andi"];
const LOADS: Record<number, string> = { 0: "lb", 1: "lh", 2: "lw", 4: "lbu", 5: "lhu" };
const STORES: Record<number, string> = { 0: "sb", 1: "sh", 2: "sw" };
const BRANCHES: Record<number, string> = { 0: "beq", 1: "bne", 4: "blt", 5: "bge", 6: "bltu", 7: "bgeu" };

export function decode(word: number): Decoded {
  const w = s32(word);
  const opcode = bits(w, 6, 0);
  const rd = bits(w, 11, 7);
  const funct3 = bits(w, 14, 12);
  const rs1 = bits(w, 19, 15);
  const rs2 = bits(w, 24, 20);
  const funct7 = bits(w, 31, 25);
  const d: Decoded = { word: u32(w), op: "illegal", fmt: "I", opcode, rd, rs1, rs2, funct3, funct7, imm: 0, usesRs1: false, usesRs2: false, writesRd: false };
  const set = (op: string | undefined, fmt: Fmt, r1: boolean, r2: boolean, wr: boolean) => {
    if (!op) return d;
    Object.assign(d, { op, fmt, imm: immediate(w, fmt), usesRs1: r1, usesRs2: r2, writesRd: wr });
    return d;
  };
  switch (opcode) {
    case 0x33:
      return set(R_OPS[`${funct7}:${funct3}`], "R", true, true, true);
    case 0x13: {
      let op: string | undefined = I_OPS[funct3];
      if (funct3 === 1 && funct7 !== 0) op = undefined;
      if (funct3 === 5) op = funct7 === 0 ? "srli" : funct7 === 32 ? "srai" : undefined;
      set(op, "I", true, false, true);
      if (funct3 === 1 || funct3 === 5) d.imm = rs2; // shamt; bit 30 selects srai
      return d;
    }
    case 0x03:
      return set(LOADS[funct3], "I", true, false, true);
    case 0x23:
      return set(STORES[funct3], "S", true, true, false);
    case 0x63:
      return set(BRANCHES[funct3], "B", true, true, false);
    case 0x37:
      return set("lui", "U", false, false, true);
    case 0x17:
      return set("auipc", "U", false, false, true);
    case 0x6f:
      return set("jal", "J", false, false, true);
    case 0x67:
      return set(funct3 === 0 ? "jalr" : undefined, "I", true, false, true);
    case 0x73:
      if (u32(w) === 0x00000073) return set("ecall", "I", false, false, false);
      if (u32(w) === 0x00100073) return set("ebreak", "I", false, false, false);
      return d;
    default:
      return d;
  }
}

/** Assembly text in the form llvm-mc prints with -M no-aliases. */
export function disasm(d: Decoded): string {
  const r = (i: number) => ABI[i];
  switch (d.fmt) {
    case "R":
      return `${d.op} ${r(d.rd)}, ${r(d.rs1)}, ${r(d.rs2)}`;
    case "S":
      return `${d.op} ${r(d.rs2)}, ${d.imm}(${r(d.rs1)})`;
    case "B":
      return `${d.op} ${r(d.rs1)}, ${r(d.rs2)}, ${d.imm}`;
    case "U":
      return `${d.op} ${r(d.rd)}, ${u32(d.imm) >>> 12}`;
    case "J":
      return `${d.op} ${r(d.rd)}, ${d.imm}`;
    default:
      if (d.op === "ecall" || d.op === "ebreak" || d.op === "illegal") return d.op;
      if (d.opcode === 0x03 || d.op === "jalr") return `${d.op} ${r(d.rd)}, ${d.imm}(${r(d.rs1)})`;
      return `${d.op} ${r(d.rd)}, ${r(d.rs1)}, ${d.imm}`;
  }
}

export type AluOp = "add" | "sub" | "sll" | "slt" | "sltu" | "xor" | "srl" | "sra" | "or" | "and" | "B";

/** The control signals of the single-cycle datapath; "*" marks a don't-care. */
export interface Control {
  PCSel: "PC+4" | "ALU";
  ImmSel: Fmt | "*";
  RegWEn: 0 | 1;
  BrUn: 0 | 1 | "*";
  ASel: "rs1" | "PC" | "*";
  BSel: "rs2" | "imm";
  ALUSel: AluOp;
  MemRW: "read" | "write";
  WBSel: "ALU" | "Mem" | "PC+4" | "*";
}

export const SIGNALS: (keyof Control)[] = ["PCSel", "ImmSel", "RegWEn", "BrUn", "ASel", "BSel", "ALUSel", "MemRW", "WBSel"];

/** Whether a branch is taken, from the comparator's outputs BrEq and BrLT. */
export function branchTaken(op: string, brEq: boolean, brLt: boolean): boolean {
  switch (op) {
    case "beq":
      return brEq;
    case "bne":
      return !brEq;
    case "blt":
    case "bltu":
      return brLt;
    case "bge":
    case "bgeu":
      return !brLt;
    default:
      return false;
  }
}

const I_ALU: Record<string, AluOp> = { addi: "add", slti: "slt", sltiu: "sltu", xori: "xor", ori: "or", andi: "and", slli: "sll", srli: "srl", srai: "sra" };

/** The control function: opcode, funct3, funct7 and the comparator outputs in, select and enable signals out. */
export function control(d: Decoded, brEq: boolean, brLt: boolean): Control {
  const c: Control = { PCSel: "PC+4", ImmSel: "*", RegWEn: 0, BrUn: "*", ASel: "rs1", BSel: "imm", ALUSel: "add", MemRW: "read", WBSel: "*" };
  switch (d.opcode) {
    case 0x33:
      return { ...c, RegWEn: 1, BSel: "rs2", ALUSel: d.op as AluOp, WBSel: "ALU" };
    case 0x13:
      return { ...c, ImmSel: "I", RegWEn: 1, ALUSel: I_ALU[d.op], WBSel: "ALU" };
    case 0x03:
      return { ...c, ImmSel: "I", RegWEn: 1, WBSel: "Mem" };
    case 0x23:
      return { ...c, ImmSel: "S", MemRW: "write" };
    case 0x63:
      return { ...c, ImmSel: "B", BrUn: d.funct3 >= 6 ? 1 : 0, ASel: "PC", PCSel: branchTaken(d.op, brEq, brLt) ? "ALU" : "PC+4" };
    case 0x37:
      return { ...c, ImmSel: "U", RegWEn: 1, ASel: "*", ALUSel: "B", WBSel: "ALU" };
    case 0x17:
      return { ...c, ImmSel: "U", RegWEn: 1, ASel: "PC", WBSel: "ALU" };
    case 0x6f:
      return { ...c, ImmSel: "J", RegWEn: 1, ASel: "PC", WBSel: "PC+4", PCSel: "ALU" };
    case 0x67:
      return { ...c, ImmSel: "I", RegWEn: 1, WBSel: "PC+4", PCSel: "ALU" };
    default:
      return { ...c, ASel: "*" };
  }
}

export function alu(op: AluOp, a: number, b: number): number {
  const sh = b & 31;
  switch (op) {
    case "add":
      return u32(a + b);
    case "sub":
      return u32(a - b);
    case "sll":
      return u32(a << sh);
    case "slt":
      return s32(a) < s32(b) ? 1 : 0;
    case "sltu":
      return u32(a) < u32(b) ? 1 : 0;
    case "xor":
      return u32(a ^ b);
    case "srl":
      return u32(a) >>> sh;
    case "sra":
      return u32(s32(a) >> sh);
    case "or":
      return u32(a | b);
    case "and":
      return u32(a & b);
    case "B":
      return u32(b);
  }
}

/** Architectural state: PC, 32 registers (unsigned), and a sparse byte memory. */
export interface Machine {
  pc: number;
  regs: number[];
  mem: Map<number, number>;
}

/** Everything one clock cycle computes, for drawing the datapath. */
export interface Cycle {
  pc: number;
  d: Decoded;
  ctrl: Control;
  rs1v: number;
  rs2v: number;
  a: number;
  b: number;
  alu: number;
  brEq: boolean;
  brLt: boolean;
  /** The 32-bit word DMEM returns for a load (before extension), or undefined. */
  memWord?: number;
  /** For a store: the byte address, the value and the width in bytes. */
  store?: { addr: number; value: number; size: number };
  /** The value on the write-back bus when RegWEn is 1. */
  wb?: number;
  nextPc: number;
  halt: boolean;
}

export const readByte = (m: Machine, a: number) => m.mem.get(u32(a)) ?? 0;

export function readWord(m: Machine, a: number): number {
  let v = 0;
  for (let i = 3; i >= 0; i--) v = v * 256 + readByte(m, a + i);
  return v;
}

export function writeBytes(m: Machine, a: number, value: number, size: number): void {
  for (let i = 0; i < size; i++) m.mem.set(u32(a + i), (value >>> (8 * i)) & 0xff);
}

/** Executes the instruction at m.pc in one cycle, updating m at the clock edge. */
export function step(m: Machine): Cycle {
  const pc = m.pc;
  const d = decode(readWord(m, pc));
  const rs1v = m.regs[d.rs1];
  const rs2v = m.regs[d.rs2];
  const unsigned = d.fmt === "B" && d.funct3 >= 6;
  const brEq = rs1v === rs2v;
  const brLt = unsigned ? rs1v < rs2v : s32(rs1v) < s32(rs2v);
  const ctrl = control(d, brEq, brLt);
  const halt = d.op === "ebreak" || d.op === "ecall" || d.op === "illegal";
  const a = ctrl.ASel === "PC" ? pc : ctrl.ASel === "rs1" ? rs1v : 0;
  const b = ctrl.BSel === "rs2" ? rs2v : u32(d.imm);
  const out = alu(ctrl.ALUSel, a, b);
  const cyc: Cycle = { pc, d, ctrl, rs1v, rs2v, a, b, alu: out, brEq, brLt, nextPc: pc, halt };
  if (halt) return cyc;
  const size = 1 << (d.funct3 & 3);
  if (d.opcode === 0x03) {
    const word = readWord(m, out & ~3);
    cyc.memWord = word;
    const raw = (word >>> (8 * (out & 3))) & (size === 4 ? 0xffffffff : (1 << (8 * size)) - 1);
    cyc.wb = d.funct3 & 4 ? u32(raw) : u32(sext(raw, 8 * size));
  } else if (d.opcode === 0x23) {
    cyc.store = { addr: out, value: rs2v & (size === 4 ? 0xffffffff : (1 << (8 * size)) - 1), size };
  }
  if (ctrl.WBSel === "ALU") cyc.wb = out;
  if (ctrl.WBSel === "PC+4") cyc.wb = u32(pc + 4);
  // jalr clears bit 0 of its target; for branches and jal the ALU sum is already even.
  cyc.nextPc = ctrl.PCSel === "ALU" ? u32(d.op === "jalr" ? out & ~1 : out) : u32(pc + 4);
  // The clock edge: PC, register file and data memory update together.
  if (cyc.store) writeBytes(m, cyc.store.addr, cyc.store.value, cyc.store.size);
  if (ctrl.RegWEn && d.rd !== 0 && cyc.wb !== undefined) m.regs[d.rd] = u32(cyc.wb);
  m.pc = cyc.nextPc;
  return cyc;
}

/**
 * The program the figure runs: sum.c compiled by clang 18.1.3 with
 * -O2 -march=rv32i -mabi=ilp32 and linked by ld.lld (text at 0x1000, data at
 * 0x2000); the words are the linked ELF's, checked against it by the tests.
 *
 *   int a[4] = {3, -1, 4, 1};
 *   int total;
 *   int sum(const int *p, int n) { int s = 0; for (int i = 0; i < n; i++) s += p[i]; return s; }
 *   int main(void) { total = sum(a, 4); return 0; }
 */
export const PROGRAM = {
  entry: 0x1000,
  text: {
    base: 0x1000,
    words: [
      0x00003137, 0x030000ef, 0x00100073, 0x00000613, 0x00b05e63, 0x00259593, 0x00b505b3, 0x00052683,
      0x00450513, 0x00c68633, 0xfeb51ae3, 0x00060513, 0x00008067, 0xff010113, 0x00112623, 0x00002537,
      0x00050513, 0x00400593, 0xfc5ff0ef, 0x000025b7, 0x00a5a823, 0x00000513, 0x00c12083, 0x01010113,
      0x00008067,
    ],
  },
  data: { base: 0x2000, words: [3, 0xffffffff, 4, 1, 0] },
  labels: { 0x1000: "_start", 0x100c: "sum", 0x101c: ".loop", 0x102c: ".done", 0x1034: "main" } as Record<number, string>,
};

export function boot(): Machine {
  const m: Machine = { pc: PROGRAM.entry, regs: new Array(32).fill(0), mem: new Map() };
  PROGRAM.text.words.forEach((w, i) => writeBytes(m, PROGRAM.text.base + 4 * i, w, 4));
  PROGRAM.data.words.forEach((w, i) => writeBytes(m, PROGRAM.data.base + 4 * i, w, 4));
  return m;
}

/** A snapshot of the state the figure shows after a cycle. */
export interface Snap {
  regs: number[];
  data: number[];
  stack: number[];
}

export const STACK_BASE = 0x2ff0;

function snap(m: Machine): Snap {
  return {
    regs: m.regs.slice(),
    data: PROGRAM.data.words.map((_, i) => readWord(m, PROGRAM.data.base + 4 * i)),
    stack: [0, 1, 2, 3].map((i) => readWord(m, STACK_BASE + 4 * i)),
  };
}

export interface Trace {
  cycles: Cycle[];
  /** before[k] is the state at the start of cycle k; after[k] at its end. */
  before: Snap[];
  after: Snap[];
}

/** Runs the program from reset until ebreak; the last cycle is the ebreak itself. */
export function trace(limit = 200): Trace {
  const m = boot();
  const t: Trace = { cycles: [], before: [], after: [] };
  for (let k = 0; k < limit; k++) {
    t.before.push(snap(m));
    const c = step(m);
    t.cycles.push(c);
    t.after.push(snap(m));
    if (c.halt) break;
  }
  return t;
}
