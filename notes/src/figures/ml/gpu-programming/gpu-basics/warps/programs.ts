// Three loop bodies compiled by nvcc 13.5 for sm_90, as extract.py parsed them
// from the machine code. model.test.ts compares them with programs.json.

export interface Ins {
  cls: "alu" | "load" | "store" | "branch";
  dst: string[];
  src: string[];
  /** Bytes the whole warp moves. */
  bytes?: number;
}

const regs = (s: string): string[] => (s ? s.split(" ") : []);
const alu = (dst: string, src: string): Ins => ({ cls: "alu", dst: regs(dst), src: regs(src) });
const load = (dst: string, src: string, bytes: number): Ins => ({ cls: "load", dst: regs(dst), src: regs(src), bytes });
const store = (src: string, bytes: number): Ins => ({ cls: "store", dst: [], src: regs(src), bytes });
const branch: Ins = { cls: "branch", dst: [], src: ["P0"] };
const fma = alu("R0", "R0 R6 R7");

export const PROGRAMS = {
  add: [
    alu("R2 R3", "R0 R8"),
    alu("R4 R5", "R0 R10"),
    load("R3", "R2 R3", 128),
    load("R4", "R4 R5", 128),
    alu("R6 R7", "R0 R12"),
    alu("R0", "R0"),
    alu("P0", "R0"),
    alu("R15", "R4 R3"),
    store("R6 R7 R15", 128),
    branch,
  ],
  add_v4: [
    alu("R4 R5", "R0 R8"),
    alu("R2 R3", "R0 R10"),
    load("R4 R5 R6 R7", "R4 R5", 512),
    load("R16 R17 R18 R19", "R2 R3", 512),
    alu("R19", "R7 R19"),
    alu("R18", "R6 R18"),
    alu("R17", "R5 R17"),
    alu("R16", "R4 R16"),
    alu("R6 R7", "R0 R12"),
    alu("R0", "R0"),
    store("R6 R7 R16 R17 R18 R19", 512),
    alu("P0", "R0"),
    branch,
  ],
  poly: [
    alu("R10 R11", "R9 R2"),
    load("R10", "R10 R11", 128),
    alu("R0", "R10 R6 R7"),
    alu("R10 R11", "R9 R4"),
    alu("R9", "R9"),
    fma,
    alu("P0", "R9"),
    ...Array<Ins>(125).fill(fma),
    alu("R13", "R0 R6 R7"),
    store("R10 R11 R13", 128),
    branch,
  ],
} satisfies Record<string, Ins[]>;
