// The loop of sum() on an in-order pipeline of any depth, in closed form.
// `front` stages run from fetch to decode, then one execute stage, `mem`
// memory stages and write back. Values are forwarded to the start of execute;
// a branch gives the next address at the end of execute. Cycles count from 1.

export interface Instr {
  kind: "alu" | "load" | "branch";
  rd: number | null;
  srcs: number[];
}

export interface State {
  /** Where addi stands: 0 above the load, 1 between load and add, 2 below the add. */
  place: 0 | 1 | 2;
  front: number;
  mem: number;
}

export const OPENING: State = { place: 2, front: 2, mem: 1 };
export const FRONTS = [2, 3, 4, 5];
export const MEMS = [1, 2];

/** For each instruction, the cycle in which it enters each stage. */
export function run(prog: Instr[], front: number, mem: number): number[][] {
  const depth = front + mem + 2;
  const X = front;
  const at: number[][] = [];
  prog.forEach((ins, i) => {
    const prev = at[i - 1];
    // Stage s frees up when the instruction ahead enters s + 1.
    let t = !prev ? 1 : prog[i - 1].kind === "branch" ? prev[X] + 1 : prev[1];
    const row = [t];
    for (let s = 1; s < depth; s++) {
      t += 1;
      if (prev) t = Math.max(t, s + 1 < depth ? prev[s + 1] : prev[s] + 1);
      if (s === X) {
        for (const r of ins.srcs) {
          for (let p = i - 1; p >= 0; p--) {
            if (prog[p].rd !== r) continue;
            t = Math.max(t, at[p][X] + (prog[p].kind === "load" ? mem : 0) + 1);
            break;
          }
        }
      }
      row.push(t);
    }
    at.push(row);
  });
  return at;
}

const LW: Instr = { kind: "load", rd: 13, srcs: [10] };
const ADDI: Instr = { kind: "alu", rd: 10, srcs: [10] };
const ADD: Instr = { kind: "alu", rd: 12, srcs: [13, 12] };
const BNE: Instr = { kind: "branch", rd: null, srcs: [10, 11] };

/** One turn of the loop, and the first instruction of the next. */
export function sumLoop(place: State["place"]): Instr[] {
  const body = [LW, ADD];
  body.splice(place, 0, ADDI);
  return [...body, BNE, body[0]];
}

/** A value on its way: from the row that makes it to the row that wants it. */
export interface Need {
  what: "a3" | "address";
  from: number;
  to: number;
  /** First cycle in which the value can be used. */
  ready: number;
  /** Cycle in which the consumer would use it if nothing held it up for this. */
  wanted: number;
  bubbles: number;
}

export interface Chart {
  rows: { text: string; at: number[] }[];
  needs: Need[];
  /** From the first fetch of one turn to the first fetch of the next. */
  cycles: number;
}

export function chart({ place, front, mem }: State): Chart {
  const prog = sumLoop(place);
  const at = run(prog, front, mem);
  const text = (i: Instr) =>
    i === LW ? `lw a3, ${place === 0 ? "-4" : "0"}(a0)` : i === ADDI ? "addi a0, a0, 4" : i === ADD ? "add a2, a3, a2" : "bne a0, a1, loop";
  const need = (what: Need["what"], from: number, to: number, ready: number, wanted: number): Need => ({ what, from, to, ready, wanted, bubbles: Math.max(0, ready - wanted) });
  const lw = prog.indexOf(LW);
  const add = prog.indexOf(ADD);
  const X = front;
  return {
    rows: prog.map((p, i) => ({ text: text(p), at: at[i] })),
    needs: [
      need("a3", lw, add, at[lw][X] + mem + 1, at[add][X - 1] + 1),
      // Fetched any earlier, the next instruction would only wait behind the branch.
      need("address", 3, 4, at[3][X] + 1, at[3][X] + 1 - front),
    ],
    cycles: at[4][0] - at[0][0],
  };
}

export const need = (c: Chart, what: Need["what"]): Need => c.needs.find((n) => n.what === what)!;

/** "between 3 1" as written in the text's Try phrases. */
export function parse(s: string): State {
  const [where, front, mem] = s.split(" ");
  return { place: ["above", "between", "below"].indexOf(where) as State["place"], front: Number(front), mem: Number(mem) };
}
