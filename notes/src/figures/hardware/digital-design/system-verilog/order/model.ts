// Three assignments in one clocked block, in any order and with either
// operator, and the wiring they describe. Running the block on the names of
// the signals instead of their values gives, for each flip-flop, the signal
// its D input is wired to.

export type Op = "=" | "<=";
export type Reg = "q1" | "q2" | "q3";
export type Sig = "d" | Reg;

export const REGS: Reg[] = ["q1", "q2", "q3"];
/** Statement i assigns REGS[i] from FROM[i]. */
export const FROM: Sig[] = ["d", "q1", "q2"];

export interface Block {
  order: number[]; // statements, top to bottom
  ops: Op[]; // operator of statement i
}

export const START: Block = { order: [0, 1, 2], ops: ["=", "=", "="] };

/** One clock edge: = writes at once, <= after every line has been read. */
export function edge<T>(b: Block, before: Record<Sig, T>): Record<Sig, T> {
  const now = { ...before };
  const later: [Reg, T][] = [];
  for (const i of b.order) {
    const value = now[FROM[i]];
    if (b.ops[i] === "=") now[REGS[i]] = value;
    else later.push([REGS[i], value]);
  }
  for (const [reg, value] of later) now[reg] = value;
  return now;
}

export const wiring = (b: Block): Record<Reg, Sig> => edge<Sig>(b, { d: "d", q1: "q1", q2: "q2", q3: "q3" }) as Record<Reg, Sig>;

export const isChain = (w: Record<Reg, Sig>): boolean => REGS.every((r, i) => w[r] === FROM[i]);

/** In how many of the six orders these operators describe the chain. */
export const chainOrders = (b: Block): number =>
  [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].filter((order) => isChain(wiring({ ...b, order }))).length;

export function move(order: number[], id: number, to: number): number[] {
  const rest = order.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
  return rest;
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** What the drawing shows, in words. */
export function say(w: Record<Reg, Sig>): string {
  if (isChain(w)) return "A chain: d reaches q3 at the third edge.";
  const groups = (["d", "q1", "q2"] as Sig[])
    .map((s) => ({ s, regs: REGS.filter((r) => w[r] === s) }))
    .filter((g) => g.regs.length)
    .map((g) => `${list(g.regs)} ${g.regs.length > 2 ? "all load" : g.regs.length > 1 ? "both load" : "loads"} ${g.s}`);
  return `${groups.join(", ")}.`;
}
