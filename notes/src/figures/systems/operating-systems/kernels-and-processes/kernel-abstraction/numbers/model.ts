// The twelve instructions again, grouped by the number each is compared with.

import { CASES, LINUX, level, verdict, type Case, type Dial, type Level, type Setup, type Verdict } from "../twelve/model.ts";

export { LINUX, type Setup };

export interface Group {
  name: string;
  /** Where the number is kept. */
  where: string;
  dial?: Dial;
  cases: string[];
}

export const GROUPS: Group[] = [
  { name: "Always 0", where: "built into the instruction", cases: ["hlt", "rdmsr", "popf_iopl"] },
  { name: "I/O privilege level", where: "two bits of the flags register", dial: "iopl", cases: ["cli", "popf_if"] },
  { name: "Level of gate 3", where: "entry 3 of the interrupt table", dial: "gate3", cases: ["int3"] },
  { name: "Level of gate 14", where: "entry 14 of the interrupt table", dial: "gate14", cases: ["int14"] },
  { name: "User bit of the page", where: "the page table; clear counts as 0, set as 3", dial: "page", cases: ["load_kernel"] },
  { name: "Mode to return to", where: "the program's own stack", cases: ["iretq_0", "iretq_3"] },
  { name: "No check", where: "nothing is compared", cases: ["read_cs", "cpuid"] },
];

export const SHORT: Record<string, string> = {
  hlt: "hlt",
  rdmsr: "rdmsr",
  popf_iopl: "popfq, I/O level 3",
  cli: "cli",
  popf_if: "popfq, disable interrupts",
  int3: "int3",
  int14: "int $14",
  load_kernel: "read a kernel byte",
  iretq_0: "iretq to kernel mode",
  iretq_3: "iretq to user mode",
  read_cs: "mov %cs, %ax",
  cpuid: "cpuid",
};

export interface Line {
  id: string;
  verdict: Verdict;
  /** "3 ≤ 0", or empty where nothing is compared. */
  test: string;
  /** Different from an ordinary program on Linux. */
  changed: boolean;
}

export function line(id: string, s: Setup): Line {
  const c = CASES.find((x) => x.id === id) as Case;
  const n = level(c, s);
  const v = verdict(c, s);
  return { id, verdict: v, test: n === null ? "" : `${s.mode} ≤ ${n}`, changed: v !== verdict(c, LINUX) };
}

/** What each departure from Linux's numbers would mean. */
export function meaning(s: Setup): string[] {
  if (s.mode === 0) return ["In kernel mode all twelve run, because 0 is no greater than any of the numbers."];
  const out: string[] = [];
  if (s.iopl === 3) out.push("A program can disable interrupts and loop. The timer interrupt is then blocked, and the kernel cannot take the processor back.");
  if (s.gate3 === 0) out.push("`int3` raises a general protection fault, so debuggers cannot use it for breakpoints.");
  if (s.gate14 === 3) out.push("A program can raise exception 14 without a page fault. The processor pushes an error code for a real one and none for `int $14`, so the kernel's page fault handler would read the wrong words from its stack.");
  if (s.page === 3) out.push("Programs can read the kernel's memory.");
  return out.length ? out : ["These are the numbers Linux sets for an ordinary program."];
}

const DIALS: Dial[] = ["mode", "iopl", "gate3", "gate14", "page"];

/** "iopl=3": Linux's numbers but for that one. */
export function parse(state: string): Setup {
  const s: Setup = { ...LINUX };
  for (const word of state.split(/\s+/).filter(Boolean)) {
    const [dial, value] = word.split("=");
    if (!DIALS.includes(dial as Dial) || (value !== "0" && value !== "3")) throw new Error(`unknown state ${word}`);
    s[dial as Dial] = Number(value) as Level;
  }
  return s;
}
