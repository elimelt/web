// One always_ff block with three statements, q1 from d, q2 from q1 and q3
// from q2, each written with = or <=, in any order. At every rising clock
// edge the block runs its statements in order (IEEE 1800, 4.9.3 and 4.9.4):
// a blocking assignment evaluates its right-hand side and updates the
// variable at once, so later statements read the new value; a nonblocking
// assignment evaluates its right-hand side at once but schedules the update
// for the NBA region, after the block has finished.

export type Op = "=" | "<=";
export type Reg = "q1" | "q2" | "q3";
export type Bit = "0" | "1" | "x";

export interface Stmt {
  lhs: Reg;
  rhs: "d" | Reg;
}

/** The three statements, by id 0, 1, 2. */
export const STMTS: Stmt[] = [
  { lhs: "q1", rhs: "d" },
  { lhs: "q2", rhs: "q1" },
  { lhs: "q3", rhs: "q2" },
];
export const REGS: Reg[] = ["q1", "q2", "q3"];

export interface Config {
  order: number[]; // statement ids, top to bottom
  ops: Op[]; // operator of statement id i
}

/** The value d holds at each rising edge; it changes at the falling edges. */
export const D_SEQ: Bit[] = ["1", "0", "1", "1"];

/** Runs the block once over an environment and returns the values after the NBA region. */
export function runBlock<T>(cfg: Config, env: Record<"d" | Reg, T>): Record<"d" | Reg, T> {
  const now = { ...env };
  const nba: [Reg, T][] = [];
  for (const id of cfg.order) {
    const s = STMTS[id];
    const v = now[s.rhs];
    if (cfg.ops[id] === "=") now[s.lhs] = v;
    else nba.push([s.lhs, v]);
  }
  for (const [lhs, v] of nba) now[lhs] = v;
  return now;
}

/** Register values after each rising edge, starting from x (never assigned). */
export function trace(cfg: Config, d: Bit[] = D_SEQ): Record<Reg, Bit>[] {
  let state: Record<"d" | Reg, Bit> = { d: "x", q1: "x", q2: "x", q3: "x" };
  const out: Record<Reg, Bit>[] = [];
  for (const v of d) {
    state = runBlock(cfg, { ...state, d: v });
    out.push({ q1: state.q1, q2: state.q2, q3: state.q3 });
  }
  return out;
}

/**
 * What synthesis builds: each register is a flip-flop, and its D input is the
 * signal whose value at the edge ends up in it, found by running the block on
 * the signal names instead of values.
 */
export function sources(cfg: Config): Record<Reg, "d" | Reg> {
  const r = runBlock<"d" | Reg>(cfg, { d: "d", q1: "q1", q2: "q2", q3: "q3" });
  return { q1: r.q1, q2: r.q2, q3: r.q3 };
}

export const isShiftRegister = (src: Record<Reg, string>) => src.q1 === "d" && src.q2 === "q1" && src.q3 === "q2";

export function permutations(): number[][] {
  const out: number[][] = [];
  for (const a of [0, 1, 2]) for (const b of [0, 1, 2]) for (const c of [0, 1, 2]) if (a !== b && b !== c && a !== c) out.push([a, b, c]);
  return out;
}

/** How many of the six orders build the shift register with these operators. */
export function goodOrders(ops: Op[]): number {
  return permutations().filter((order) => isShiftRegister(sources({ order, ops }))).length;
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Flip-flops on the longest path from d. */
export function depth(src: Record<Reg, "d" | Reg>): number {
  const of = (s: "d" | Reg): number => (s === "d" ? 0 : 1 + of(src[s]));
  return Math.max(...REGS.map((r) => 1 + of(src[r])));
}

/** A sentence on the circuit the block describes. */
export function describe(src: Record<Reg, "d" | Reg>): string {
  if (isShiftRegister(src)) return "Three flip-flops in a chain: a 3-stage shift register, so a value of d reaches q3 three edges later.";
  const fromD = REGS.filter((r) => src[r] === "d");
  const parts: string[] = [];
  if (fromD.length > 1) parts.push(`${list(fromD)} ${fromD.length === 2 ? "both" : "all"} load d at the same edge`);
  for (const r of REGS) {
    if (src[r] !== "d" && src[r] !== STMTS[REGS.indexOf(r)].rhs) parts.push(`${r} loads ${src[r]}`);
  }
  const n = depth(src);
  return `Not a shift register: ${parts.join("; ")}. The longest chain from d has ${n} flip-flop${n > 1 ? "s" : ""}, so q3 follows d after ${n} edge${n > 1 ? "s" : ""}.`;
}
