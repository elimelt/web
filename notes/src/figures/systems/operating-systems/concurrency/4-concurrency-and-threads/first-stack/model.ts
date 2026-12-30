// A forged first stack: ten zeroed words, the address of f in one of them and
// the saved stack pointer at another. What happens when swap() is given it?
// The answers match 200 native runs (forge.jsonl beside the note's scripts).

import { Fault, REGS, SWAP, step, type Machine, type Memory } from "../swap.ts";

export const WORDS = 10;
/** Any multiple of 16 does for the address just above the top word. */
const TOP = 0x10000;
const F = 0x401136;

export interface Outcome {
  end: "fault" | "zero" | "printf" | "f returned" | "works";
  /** For each word, counted from 1 at the top: the instruction that took it. */
  taken: Record<number, string>;
  /** The instruction at which the thread crashed, if it did so in swap(). */
  at?: string;
  /** The word that a ret took its address from. */
  word?: number;
  /** Words between rsp and the top when it ended inside swap(), after a ret, or in f's ret. */
  sp: number;
}

export function run(fWord: number, spWord: number, returns: boolean): Outcome {
  const words = new Map<number, number>();
  for (let i = 1; i <= WORDS; i++) words.set(TOP - 8 * i, i === fWord ? F : 0);
  const memory: Memory = {
    read(at) {
      if (!words.has(at)) throw new Fault();
      return words.get(at)!;
    },
    write: (at, word) => void words.set(at, word),
  };
  const above = (at: number): number => (TOP - at) / 8;
  const m: Machine = { rsp: 0, regs: Object.fromEntries(REGS.map((r) => [r, 0])) as Machine["regs"], rip: null, saved: null };
  const taken: Outcome["taken"] = {};

  // The pushes and the first mov act on main's stack, which isn't drawn.
  for (const op of SWAP.slice(7)) {
    const from = above(m.rsp);
    try {
      step(op, m, memory, TOP - 8 * spWord);
    } catch (e) {
      if (!(e instanceof Fault)) throw e;
      return { end: "fault", taken, at: op, sp: from };
    }
    if (op !== "mov %rsi, %rsp") taken[from] = op;
  }
  if (m.rip !== F) return { end: "zero", taken, word: above(m.rsp) + 1, sp: above(m.rsp) };

  // f begins. A function may assume that its caller's call left rsp 8 bytes
  // short of a multiple of 16, and printf uses that to store 1.5.
  if (m.rsp % 16 !== 8) return { end: "printf", taken, sp: above(m.rsp) };
  if (!returns) return { end: "works", taken, sp: above(m.rsp) };
  const word = above(m.rsp);
  m.rip = memory.read(m.rsp);
  if (m.rip !== 0) throw new Error("unreachable: only f's own word isn't zero");
  return { end: "f returned", taken, word, sp: word - 1 };
}
