// The fifteen instructions of swap() in uthread.c's swap.S, run on a small
// memory of words. Both figures and their tests use it.

export const REGS = ["rbp", "rbx", "r12", "r13", "r14", "r15"] as const;
export type Reg = (typeof REGS)[number];

export const SWAP = [
  ...REGS.map((r) => `push %${r}`),
  "mov %rsp, (%rdi)",
  "mov %rsi, %rsp",
  ...[...REGS].reverse().map((r) => `pop %${r}`),
  "ret",
];

export interface Machine {
  rsp: number;
  regs: Record<Reg, number>;
  /** Set by ret. */
  rip: number | null;
  /** Set by the first mov: what the sleeping thread's sp will hold. */
  saved: number | null;
}

export interface Memory {
  /** Throws a Fault for an address that can't be read. */
  read(at: number): number;
  write(at: number, word: number): void;
}

export class Fault extends Error {}

/** Runs one instruction. `load` is swap's second argument, in %rsi. */
export function step(op: string, m: Machine, memory: Memory, load: number): void {
  const reg = op.slice(-3) as Reg;
  if (op.startsWith("push")) memory.write((m.rsp -= 8), m.regs[reg]);
  else if (op.startsWith("pop")) {
    m.regs[reg] = memory.read(m.rsp);
    m.rsp += 8;
  } else if (op === "ret") {
    m.rip = memory.read(m.rsp);
    m.rsp += 8;
  } else if (op === "mov %rsi, %rsp") m.rsp = load;
  else m.saved = m.rsp;
}
