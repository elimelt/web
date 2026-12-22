// RV32I instruction decoding for the rv-encoding figure: the format, the
// fields, the disassembly, and the immediate reassembled bit by bit, with the
// instruction bit each immediate bit comes from. A small assembler parses the
// disassembly back to a word, so the tests can check the round trip.
//
// Disassembly follows `llvm-mc -M numeric -M no-aliases`: numeric register
// names, no pseudo-instructions, branch and jump offsets in bytes.

export type Fmt = "R" | "I" | "S" | "B" | "U" | "J";

/** Where immediate bit k comes from: an instruction bit, a copy of bit 31, or a constant 0. */
export type Src = { k: number; j: number } | { k: number; sign: true } | { k: number; zero: true };

export type FieldKind = "opcode" | "rd" | "rs1" | "rs2" | "funct3" | "funct7" | "imm" | "shamt" | "fence" | "funct12";

export interface Field {
  name: string;
  kind: FieldKind;
  hi: number;
  lo: number;
  value: number;
}

export interface Decoded {
  word: number;
  /** Format implied by the opcode, or null for an opcode outside RV32I. */
  fmt: Fmt | null;
  /** Disassembly, or null when the word is not a valid RV32I instruction. */
  text: string | null;
  /** Why the word is invalid, when it is. */
  why: string;
  fields: Field[];
  /** The immediate's bits from bit 0 up, or null for a format without one. */
  imm: Src[] | null;
  /** The immediate's value (sign-extended where the format sign-extends). */
  immValue: number | null;
}

export const bit = (w: number, i: number): number => (w >>> i) & 1;
export const bits = (w: number, hi: number, lo: number): number => (w >>> lo) & ((1 << (hi - lo + 1)) - 1 || 0xffffffff);

const OPCODES: Record<number, { name: string; fmt: Fmt }> = {
  0b0110111: { name: "LUI", fmt: "U" },
  0b0010111: { name: "AUIPC", fmt: "U" },
  0b1101111: { name: "JAL", fmt: "J" },
  0b1100111: { name: "JALR", fmt: "I" },
  0b1100011: { name: "BRANCH", fmt: "B" },
  0b0000011: { name: "LOAD", fmt: "I" },
  0b0100011: { name: "STORE", fmt: "S" },
  0b0010011: { name: "OP-IMM", fmt: "I" },
  0b0110011: { name: "OP", fmt: "R" },
  0b0001111: { name: "MISC-MEM", fmt: "I" },
  0b1110011: { name: "SYSTEM", fmt: "I" },
};

export const opcodeName = (w: number): string | null => OPCODES[w & 0x7f]?.name ?? null;

const BRANCH = ["beq", "bne", null, null, "blt", "bge", "bltu", "bgeu"];
const LOAD = ["lb", "lh", "lw", null, "lbu", "lhu", null, null];
const STORE = ["sb", "sh", "sw", null, null, null, null, null];
const OPIMM = ["addi", "slli", "slti", "sltiu", "xori", "srli", "ori", "andi"];
const OP0 = ["add", "sll", "slt", "sltu", "xor", "srl", "or", "and"];
const OP1: (string | null)[] = ["sub", null, null, null, null, "sra", null, null];

/** Immediate bit sources for each format, from bit 0 to bit 31. */
export function immMap(fmt: Fmt): Src[] {
  const out: Src[] = [];
  for (let k = 0; k < 32; k++) {
    let j: number | null = null;
    let top = 0;
    if (fmt === "I") {
      top = 11;
      if (k <= 11) j = 20 + k;
    } else if (fmt === "S") {
      top = 11;
      if (k <= 4) j = 7 + k;
      else if (k <= 11) j = 25 + (k - 5);
    } else if (fmt === "B") {
      top = 12;
      if (k >= 1 && k <= 4) j = 8 + (k - 1);
      else if (k >= 5 && k <= 10) j = 25 + (k - 5);
      else if (k === 11) j = 7;
      else if (k === 12) j = 31;
    } else if (fmt === "U") {
      top = 31;
      if (k >= 12) j = k;
    } else if (fmt === "J") {
      top = 20;
      if (k >= 1 && k <= 10) j = 21 + (k - 1);
      else if (k === 11) j = 20;
      else if (k >= 12 && k <= 19) j = k;
      else if (k === 20) j = 31;
    } else {
      return [];
    }
    if (j !== null) out.push({ k, j });
    else if (k > top) out.push({ k, sign: true });
    else out.push({ k, zero: true });
  }
  return out;
}

