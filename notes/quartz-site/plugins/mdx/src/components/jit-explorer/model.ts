// The x86-64 BPF JIT's register assignment (arch/x86/net/bpf_jit_comp.c,
// reg2hex and is_ereg) and helpers that split instruction text into tokens so
// the figure can mark one BPF register and the x86 register that holds it.
// No DOM access: the tests and render.ts run this in Node.

export const BPF_REGS = ["r0", "r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10"] as const;
export type Reg = (typeof BPF_REGS)[number];

/** The 64-bit x86 register for each BPF register. */
export const X86_OF: Record<Reg, string> = {
  r0: "rax", r1: "rdi", r2: "rsi", r3: "rdx", r4: "rcx", r5: "r8",
  r6: "rbx", r7: "r13", r8: "r14", r9: "r15", r10: "rbp",
};

/** What each BPF register is for in the calling convention. */
export const ROLE: Record<Reg, string> = {
  r0: "return value of calls and of the program",
  r1: "first argument; the context pointer on entry",
  r2: "second argument", r3: "third argument", r4: "fourth argument", r5: "fifth argument",
  r6: "callee-saved", r7: "callee-saved", r8: "callee-saved", r9: "callee-saved",
  r10: "read-only frame pointer",
};

const SUB: Record<string, string[]> = {
  rax: ["rax", "eax", "ax", "al"], rdi: ["rdi", "edi", "di", "dil"], rsi: ["rsi", "esi", "si", "sil"],
  rdx: ["rdx", "edx", "dx", "dl"], rcx: ["rcx", "ecx", "cx", "cl"], rbx: ["rbx", "ebx", "bx", "bl"],
  rbp: ["rbp", "ebp", "bp", "bpl"],
  r8: ["r8", "r8d", "r8w", "r8b"], r13: ["r13", "r13d", "r13w", "r13b"], r14: ["r14", "r14d", "r14w", "r14b"], r15: ["r15", "r15d", "r15w", "r15b"],
};

/** Maps every x86 register name (any width) the JIT uses for BPF registers to its BPF register. */
export const BPF_OF_X86: Record<string, Reg> = Object.fromEntries(
  BPF_REGS.flatMap((r) => SUB[X86_OF[r]].map((name) => [name, r] as [string, Reg])),
);

export interface Token { text: string; reg: Reg | null }

/** Splits a BPF instruction's text into tokens, marking register names. */
export function bpfTokens(text: string): Token[] {
  return split(text, /\br(10|[0-9])\b/g, (m) => m as Reg);
}

/** Splits an x86 instruction's text into tokens, marking registers that hold BPF registers. */
export function x86Tokens(text: string): Token[] {
  return split(text, /\b(r(?:8|13|14|15)[dwb]?|[re]?(?:ax|di|si|dx|cx|bx|bp)|al|dil|sil|dl|cl|bl|bpl)\b/g, (m) => BPF_OF_X86[m] ?? null);
}

function split(text: string, re: RegExp, reg: (m: string) => Reg | null): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push({ text: text.slice(last, m.index), reg: null });
    out.push({ text: m[0], reg: reg(m[0]) });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), reg: null });
  return out;
}

/** Whether an x86 instruction is part of the JIT's prologue (patchable nops, frame setup). */
export const isPrologue = (asm: string): boolean => /^(nop\b|push rbp$|mov rbp,rsp$|sub rsp,|endbr64)/.test(asm);

/** Whether an x86 instruction is part of the epilogue the JIT emits for exit. */
export const isEpilogue = (asm: string): boolean => asm === "leave" || asm === "ret";

/** Byte count of an instruction from its (possibly masked) byte string. */
export const byteLen = (bytes: string): number => bytes.split(/\s+/).filter(Boolean).length;

/** How many times each BPF register is named in a list of BPF instruction texts. */
export function regUses(texts: string[]): Record<Reg, number> {
  const out = Object.fromEntries(BPF_REGS.map((r) => [r, 0])) as Record<Reg, number>;
  for (const t of texts) for (const tok of bpfTokens(t)) if (tok.reg) out[tok.reg] += 1;
  return out;
}
