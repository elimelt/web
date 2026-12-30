// sum(a, 4) on the machine: sum.c built by clang 18.1.3 (-O2 -march=rv32i) and
// linked at 0x1000. The words are the ELF's; the test compares them with it.

import { LIMIT_SHOWN, type Run } from "./types.ts";
import { type Cycle, type Jam, type Machine, step, u32, write } from "./model.ts";

export const TEXT = 0x1000;
export const DATA = 0x2000;
export const SUM = 0x100c;
export const RETURN = 0x1008;
const LIMIT = 2000;

export const WORDS = [
  0x00003137, 0x030000ef, 0x00100073, 0x00000613, 0x00b05e63, 0x00259593, 0x00b505b3, 0x00052683, 0x00450513, 0x00c68633, 0xfeb51ae3, 0x00060513, 0x00008067,
  0xff010113, 0x00112623, 0x00002537, 0x00050513, 0x00400593, 0xfc5ff0ef, 0x000025b7, 0x00a5a823, 0x00000513, 0x00c12083, 0x01010113, 0x00008067,
];
/** The assembly of sum, as llvm-mc prints it, with labels for the two branch targets. */
export const ASM: Record<number, string> = {
  0x100c: "addi a2, zero, 0", 0x1010: "bge zero, a1, done", 0x1014: "slli a1, a1, 2", 0x1018: "add a1, a0, a1", 0x101c: "lw a3, 0(a0)",
  0x1020: "addi a0, a0, 4", 0x1024: "add a2, a3, a2", 0x1028: "bne a0, a1, loop", 0x102c: "addi a0, a2, 0", 0x1030: "jalr zero, 0(ra)",
};

export function boot(pc: number): Machine {
  const m: Machine = { pc, regs: new Array(32).fill(0), mem: new Map() };
  WORDS.forEach((w, i) => write(m, TEXT + 4 * i, w, 4));
  [3, -1, 4, 1, 0].forEach((v, i) => write(m, DATA + 4 * i, v, 4));
  return m;
}

/** Calls sum(a, 4) and follows it until it returns, goes wrong, or has run 2,000 instructions. */
export function runSum(jam: Jam = null): Run {
  const m = boot(SUM);
  m.regs[1] = RETURN;
  m.regs[10] = DATA;
  m.regs[11] = 4;
  const cycles: Cycle[] = [];
  const regs: number[][] = [];
  let n = 0;
  const done = (end: Run["end"], at = 0): Run => ({ jam, end, at, n, cycles, regs, last: m.regs, mem: m.mem });
  while (n < LIMIT) {
    if (m.pc % 4 || m.pc < TEXT || m.pc >= TEXT + 4 * WORDS.length) return done("lost", m.pc);
    if (m.pc === RETURN) return done("returns");
    const c = step(m, jam);
    if ("stop" in c) return done(c.stop, u32(c.at));
    n++;
    if (cycles.length < LIMIT_SHOWN) {
      cycles.push(c);
      regs.push(m.regs.slice());
    }
  }
  return done("endless");
}