/** The immediate value built from its bit sources (a signed 32-bit number). */
export function immFrom(w: number, map: Src[]): number {
  let v = 0;
  for (const s of map) {
    const b = "j" in s ? bit(w, s.j) : "sign" in s ? bit(w, 31) : 0;
    v |= b << s.k;
  }
  return v | 0;
}

const f = (name: string, kind: FieldKind, hi: number, lo: number, w: number): Field => ({ name, kind, hi, lo, value: bits(w, hi, lo) });

/** The instruction-bit ranges of each immediate segment, named by the immediate bits they hold. */
function immFields(fmt: Fmt, w: number): Field[] {
  const map = immMap(fmt).filter((s): s is { k: number; j: number } => "j" in s);
  // group runs of consecutive instruction bits that hold consecutive immediate bits
  const byJ = [...map].sort((a, b) => b.j - a.j);
  const out: Field[] = [];
  let start = 0;
  for (let i = 1; i <= byJ.length; i++) {
    const prev = byJ[i - 1];
    const cur = byJ[i];
    if (cur && cur.j === prev.j - 1 && cur.k === prev.k - 1) continue;
    const first = byJ[start];
    const name = first.k === prev.k ? `imm[${first.k}]` : `imm[${first.k}:${prev.k}]`;
    out.push(f(name, "imm", first.j, prev.j, w));
    start = i;
  }
  return out;
}

const reg = (n: number) => `x${n}`;
const FENCE_BITS = "iorw";
const fenceSet = (v: number): string => {
  let s = "";
  for (let i = 0; i < 4; i++) if (v & (8 >> i)) s += FENCE_BITS[i];
  return s || "0";
};

