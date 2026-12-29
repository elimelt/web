// A flip-flop of two rings and two doors in which every gate takes one unit
// of time and swallows a pulse shorter than that. Time is in ticks, 20 to a
// unit, from the clock edge. D changes from old (0) to new (1) at `x`.
// Checked against iverilog's run of the experiments folder's closing-ring.v.

export const UNIT = 20;
export const FROM = -4 * UNIT;
export const TO = 13 * UNIT;
export const LATEST = 1.5 * UNIT;

export type Net = "clk" | "shut" | "d" | "in1" | "m" | "mi" | "mf" | "in2" | "s" | "si" | "sf";
/** Ticks at which a net flips; `first` is its value before any of them. */
export interface Wave { first: 0 | 1; at: number[] }
export type Run = Record<Net, Wave>;
/** What a gate holds: from the front end (0) to the back (1), new or old. */
export interface Piece { a: number; b: number; fresh: boolean }

type Values = Record<Net, 0 | 1>;
const not = (v: 0 | 1): 0 | 1 => (v ? 0 : 1);

/** Doors have no delay of their own (in1, in2); the gate after them has it. */
const GATES: [Net, Net][] = [["clk", "shut"], ["in1", "m"], ["m", "mi"], ["mi", "mf"], ["in2", "s"], ["s", "si"], ["si", "sf"]];
const INVERTS = new Set<Net>(["mi", "mf", "si", "sf"]);

export function run(x: number): Run {
  const v: Values = { clk: 0, shut: 0, d: 0, in1: 0, m: 0, mi: 1, mf: 0, in2: 0, s: 0, si: 1, sf: 0 };
  const waves = Object.fromEntries(Object.entries(v).map(([k, first]) => [k, { first, at: [] }])) as unknown as Run;
  const pending = new Map<Net, { at: number; value: 0 | 1 }>();
  const set = (net: Net, value: 0 | 1, t: number) => {
    if (v[net] === value) return;
    v[net] = value;
    waves[net].at.push(t);
  };
  for (let t = FROM - 6 * UNIT; t <= TO; t++) {
    for (const [net, p] of [...pending]) {
      if (p.at !== t) continue;
      pending.delete(net);
      set(net, p.value, t);
    }
    if (t === 0) set("clk", 1, t);
    if (t === x) set("d", 1, t);
    set("in1", v.shut ? v.mf : v.d, t);
    set("in2", v.clk ? v.mf : v.sf, t);
    for (const [from, to] of GATES) {
      const value = INVERTS.has(to) ? not(v[from]) : v[from];
      const p = pending.get(to);
      if (value === v[to]) pending.delete(to);
      else if (!p) pending.set(to, { at: t + UNIT, value });
    }
  }
  return waves;
}

export const valueAt = (w: Wave, t: number): 0 | 1 => (w.at.filter((c) => c <= t).length % 2 ? not(w.first) : w.first);

/** Whether a net carries D's new value; half the nets of a ring are inverted. */
export const freshAt = (r: Run, net: Net, t: number): boolean => (valueAt(r[net], t) === 1) !== (net === "mi" || net === "si");

/** What is on its way through the gate fed by `net` at time t. */
export function inside(r: Run, net: Net, t: number): Piece[] {
  const cuts = r[net].at.filter((c) => c > t - UNIT && c < t).map((c) => (t - c) / UNIT).reverse();
  const ends = [0, ...cuts, 1];
  return ends.slice(1).map((b, i) => ({ a: ends[i], b, fresh: freshAt(r, net, t - ((ends[i] + b) / 2) * UNIT) }));
}

export type Outcome = { kind: "on time" | "late"; at: number } | { kind: "never" } | { kind: "old" };

/** What Q did by the end of the run. */
export function outcome(r: Run): Outcome {
  const { at } = r.sf;
  if (!at.length) return { kind: "old" };
  if (at.length > 1) return { kind: "never" };
  return { kind: at[0] > 3 * UNIT ? "late" : "on time", at: at[0] / UNIT };
}
