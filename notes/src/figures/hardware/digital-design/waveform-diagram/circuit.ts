// Event-driven simulation of the page's multiplexer, V = I·SEL + J·SELN, as a
// Verilog simulator runs `assign #d`: values 0, 1 and x, and a delay that
// swallows any pulse shorter than itself. Every edge remembers the input edge
// that caused it. Checked against Icarus Verilog in circuit.test.ts.

export type Bit = 0 | 1 | "x";
export type Sig = "SEL" | "I" | "J" | "SELN" | "w0" | "w1" | "x" | "w2" | "VN" | "V";

export interface Gate {
  out: Sig;
  ins: Sig[];
  kind: "not" | "and" | "or";
}

/** `x` is the extra AND of I and J. It is there only when asked for. */
const GATES: Gate[] = [
  { out: "SELN", ins: ["SEL"], kind: "not" },
  { out: "w0", ins: ["I", "SEL"], kind: "and" },
  { out: "w1", ins: ["SELN", "J"], kind: "and" },
  { out: "x", ins: ["I", "J"], kind: "and" },
  { out: "w2", ins: ["w0", "w1", "x"], kind: "or" },
  { out: "VN", ins: ["w2"], kind: "not" },
  { out: "V", ins: ["VN"], kind: "not" },
];

export interface Edge {
  sig: Sig;
  t: number;
  to: Bit;
  /** The edge on one of the gate's inputs that started this one. None for the test bench's own. */
  cause: Edge | null;
}

export type Inputs = Partial<Record<"SEL" | "I" | "J", 0 | 1>>;

export interface Run {
  edges: Edge[];
  /** The value just after time t, or between edges the value there. */
  at: (sig: Sig, t: number) => Bit;
  of: (sig: Sig) => Edge[];
}

const evaluate = (kind: Gate["kind"], v: Bit[]): Bit => {
  if (kind === "not") return v[0] === "x" ? "x" : v[0] ? 0 : 1;
  const wins = kind === "and" ? 0 : 1;
  if (v.includes(wins)) return wins;
  return v.includes("x") ? "x" : wins ? 0 : 1;
};

export interface Options {
  /** Delay of a gate in ns, by the name of its output. 1 where left out. */
  delays?: Partial<Record<Sig, number>>;
  extra?: boolean;
  until?: number;
}

/** Runs from power-up, everything x, through the inputs set at the given times. */
export function simulate(stimulus: [number, Inputs][], { delays = {}, extra = false, until = 60 }: Options = {}): Run {
  const gates = GATES.filter((g) => extra || g.out !== "x").map((g) => ({ ...g, ins: g.ins.filter((s) => extra || s !== "x") }));
  const now = new Map<Sig, Bit>();
  const val = (s: Sig): Bit => now.get(s) ?? "x";
  const edges: Edge[] = [];
  const pending = new Map<Sig, Edge>();
  for (let t = 0; t <= until; t++) {
    const changed = new Map<Sig, Edge>();
    const put = (e: Edge) => {
      if (val(e.sig) === e.to) return;
      now.set(e.sig, e.to);
      edges.push(e);
      changed.set(e.sig, e);
    };
    for (const [when, set] of stimulus) if (when === t) for (const [s, to] of Object.entries(set)) put({ sig: s as Sig, t, to: to as Bit, cause: null });
    for (const [s, e] of [...pending]) {
      if (e.t !== t) continue;
      pending.delete(s);
      put(e);
    }
    for (const g of gates) {
      const moved = g.ins.filter((s) => changed.has(s));
      if (!moved.length) continue;
      const to = evaluate(g.kind, g.ins.map(val));
      if (pending.get(g.out)?.to === to) continue;
      pending.delete(g.out);
      if (to === val(g.out)) continue;
      // Of several inputs that moved together, the one that moved the output's way.
      const want = g.kind === "not" ? moved[0] : (moved.find((s) => val(s) === to) ?? moved[0]);
      pending.set(g.out, { sig: g.out, t: t + (delays[g.out] ?? 1), to, cause: changed.get(want)! });
    }
  }
  const of = (sig: Sig) => edges.filter((e) => e.sig === sig);
  const at = (sig: Sig, t: number): Bit => of(sig).filter((e) => e.t <= t).at(-1)?.to ?? "x";
  return { edges, at, of };
}

/** An edge and what caused it, back to the test bench. */
export function trace(e: Edge): Edge[] {
  return e.cause ? [e, ...trace(e.cause)] : [e];
}

/** The run drawn on the page: SEL falls at 10 ns and rises at 20. */
export const PAGE: [number, Inputs][] = [
  [0, { SEL: 1, I: 1, J: 1 }],
  [10, { SEL: 0 }],
  [20, { SEL: 1 }],
];

export const NAMES: Record<Sig, string> = { SEL: "SEL", I: "I", J: "J", SELN: "SELN", w0: "w[0]", w1: "w[1]", x: "I & J", w2: "w[2]", VN: "VN", V: "V" };

/** Stretches of [a, b) in which test holds, looked at in the middle of each ns. */
export function stretches(a: number, b: number, test: (t: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let t = a; t < b; t++) {
    if (!test(t + 0.5)) continue;
    const last = out.at(-1);
    if (last && last[1] === t) last[1] = t + 1;
    else out.push([t, t + 1]);
  }
  return out;
}