export function decode(word: number): Decoded {
  const w = word >>> 0;
  const op = OPCODES[w & 0x7f];
  const rd = bits(w, 11, 7);
  const rs1 = bits(w, 19, 15);
  const rs2 = bits(w, 24, 20);
  const f3 = bits(w, 14, 12);
  const f7 = bits(w, 31, 25);
  const opField = f("opcode", "opcode", 6, 0, w);
  if (!op) {
    return { word: w, fmt: null, text: null, why: `opcode ${bits(w, 6, 0).toString(2).padStart(7, "0")} is not an RV32I opcode`, fields: [opField], imm: null, immValue: null };
  }
  const fmt = op.fmt;
  let fields: Field[];
  let imm: Src[] | null = fmt === "R" ? null : immMap(fmt);
  let text: string | null = null;
  let why = "";
  const immValue = () => immFrom(w, imm!);

  const rdF = f("rd", "rd", 11, 7, w);
  const rs1F = f("rs1", "rs1", 19, 15, w);
  const rs2F = f("rs2", "rs2", 24, 20, w);
  const f3F = f("funct3", "funct3", 14, 12, w);
  const sorted = (fs: Field[]) => fs.sort((a, b) => b.hi - a.hi);

  switch (op.name) {
    case "OP": {
      fields = [f("funct7", "funct7", 31, 25, w), rs2F, rs1F, f3F, rdF, opField];
      const m = f7 === 0 ? OP0[f3] : f7 === 0b0100000 ? OP1[f3] : null;
      if (m) text = `${m} ${reg(rd)}, ${reg(rs1)}, ${reg(rs2)}`;
      else why = `funct7 ${f7.toString(2).padStart(7, "0")} with funct3 ${f3.toString(2).padStart(3, "0")} is not an RV32I operation`;
      break;
    }
    case "OP-IMM": {
      if (f3 === 1 || f3 === 5) {
        // shifts: imm[11:5] acts as funct7, imm[4:0] is the shift amount
        fields = [f("funct7", "funct7", 31, 25, w), f("shamt", "shamt", 24, 20, w), rs1F, f3F, rdF, opField];
        imm = Array.from({ length: 32 }, (_, k): Src => (k <= 4 ? { k, j: 20 + k } : { k, zero: true }));
        const m = f3 === 1 ? (f7 === 0 ? "slli" : null) : f7 === 0 ? "srli" : f7 === 0b0100000 ? "srai" : null;
        if (m) text = `${m} ${reg(rd)}, ${reg(rs1)}, ${rs2}`;
        else why = `funct7 ${f7.toString(2).padStart(7, "0")} is not a valid RV32I shift (shamt[5] must be 0)`;
      } else {
        fields = [...immFields("I", w), rs1F, f3F, rdF, opField];
        text = `${OPIMM[f3]} ${reg(rd)}, ${reg(rs1)}, ${immValue()}`;
      }
      break;
    }
    case "LOAD": {
      fields = [...immFields("I", w), rs1F, f3F, rdF, opField];
      const m = LOAD[f3];
      if (m) text = `${m} ${reg(rd)}, ${immValue()}(${reg(rs1)})`;
      else why = `funct3 ${f3.toString(2).padStart(3, "0")} is not an RV32I load`;
      break;
    }
    case "JALR": {
      fields = [...immFields("I", w), rs1F, f3F, rdF, opField];
      if (f3 === 0) text = `jalr ${reg(rd)}, ${immValue()}(${reg(rs1)})`;
      else why = "JALR needs funct3 000";
      break;
    }
    case "STORE": {
      fields = [...immFields("S", w), rs2F, rs1F, f3F, opField];
      const m = STORE[f3];
      if (m) text = `${m} ${reg(rs2)}, ${immValue()}(${reg(rs1)})`;
      else why = `funct3 ${f3.toString(2).padStart(3, "0")} is not an RV32I store`;
      break;
    }
    case "BRANCH": {
      fields = [...immFields("B", w), rs2F, rs1F, f3F, opField];
      const m = BRANCH[f3];
      if (m) text = `${m} ${reg(rs1)}, ${reg(rs2)}, ${immValue()}`;
      else why = `funct3 ${f3.toString(2).padStart(3, "0")} is not an RV32I branch`;
      break;
    }
    case "LUI":
    case "AUIPC": {
      fields = [...immFields("U", w), rdF, opField];
      text = `${op.name.toLowerCase()} ${reg(rd)}, ${bits(w, 31, 12)}`;
      break;
    }
    case "JAL": {
      fields = [...immFields("J", w), rdF, opField];
      text = `jal ${reg(rd)}, ${immValue()}`;
      break;
    }
    case "MISC-MEM": {
      imm = null;
      fields = [f("fm", "fence", 31, 28, w), f("pred", "fence", 27, 24, w), f("succ", "fence", 23, 20, w), rs1F, f3F, rdF, opField];
      const fm = bits(w, 31, 28);
      const pred = bits(w, 27, 24);
      const succ = bits(w, 23, 20);
      if (f3 !== 0) why = f3 === 1 ? "funct3 001 is fence.i, which is Zifencei, not RV32I" : `funct3 ${f3.toString(2).padStart(3, "0")} is not an RV32I fence`;
      else if (rd || rs1) why = "rd and rs1 are reserved in a fence and must be 0";
      else if (fm === 0b1000 && pred === 0b0011 && succ === 0b0011) text = "fence.tso";
      else if (fm !== 0) why = "fm values other than 0000 (and 1000 for fence.tso) are reserved";
      else text = `fence ${fenceSet(pred)}, ${fenceSet(succ)}`;
      break;
    }
    default: {
      // SYSTEM: only ecall and ebreak are in RV32I
      imm = null;
      fields = [f("funct12", "funct12", 31, 20, w), rs1F, f3F, rdF, opField];
      if (w === 0x00000073) text = "ecall";
      else if (w === 0x00100073) text = "ebreak";
      else why = f3 !== 0 ? "SYSTEM with funct3 other than 000 is a CSR instruction (Zicsr), not RV32I" : "only ecall and ebreak are RV32I SYSTEM instructions";
    }
  }
  const valid = text !== null;
  return { word: w, fmt, text, why: valid ? "" : why, fields: sorted(fields), imm, immValue: imm ? immFrom(w, imm) : null };
}

/** The field covering instruction bit i, if any. */
export const fieldAt = (d: Decoded, i: number): Field | undefined => d.fields.find((x) => x.hi >= i && x.lo <= i);

/** The immediate bit that instruction bit i supplies, if any. */
export function immBitOf(d: Decoded, i: number): number | null {
  const s = d.imm?.find((x) => "j" in x && x.j === i);
  return s ? s.k : null;
}

// ---- Assembler, the inverse of decode's disassembly.

const R = (s: string): number => {
  const m = /^x(\d+)$/.exec(s.trim());
  if (!m || Number(m[1]) > 31) throw new Error(`bad register ${s}`);
  return Number(m[1]);
};
const N = (s: string): number => {
  const v = Number(s.trim());
  if (!Number.isInteger(v)) throw new Error(`bad number ${s}`);
  return v;
};
const memOp = (s: string): [number, number] => {
  const m = /^(-?\d+)\((x\d+)\)$/.exec(s.trim());
  if (!m) throw new Error(`bad memory operand ${s}`);
  return [N(m[1]), R(m[2])];
};

