// A single-cycle RV32I machine: fields and immediates of a word, the decoder
// that turns it into nine control lines, and one clock cycle. Any line can be
// jammed at a value. No DOM, so tests and the build run it too.

export const ABI = "zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6".split(" ");

export type Imm = "I" | "S" | "B" | "U" | "J";
export const s32 = (x: number): number => x | 0;
export const u32 = (x: number): number => x >>> 0;
export const bits = (w: number, hi: number, lo: number): number => (w >>> lo) & ((1 << (hi - lo + 1)) - 1);

/** The immediate a format makes of the word, sign-extended. */
export function immediate(w: number, fmt: Imm): number {
  if (fmt === "I") return w >> 20;
  if (fmt === "S") return ((w >> 25) << 5) | bits(w, 11, 7);
  if (fmt === "B") return ((w >> 31) << 12) | (bits(w, 7, 7) << 11) | (bits(w, 30, 25) << 5) | (bits(w, 11, 8) << 1);
  if (fmt === "U") return w & 0xfffff000;
  return ((w >> 31) << 20) | (bits(w, 19, 12) << 12) | (bits(w, 20, 20) << 11) | (bits(w, 30, 21) << 1);
}

export type AluOp = "add" | "sub" | "sll" | "slt" | "sltu" | "xor" | "srl" | "sra" | "or" | "and" | "B";

/** The nine lines. "X": the decoder leaves the line open, because nothing listens to it. */
export interface Lines {
  PCSel: "PC+4" | "ALU";
  ImmSel: Imm | "X";
  RegWEn: 0 | 1;
  BrUn: 0 | 1 | "X";
  ASel: "rs1" | "PC" | "X";
  BSel: "rs2" | "imm";
  ALUSel: AluOp;
  MemRW: "read" | "write";
  WBSel: "ALU" | "Mem" | "PC+4" | "X";
}
export type Line = keyof Lines;
export type Jam = { line: Line; at: string | number } | null;

/** What each line can be set to on this page, first the value an open line happens to carry. */
export const CHOICES: Record<Line, (string | number)[]> = {
  PCSel: ["PC+4", "ALU"],
  ImmSel: ["I", "S", "B", "U", "J"],
  RegWEn: [0, 1],
  BrUn: [0, 1],
  ASel: ["rs1", "PC"],
  BSel: ["rs2", "imm"],
  ALUSel: ["add", "sll", "sub"],
  MemRW: ["read", "write"],
  WBSel: ["ALU", "Mem", "PC+4"],
};
export const LINES = Object.keys(CHOICES) as Line[];

const FN: AluOp[] = ["add", "sll", "slt", "sltu", "xor", "srl", "or", "and"];

/** Whether a branch with this funct3 is taken, from the comparator's two answers. */
export const taken = (f3: number, equal: boolean, less: boolean): boolean => [equal, !equal, false, false, less, !less, less, !less][f3];

/** Settings for one word, or null if the word isn't RV32I (or is a trap or fence). */
export function decode(w: number, equal: boolean, less: boolean): Lines | null {
  const op = w & 127;
  const f3 = bits(w, 14, 12);
  const alt = bits(w, 30, 30) === 1;
  const c: Lines = { PCSel: "PC+4", ImmSel: "I", RegWEn: 1, BrUn: "X", ASel: "rs1", BSel: "imm", ALUSel: "add", MemRW: "read", WBSel: "ALU" };
  if (op === 0x33) return { ...c, ImmSel: "X", BSel: "rs2", ALUSel: alt ? (f3 === 0 ? "sub" : "sra") : FN[f3] };
  if (op === 0x13) return { ...c, ALUSel: alt && f3 === 5 ? "sra" : FN[f3] };
  if (op === 0x03) return { ...c, WBSel: "Mem" };
  if (op === 0x23) return { ...c, ImmSel: "S", RegWEn: 0, MemRW: "write", WBSel: "X" };
  if (op === 0x63)
    return { ...c, PCSel: taken(f3, equal, less) ? "ALU" : "PC+4", ImmSel: "B", RegWEn: 0, BrUn: f3 < 4 ? "X" : f3 >= 6 ? 1 : 0, ASel: "PC", WBSel: "X" };
  if (op === 0x6f) return { ...c, PCSel: "ALU", ImmSel: "J", ASel: "PC", WBSel: "PC+4" };
  if (op === 0x67) return { ...c, PCSel: "ALU", WBSel: "PC+4" };
  if (op === 0x37) return { ...c, ImmSel: "U", ASel: "X", ALUSel: "B" };
  if (op === 0x17) return { ...c, ImmSel: "U", ASel: "PC" };
  return null;
}

