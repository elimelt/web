// The guest of cpu-experiments/guest.asm, with how often each instruction ran
// and how far each one went. model.test.ts counts the same from the trace.

export type Depth = 0 | 1 | 2; // stays, ends in KVM, comes back to the C program

export interface Step {
  /** Offset of the instruction in the guest's page. */
  at: number;
  text: string;
  runs: number;
  depth: Depth;
  /** What the instruction does, for a reader without x86. */
  gloss: string;
  why: string;
  /** Start of a loop's body, for the bracket in the listing. */
  label?: string;
}

export const STEPS: Step[] = [
  { at: 0x00, text: "mov cx, 1000", gloss: "count from 1,000", runs: 1, depth: 0, why: "" },
  { at: 0x03, text: "add ax, cx", gloss: "add the count to a sum", runs: 1000, depth: 0, why: "ran 1,000 times", label: "sum" },
  { at: 0x05, text: "loop sum", gloss: "count down, and again until zero", runs: 1000, depth: 0, why: "ran 1,000 times" },
  { at: 0x07, text: "cli", gloss: "turn interrupts off", runs: 1, depth: 0, why: "the guest’s own flag" },
  { at: 0x08, text: "sti", gloss: "turn interrupts on", runs: 1, depth: 0, why: "the same flag" },
  { at: 0x09, text: "xor eax, eax", gloss: "question 0: who made the processor?", runs: 1, depth: 0, why: "" },
  { at: 0x0c, text: "cpuid", gloss: "ask it", runs: 1, depth: 1, why: "KVM answered" },
  { at: 0x0e, text: "mov dx, 0x3f8", gloss: "the serial line’s port", runs: 1, depth: 0, why: "" },
  { at: 0x11, text: "mov cx, 3", gloss: "three letters", runs: 1, depth: 0, why: "" },
  { at: 0x14, text: "mov al, bl", gloss: "take one letter of the answer", runs: 3, depth: 0, why: "", label: "print" },
  { at: 0x16, text: "out dx, al", gloss: "write it to the port", runs: 3, depth: 2, why: "3 times, a byte each" },
  { at: 0x17, text: "shr ebx, 8", gloss: "on to the next letter", runs: 3, depth: 0, why: "" },
  { at: 0x1b, text: "loop print", gloss: "count down, and again until zero", runs: 3, depth: 0, why: "" },
  { at: 0x1d, text: "hlt", gloss: "halt", runs: 1, depth: 2, why: "program ends" },
];

export interface Score {
  marked: number;
  right: number;
  missed: string[];
  extra: string[];
}

const names = (steps: Step[]) => [...new Set(steps.map((s) => s.text.split(" ")[0]))];

export function score(marks: readonly boolean[]): Score {
  const leaves = (s: Step) => s.depth > 0;
  return {
    marked: marks.filter(Boolean).length,
    right: STEPS.filter((s, i) => marks[i] === leaves(s)).length,
    missed: names(STEPS.filter((s, i) => leaves(s) && !marks[i])),
    extra: names(STEPS.filter((s, i) => !leaves(s) && marks[i])),
  };
}

export const EXITS = STEPS.reduce((n, s) => n + (s.depth ? s.runs : 0), 0);
export const RETURNS = STEPS.reduce((n, s) => n + (s.depth === 2 ? s.runs : 0), 0);
export const EXECUTED = STEPS.reduce((n, s) => n + s.runs, 0);
