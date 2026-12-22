// Event-driven gate-level simulation of the 2:1 multiplexer built from the
// AOI gate, with I = J = 1, SEL falling at 0 ns and rising at RISE ns. Every
// gate has an integer delay and inertial behaviour, as a Verilog continuous
// assignment with a delay has: when an input changes, any update still
// pending on the gate's output is cancelled, and the new value is scheduled
// `delay` ns later if it differs from the present output. A pulse shorter
// than a gate's delay therefore does not pass that gate. At each time step
// all updates due are applied before any gate is re-evaluated.

export type Sig = "SEL" | "I" | "J" | "SELN" | "w0" | "w1" | "w3" | "w2" | "VN" | "V";
export type GateId = "g1" | "a1" | "a2" | "a3" | "o1" | "n1" | "g3";

export interface Gate {
  id: GateId;
  kind: "not" | "and" | "or";
  ins: Sig[];
  out: Sig;
}

export const GATES: Gate[] = [
  { id: "g1", kind: "not", ins: ["SEL"], out: "SELN" },
  { id: "a1", kind: "and", ins: ["I", "SEL"], out: "w0" },
  { id: "a2", kind: "and", ins: ["SELN", "J"], out: "w1" },
  { id: "a3", kind: "and", ins: ["I", "J"], out: "w3" },
  { id: "o1", kind: "or", ins: ["w0", "w1", "w3"], out: "w2" },
  { id: "n1", kind: "not", ins: ["w2"], out: "VN" },
  { id: "g3", kind: "not", ins: ["VN"], out: "V" },
];
export const GATE_IDS: GateId[] = GATES.map((g) => g.id);

export const RISE = 16; // SEL rises again here, after every path has settled
export const END = 34;
export const MAX_DELAY = 3;

export type Delays = Record<GateId, number>;
export const UNIT: Delays = { g1: 1, a1: 1, a2: 1, a3: 1, o1: 1, n1: 1, g3: 1 };

export interface Run {
  /** For each signal, its initial value and every change as [time, value]. */
  waves: Record<Sig, { init: number; changes: [number, number][] }>;
}

function evalGate(g: Gate, v: Record<Sig, number>, consensus: boolean): number {
  const ins = g.ins.filter((s) => consensus || s !== "w3").map((s) => v[s]);
  if (g.kind === "not") return 1 - ins[0];
  if (g.kind === "and") return ins.every((x) => x === 1) ? 1 : 0;
  return ins.some((x) => x === 1) ? 1 : 0;
}

export function simulate(delays: Delays, consensus: boolean): Run {
  const gates = GATES.filter((g) => consensus || g.id !== "a3");
  const v = { SEL: 1, I: 1, J: 1, SELN: 0, w0: 0, w1: 0, w3: 0, w2: 0, VN: 0, V: 0 } as Record<Sig, number>;
  // settle the circuit with SEL = 1 before time 0 (it has no feedback)
  for (let pass = 0; pass < gates.length; pass++) for (const g of gates) v[g.out] = evalGate(g, v, consensus);
  const waves = {} as Run["waves"];
  for (const s of Object.keys(v) as Sig[]) waves[s] = { init: v[s], changes: [] };
  const pending = new Map<GateId, { t: number; v: number }>();
  const stimulus = new Map<number, number>([[0, 0], [RISE, 1]]);
  for (let t = 0; t <= END; t++) {
    const changed = new Set<Sig>();
    const set = (s: Sig, x: number) => {
      if (v[s] !== x) {
        v[s] = x;
        waves[s].changes.push([t, x]);
        changed.add(s);
      }
    };
    if (stimulus.has(t)) set("SEL", stimulus.get(t)!);
    for (const g of gates) {
      const p = pending.get(g.id);
      if (p && p.t === t) {
        pending.delete(g.id);
        set(g.out, p.v);
      }
    }
    for (const g of gates) {
      if (!g.ins.some((s) => changed.has(s))) continue;
      const nv = evalGate(g, v, consensus);
      pending.delete(g.id);
      if (nv !== v[g.out]) pending.set(g.id, { t: t + delays[g.id], v: nv });
    }
  }
  return { waves };
}

/** Intervals where V is 0, which with I = J = 1 are all glitches. */
export function glitches(run: Run): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = run.waves.V.init === 0 ? 0 : null;
  for (const [t, x] of run.waves.V.changes) {
    if (x === 0) start = t;
    else if (start !== null) {
      out.push([start, t]);
      start = null;
    }
  }
  if (start !== null) out.push([start, END]);
  return out;
}

/** When V last changes after an edge of SEL at `from`, or null if it never moves. */
export function settle(run: Run, from: number, to: number): number | null {
  let last: number | null = null;
  for (const s of Object.keys(run.waves) as Sig[]) {
    for (const [t] of run.waves[s].changes) if (t >= from && t < to && s !== "SEL") last = Math.max(last ?? t, t);
  }
  return last;
}
