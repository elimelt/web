// A settled circuit of two multiplexers with one select, and what every wire
// does after its inputs change. Transport delays: each block shows its output
// a fixed time after its inputs, whatever happens in between.
//   slow1 = a, 3 ns later      m1 = s ? slow1 : b, 1 ns
//   slow2 = m1, 3 ns later     y  = s ? m1 : slow2, 1 ns

export type Bit = 0 | 1;
export interface Inputs {
  a: Bit;
  b: Bit;
  s: Bit;
}
export interface Edge {
  /** ns after a and b change. */
  t: number;
  v: Bit;
}
export const INPUTS = ["a", "b", "s"] as const;
export type Input = (typeof INPUTS)[number];
export const WIRES = ["a", "b", "s", "slow1", "m1", "slow2", "y"] as const;
export type Wire = (typeof WIRES)[number];
type Values = Record<Wire, Bit>;

interface Block {
  out: Wire;
  ins: Wire[];
  delay: number;
  f: (v: Values) => Bit;
}
export const BLOCKS: Block[] = [
  { out: "slow1", ins: ["a"], delay: 3, f: (v) => v.a },
  { out: "m1", ins: ["s", "slow1", "b"], delay: 1, f: (v) => (v.s ? v.slow1 : v.b) },
  { out: "slow2", ins: ["m1"], delay: 3, f: (v) => v.m1 },
  { out: "y", ins: ["s", "m1", "slow2"], delay: 1, f: (v) => (v.s ? v.m1 : v.slow2) },
];

/** What an analyzer computes: the sums, with no look at the functions. */
export function bounds(sLate = 0): { latest: number; earliest: number } {
  const hi: Partial<Record<Wire, number>> = { a: 0, b: 0, s: sLate };
  const lo = { ...hi };
  for (const { out, ins, delay } of BLOCKS) {
    hi[out] = Math.max(...ins.map((i) => hi[i]!)) + delay;
    lo[out] = Math.min(...ins.map((i) => lo[i]!)) + delay;
  }
  return { latest: hi.y!, earliest: lo.y! };
}

/** Every route from an input to y, as the wires on it, with its sum. */
export function routes(sLate = 0): { via: Wire[]; sum: number }[] {
  const to = (w: Wire): { via: Wire[]; sum: number }[] => {
    const b = BLOCKS.find((x) => x.out === w);
    if (!b) return [{ via: [w], sum: w === "s" ? sLate : 0 }];
    return b.ins.flatMap((i) => to(i).map((r) => ({ via: [...r.via, w], sum: r.sum + b.delay })));
  };
  return to("y");
}

export function settled(x: Inputs): Values {
  const v = { ...x } as Values;
  for (const b of BLOCKS) v[b.out] = b.f(v);
  return v;
}

/** Every edge on every wire after the inputs go from one state to another. */
export function change(from: Inputs, to: Inputs, sLate = 0): Record<Wire, Edge[]> {
  const start = settled(from);
  const edges = Object.fromEntries(WIRES.map((w) => [w, [] as Edge[]])) as Record<Wire, Edge[]>;
  for (const i of INPUTS) if (from[i] !== to[i]) edges[i].push({ t: i === "s" ? sLate : 0, v: to[i] });
  const at = (w: Wire, t: number): Bit => edges[w].findLast((e) => e.t <= t)?.v ?? start[w];
  for (const { out, ins, delay, f } of BLOCKS) {
    const times = [...new Set(ins.flatMap((i) => edges[i].map((e) => e.t)))].sort((x, y) => x - y);
    let last = start[out];
    for (const t of times) {
      const v = f(Object.fromEntries(ins.map((i) => [i, at(i, t)])) as Values);
      if (v !== last) edges[out].push({ t: t + delay, v });
      last = v;
    }
  }
  return edges;
}

/** The wires that carried the last edge of y, from the input that set it off. */
export function carriedBy(edges: Record<Wire, Edge[]>): Wire[] {
  const via: Wire[] = ["y"];
  let t = edges.y.at(-1)?.t;
  if (t === undefined) return [];
  for (let b = BLOCKS.find((x) => x.out === "y"); b; b = BLOCKS.find((x) => x.out === via[0])) {
    t -= b.delay;
    // At a tie the select comes first in ins: it decides what is passed.
    via.unshift(b.ins.find((i) => edges[i].some((e) => e.t === t))!);
  }
  return via;
}

export const STATES: Inputs[] = Array.from({ length: 8 }, (_, n) => ({
  a: ((n >> 2) & 1) as Bit,
  b: ((n >> 1) & 1) as Bit,
  s: (n & 1) as Bit,
}));
export const key = (x: Inputs): string => `${x.a}${x.b}${x.s}`;
/** Every change from one input state to another: 56 of them. */
export const CHANGES = STATES.flatMap((from) => STATES.filter((to) => key(to) !== key(from)).map((to) => ({ from, to })));

export interface Tried {
  from: Inputs;
  to: Inputs;
}
export const OPENING: Tried = { from: { a: 0, b: 0, s: 0 }, to: { a: 0, b: 1, s: 0 } };
