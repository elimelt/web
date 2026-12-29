// The two recordings behind the planting figures: an empty program put on each
// instruction of add() on Linux 6.18, and on each of the kernel's getppid() on
// Linux 7.4. Nothing is simulated here; data.json is made by figure_data.py.

import data from "./data.json" with { type: "json" };

/** What the kernel put at the address: a breakpoint, a call or a jump. */
export type Way = "trap" | "call" | "jump";

export interface State {
  when: string;
  bytes: string;
  what: string;
  /** What the program under the probe answered in this state. */
  answer?: number;
}

export interface Row {
  at: number;
  text: string;
  way: Way;
  /** Null where the kernel refuses the probe. */
  cost: number | null;
  states: State[];
}

export interface Board {
  name: string;
  rows: Row[];
  /** The row planted before the reader touches anything. */
  start: number;
  /** The row the printed page shows. */
  shown: number;
  costHead: string;
  costUnit: string;
  answers: boolean;
}

/** Which bytes of b differ from a. */
export function changed(a: string, b: string): boolean[] {
  const x = a.split(" ");
  return b.split(" ").map((byte, i) => byte !== x[i]);
}

function userRow(r: (typeof data.user.rows)[number]): Row {
  const call = r.after.startsWith("e8");
  return {
    at: r.at,
    text: r.insn,
    way: call ? "call" : "trap",
    cost: r.ns,
    states: [
      { when: "As compiled", bytes: r.before, what: r.insn, answer: 4 },
      { when: "Probe attached", bytes: r.attached, what: "a breakpoint, int3", answer: r.first },
      { when: "After the first call", bytes: r.after, what: call ? "a call to code the kernel added" : "still the breakpoint", answer: r.second },
    ],
  };
}

export const USER: Board = {
  name: "add()",
  rows: data.user.rows.map(userRow),
  start: 0,
  shown: 3,
  costHead: "Time per call",
  costUnit: " ns",
  answers: true,
};

/** What stands at the address in the end, and who runs what it displaced. */
const LATER: Record<string, string> = {
  "call __task_pid_nr_ns": "still the breakpoint: the kernel makes the call itself",
  cltq: "still the breakpoint: the instruction is stepped",
  ret: "still the breakpoint: the kernel returns by itself",
};

const at = data.kernel.rows.map((r) => r.offset);
const text = (s: string, from: number, to: number): string => s.split(" ").slice(from, to).join(" ");

function kernelRow(r: (typeof data.kernel.rows)[number], i: number): Row {
  const was = data.kernel.text;
  const lastChange = Math.max(changed(was, r.attached).lastIndexOf(true), changed(was, r.later).lastIndexOf(true));
  // Whole instructions, as many as the probe touched.
  const end = [...at, was.split(" ").length].find((x) => x > lastChange && x > r.offset)!;
  const cut = (s: string): string => text(s, r.offset, end);
  const atOnce = cut(r.attached).startsWith("cc") ? "trap" : "call";
  const way: Way = atOnce === "call" ? "call" : cut(r.later).startsWith("e9") ? "jump" : "trap";
  const covered = data.kernel.rows.filter((x) => x.offset >= r.offset && x.offset < end).map((x) => x.insn);
  return {
    at: r.offset,
    text: r.insn,
    way,
    cost: r.instructions,
    states: [
      { when: "Before", bytes: cut(was), what: covered.join(", then ") },
      { when: "Probe attached", bytes: cut(r.attached), what: way !== "call" ? "a breakpoint, int3" : i === 0 ? "a call, in the nop after it" : "a call into the tracing code" },
      { when: "A moment later", bytes: cut(r.later), what: way === "call" ? "still the call" : way === "jump" ? "a jump to a copy, with no trap" : LATER[r.insn] },
    ],
  };
}

export const KERNEL: Board = {
  name: "the kernel’s getpid()",
  rows: data.kernel.rows.map(kernelRow),
  start: 0,
  shown: 2,
  costHead: "Instructions added to a call",
  costUnit: "",
  answers: false,
};

export const BOARDS: Record<string, Board> = { user: USER, kernel: KERNEL };