function placeImm(fmt: Fmt, v: number): number {
  let w = 0;
  for (const s of immMap(fmt)) if ("j" in s) w |= ((v >>> s.k) & 1) << s.j;
  return w >>> 0;
}

const parseFence = (s: string): number => {
  if (s === "0") return 0;
  let v = 0;
  for (const c of s) {
    const i = FENCE_BITS.indexOf(c);
    if (i < 0) throw new Error(`bad fence set ${s}`);
    v |= 8 >> i;
  }
  return v;
};

/** Assembles one instruction in decode's syntax. Throws on anything else. */
export function assemble(text: string): number {
  const t = text.trim();
  const sp = t.indexOf(" ");
  const m = sp < 0 ? t : t.slice(0, sp);
  const ops = sp < 0 ? [] : t.slice(sp + 1).split(",").map((x) => x.trim());
  const enc = (o: number, rd = 0, f3 = 0, rs1 = 0, rs2 = 0, f7 = 0) => ((f7 << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | o) >>> 0;
  if (m === "ecall") return 0x73;
  if (m === "ebreak") return 0x00100073;
  if (m === "fence.tso") return 0x8330000f;
  if (m === "fence") return ((parseFence(ops[0]) << 24) | (parseFence(ops[1]) << 20) | 0x0f) >>> 0;
  let i = OP0.indexOf(m);
  if (i >= 0) return enc(0b0110011, R(ops[0]), i, R(ops[1]), R(ops[2]), 0);
  i = OP1.indexOf(m);
  if (i >= 0) return enc(0b0110011, R(ops[0]), i, R(ops[1]), R(ops[2]), 0b0100000);
  if (m === "slli" || m === "srli" || m === "srai") {
    const sh = N(ops[2]);
    if (sh < 0 || sh > 31) throw new Error("shift amount out of range");
    return enc(0b0010011, R(ops[0]), m === "slli" ? 1 : 5, R(ops[1]), sh, m === "srai" ? 0b0100000 : 0);
  }
  i = OPIMM.indexOf(m);
  const i12 = (v: number) => {
    if (v < -2048 || v > 2047) throw new Error("immediate out of range");
    return placeImm("I", v);
  };
  if (i >= 0) return (enc(0b0010011, R(ops[0]), i, R(ops[1])) | i12(N(ops[2]))) >>> 0;
  i = LOAD.indexOf(m);
  if (i >= 0) {
    const [off, base] = memOp(ops[1]);
    return (enc(0b0000011, R(ops[0]), i, base) | i12(off)) >>> 0;
  }
  if (m === "jalr") {
    const [off, base] = memOp(ops[1]);
    return (enc(0b1100111, R(ops[0]), 0, base) | i12(off)) >>> 0;
  }
  i = STORE.indexOf(m);
  if (i >= 0) {
    const [off, base] = memOp(ops[1]);
    if (off < -2048 || off > 2047) throw new Error("immediate out of range");
    return (enc(0b0100011, 0, i, base, R(ops[0])) | placeImm("S", off)) >>> 0;
  }
  i = BRANCH.indexOf(m);
  if (i >= 0) {
    const off = N(ops[2]);
    if (off % 2 || off < -4096 || off > 4094) throw new Error("branch offset out of range");
    return (enc(0b1100011, 0, i, R(ops[0]), R(ops[1])) | placeImm("B", off)) >>> 0;
  }
  if (m === "lui" || m === "auipc") {
    const v = N(ops[1]);
    if (v < 0 || v > 0xfffff) throw new Error("upper immediate out of range");
    return ((v << 12) | (R(ops[0]) << 7) | (m === "lui" ? 0b0110111 : 0b0010111)) >>> 0;
  }
  if (m === "jal") {
    const off = N(ops[1]);
    if (off % 2 || off < -(1 << 20) || off >= 1 << 20) throw new Error("jump offset out of range");
    return ((R(ops[0]) << 7) | 0b1101111 | placeImm("J", off)) >>> 0;
  }
  throw new Error(`unknown mnemonic ${m}`);
}

export const hex = (w: number): string => `0x${(w >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;

/** Parses a word typed as hex (with or without 0x) or as 32 binary digits; null if neither. */
export function parseWord(s: string): number | null {
  const t = s.trim().replace(/_/g, "").replace(/\s+/g, "");
  if (/^[01]{32}$/.test(t)) return parseInt(t, 2) >>> 0;
  const h = t.replace(/^0x/i, "");
  if (/^[0-9a-f]{1,8}$/i.test(h)) return parseInt(h, 16) >>> 0;
  return null;
}
