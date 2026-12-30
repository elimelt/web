// A loop that ends in a conditional jump back to its start: how long is the
// jump? The compiler starts from a guess and repeats until nothing changes.

import { compile, jump } from "../../../../../../../content/systems/operating-systems/ebpf/isa-and-jit-experiments/jit.mjs";

export const FEWEST = 110;
export const MOST = 134;
export const REACH = 128;

export interface Ending {
  /** Bytes of the jump, and the bytes themselves. */
  size: number;
  code: number[];
  /** From the end of the jump back to the start of the loop. */
  back: number;
}

/** A program whose compiled body, the comparison included, has `body` bytes. */
function loop(body: number): object[] {
  const inside = body - 3, threes = (((-inside % 4) + 4) % 4), fours = (inside - 3 * threes) / 4;
  const code = [...Array(threes).fill({ op: "+=", d: 3, s: 4 }), ...Array(fours).fill({ op: "+=", d: 3, k: 5 })];
  return [...code, { op: "if", test: "!=", d: 1, k: 0, off: -code.length - 1 }];
}

export function settle(body: number, guess: number): Ending {
  const all: number[][] = compile(loop(body), guess).code;
  const code = all.at(-1)!.slice(3), size = code.length;
  if (all.flat().length !== body + size) throw new Error("the body has another size");
  return { size, code, back: body + size };
}

export const long = (body: number): Ending => settle(body, 64);
export const short = (body: number): Ending => settle(body, 0);

/** Both endings are right if each jump lands on the loop's start. */
export const lands = (e: Ending): boolean => String(jump(0x75, -e.back)) === String(e.code);