export function alu(op: AluOp, a: number, b: number): number {
  const sh = b & 31;
  if (op === "add") return u32(a + b);
  if (op === "sub") return u32(a - b);
  if (op === "sll") return u32(a << sh);
  if (op === "slt") return s32(a) < s32(b) ? 1 : 0;
  if (op === "sltu") return u32(a) < u32(b) ? 1 : 0;
  if (op === "xor") return u32(a ^ b);
  if (op === "srl") return u32(a) >>> sh;
  if (op === "sra") return u32(s32(a) >> sh);
  if (op === "or") return u32(a | b);
  return op === "and" ? u32(a & b) : u32(b);
}

export interface Machine {
  pc: number;
  regs: number[];
  mem: Map<number, number>;
}
export const readWord = (m: Machine, a: number): number => [3, 2, 1, 0].reduce((v, i) => v * 256 + (m.mem.get(u32(a + i)) ?? 0), 0);
export const write = (m: Machine, a: number, v: number, size: number): void => {
  for (let i = 0; i < size; i++) m.mem.set(u32(a + i), (v >>> (8 * i)) & 255);
};

/** Everything on the wires in one cycle, as unsigned words. */
export interface Cycle {
  pc: number;
  word: number;
  /** What the decoder asked for, and what the lines carried. */
  want: Lines;
  got: Lines;
  rs1: number;
  rs2: number;
  imm: number;
  a: number;
  b: number;
  y: number;
  mem: number;
  back: number;
  next: number;
}

/** One clock cycle: changes m at its end. A misaligned access changes nothing and says so. */
export function step(m: Machine, jam: Jam = null): Cycle | { stop: "unknown" | "misaligned"; at: number } {
  const { pc } = m;
  const word = u32(readWord(m, pc));
  const f3 = bits(word, 14, 12);
  const rs1 = m.regs[bits(word, 19, 15)];
  const rs2 = m.regs[bits(word, 24, 20)];
  const unsigned = jam?.line === "BrUn" ? jam.at === 1 : f3 >= 6;
  const want = decode(word, rs1 === rs2, unsigned ? rs1 < rs2 : s32(rs1) < s32(rs2));
  if (!want) return { stop: "unknown", at: pc };
  const got = { ...want } as Record<Line, string | number>;
  for (const l of LINES) if (got[l] === "X") got[l] = CHOICES[l][0];
  if (jam) got[jam.line] = jam.at;
  const g = got as unknown as Lines;
  const imm = u32(immediate(s32(word), g.ImmSel as Imm));
  const a = g.ASel === "PC" ? pc : rs1;
  const b = g.BSel === "imm" ? imm : rs2;
  const y = alu(g.ALUSel, a, b);
  const op = word & 127;
  const size = op === 0x03 || op === 0x23 ? 1 << (f3 & 3) : 4;
  if ((g.WBSel === "Mem" || g.MemRW === "write") && y % size) return { stop: "misaligned", at: y };
  let mem = u32(readWord(m, y));
  if (size < 4) mem = op === 0x03 && f3 & 4 ? mem & ((1 << (8 * size)) - 1) : u32((mem << (32 - 8 * size)) >> (32 - 8 * size));
  const back = g.WBSel === "Mem" ? mem : g.WBSel === "PC+4" ? u32(pc + 4) : y;
  // jalr clears bit 0 of its target. The other targets are even already.
  const next = g.PCSel === "ALU" ? u32(y & ~1) : u32(pc + 4);
  if (g.MemRW === "write") write(m, y, rs2, size);
  const rd = bits(word, 11, 7);
  if (g.RegWEn && rd) m.regs[rd] = back;
  m.pc = next;
  return { pc, word, want, got: g, rs1, rs2, imm, a, b, y, mem, back, next };
}
