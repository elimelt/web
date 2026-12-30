// Twelve instructions, the number each is compared with, and what follows.
// The rule is one line in verdict(). The tests hold it to two recordings:
// twelve.tsv (an ordinary Linux program) and rings/rings.tsv (a small kernel
// that tried all 32 settings of the numbers).

export type Verdict = "runs" | "refused" | "ignored";
export const VERDICTS: Verdict[] = ["runs", "refused", "ignored"];

/** 3 is user mode, 0 is kernel mode. x86 has 1 and 2 as well; nobody here uses them. */
export type Level = 0 | 3;

export interface Setup {
  mode: Level;
  iopl: Level;
  gate3: Level;
  gate14: Level;
  page: Level;
}
export type Dial = keyof Setup;

/** As Linux sets them for an ordinary program. */
export const LINUX: Setup = { mode: 3, iopl: 0, gate3: 3, gate14: 0, page: 0 };

export interface Case {
  id: string;
  code: string;
  /** What it asks for. */
  asks: string;
  /** Where the number it is compared with comes from; null: it is compared with nothing. */
  needs: Dial | Level | null;
  /** Its answer to too high a mode is silence, not a fault. */
  silent?: true;
}

export const CASES: Case[] = [
  { id: "hlt", code: "hlt", asks: "stop the processor until an interrupt comes", needs: 0 },
  { id: "read_cs", code: "mov %cs, %ax", asks: "read the code segment register", needs: null },
  { id: "cli", code: "cli", asks: "turn interrupts off", needs: "iopl" },
  { id: "popf_if", code: "popfq", asks: "load the flags register, with interrupts off", needs: "iopl", silent: true },
  { id: "cpuid", code: "cpuid", asks: "ask which processor this is", needs: null },
  { id: "int3", code: "int3", asks: "raise exception 3, a breakpoint", needs: "gate3" },
  { id: "int14", code: "int $14", asks: "raise exception 14, a page fault", needs: "gate14" },
  { id: "iretq_3", code: "iretq", asks: "return from an interrupt, into user mode", needs: 3 },
  { id: "iretq_0", code: "iretq", asks: "return from an interrupt, into kernel mode", needs: 0 },
  { id: "rdmsr", code: "rdmsr", asks: "read one of the processor's settings", needs: 0 },
  { id: "load_kernel", code: "mov (%rax), %al", asks: "read a byte of the kernel's memory", needs: "page" },
  { id: "popf_iopl", code: "popfq", asks: "load the flags register, with more I/O rights", needs: 0, silent: true },
];

export const find = (id: string): Case => {
  const c = CASES.find((x) => x.id === id);
  if (!c) throw new Error(`no case ${id}`);
  return c;
};

export const level = (c: Case, s: Setup): Level | null => (typeof c.needs === "string" ? s[c.needs] : c.needs);

/** The whole of the protection: is the mode at most the number? */
export function verdict(c: Case, s: Setup): Verdict {
  const n = level(c, s);
  if (n === null || s.mode <= n) return "runs";
  return c.silent ? "ignored" : "refused";
}

/** What the ordinary program saw, by case: the second column of twelve.tsv. */
export function recorded(tsv: string): Map<string, string> {
  return new Map(tsv.trimEnd().split("\n").map((l) => l.split("\t") as [string, string]));
}

/** The recording in a sentence. */
export function result(id: string, saw: string): string {
  const fault = /^vector (\d+), error (0x[0-9a-f]+)/.exec(saw);
  if (id === "int3") return "The kernel received exception 3, which is all that `int3` asks for, and stopped the program with `SIGTRAP`.";
  if (id === "int14") return `The kernel received exception ${fault![1]}, a general protection fault, with error code \`${fault![2]}\`. It never saw a 14.`;
  if (id === "load_kernel") return `Exception ${fault![1]}, a page fault, with error code \`${fault![2]}\`.`;
  if (fault) return `Exception ${fault[1]}, a general protection fault, with error code \`${fault[2].replace("0x0", "0")}\`.`;
  const asked = /was (\d), asked for (\d), is (\d)/.exec(saw);
  if (id === "popf_if") return `No fault. The interrupt flag was ${asked![1]}, the program loaded a ${asked![2]}, and it is still ${asked![3]}.`;
  if (id === "popf_iopl") return `No fault. The I/O privilege level was ${asked![1]}, the program loaded a ${asked![2]}, and it is still ${asked![3]}.`;
  if (id === "read_cs") return `It read \`${/0x[0-9a-f]+/.exec(saw)![0]}\`.`;
  if (id === "cpuid") return `It answered “${saw}”.`;
  if (id === "iretq_3") return "The program went on at the address it had put on its stack.";
  throw new Error(`no words for ${id}`);
}
