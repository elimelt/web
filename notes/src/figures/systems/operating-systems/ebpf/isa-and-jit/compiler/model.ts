// The compiler that the page prints, run on a program typed as text.

import { compile } from "../../../../../../../content/systems/operating-systems/ebpf/isa-and-jit-experiments/jit.mjs";
import { disassemble, type X86 } from "../disasm.ts";
import { finish, parse, type Insn } from "./bpf.ts";

export interface Row {
  /** Empty for a blank line or a comment. */
  x86: X86[];
  error?: string;
}
export interface Result {
  rows: Row[];
  instructions: number;
  bytes: number;
}

export const MOST = 60;
export const START = `r1 += r2
r6 = r1
r3 = *(u16 *)(r1 + 12)
r3 &= r4
if r3 != 8 goto +1
r0 = 2
exit`;

const NOTHING: Insn = { op: "=", d: 0, s: 0, w: 1 };

export function run(source: string): Result {
  const lines = source.split("\n").slice(0, MOST);
  const rows: Row[] = lines.map(() => ({ x86: [] }));
  const program: Insn[] = [], lineOf: number[] = [];
  lines.forEach((line, i) => {
    if (!line.replace(/(\/\/|#|;).*$/, "").trim()) return;
    lineOf.push(i);
    try {
      program.push(parse(line.slice(0, 200)));
    } catch (e) {
      rows[i].error = (e as Error).message;
      program.push(NOTHING);
    }
  });
  program.forEach((p, i) => {
    const to = i + 1 + (p.off ?? 0);
    if ((p.op === "if" || p.op === "goto") && (to < 0 || to >= program.length)) {
      rows[lineOf[i]].error = "this jump leaves the program";
      program[i] = NOTHING;
    }
  });
  const code: number[][] = compile(finish(program)).code;
  code.forEach((bytes, i) => (rows[lineOf[i]].x86 = disassemble(bytes)));
  return { rows, instructions: rows.filter((r) => !r.error).length - (rows.length - lineOf.length), bytes: code.flat().length };
}
