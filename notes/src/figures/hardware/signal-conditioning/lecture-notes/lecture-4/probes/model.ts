// The circuit under the probes: where its wires run, what a meter reads on
// them, and which readings the reader has taken. No DOM.

import { solve, type Answer, type Part, type Point } from "#lib/schematic.ts";

export type Volt = "v1" | "v2" | "vL";
export type Amp = "i1" | "i2" | "iL";
export type Reading = Volt | Amp;

export const SUPPLY = 120;
export const OHMS = { r1: 1, r2: 10, load: 10 };

export function circuit(closed: boolean): Answer<number> {
  const parts: Part[] = [
    { id: "supply", kind: "V", a: "A", b: "0", value: SUPPLY },
    { id: "r1", kind: "R", a: "A", b: "B", value: OHMS.r1 },
    { id: "r2", kind: "R", a: "B", b: "0", value: OHMS.r2 },
    { id: "load", kind: "R", a: "D", b: "0", value: OHMS.load },
  ];
  if (closed) parts.push({ id: "switch", kind: "wire", a: "B", b: "D" });
  return solve(parts);
}
const SOLVED = { open: circuit(false), closed: circuit(true) };
export const solved = (closed: boolean): Answer<number> => SOLVED[closed ? "closed" : "open"];

export function value(r: Reading, closed: boolean): number {
  const s = solved(closed);
  switch (r) {
    case "v1": return s.across("r1");
    case "v2": return s.across("r2");
    case "vL": return s.across("load");
    case "i1": return s.through("r1");
    case "i2": return s.through("r2");
    case "iL": return s.through("load");
  }
}

// ---- The drawing's points

export const X = { source: 40, r2: 196, load: 308 };
export const Y = { top: 48, bottom: 236, part: 158 };
export type Node = "A" | "B" | "D" | "0";
type Wire = [Node, Point, Point];
const half = 19;
/** Every stretch of plain wire, with the node it belongs to. */
export const WIRES: Wire[] = [
  ["A", [X.source, Y.part - 17], [X.source, Y.top]],
  ["A", [X.source, Y.top], [118 - half, Y.top]],
  ["B", [118 + half, Y.top], [236, Y.top]],
  ["B", [X.r2, Y.top], [X.r2, Y.part - half]],
  ["D", [268, Y.top], [X.load, Y.top]],
  ["D", [X.load, Y.top], [X.load, Y.part - half]],
  ["0", [X.source, Y.part + 17], [X.source, Y.bottom]],
  ["0", [X.source, Y.bottom], [X.load, Y.bottom]],
  ["0", [X.r2, Y.part + half], [X.r2, Y.bottom]],
  ["0", [X.load, Y.part + half], [X.load, Y.bottom]],
];

export interface Tip {
  node: Node;
  at: Point;
  lean: number;
  /** How far the lead runs on along the handle, and how far it comes down into the meter. */
  reach?: [number, number];
}

/** How a probe leans at a point, so that its handle stays off the labels. */
function lean([x, y]: Point): number {
  if (y === Y.bottom) return x > X.r2 ? 125 : x < 90 ? 60 : 75;
  if (x === X.source) return y > Y.part ? 25 : 35;
  if (y === Y.top && x < X.r2 - 30) return x < 118 ? 105 : 74;
  return 130;
}
export const tip = (node: Node, at: Point): Tip => ({ node, at, lean: lean(at) });

/** The nearest place on any wire. */
export function snap([x, y]: Point): Tip {
  let best: Tip = tip("A", WIRES[0][1]);
  let least = Infinity;
  for (const [node, a, b] of WIRES) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    const at: Point = [a[0] + dx * t, a[1] + dy * t];
    const d = Math.hypot(at[0] - x, at[1] - y);
    if (d < least) [least, best] = [d, tip(node, at)];
  }
  return best;
}

/** Where the probes go to read the volts across a part. */
export const ACROSS: Record<Volt | "switch", [Tip, Tip]> = {
  v1: [tip("A", [90, Y.top]), tip("B", [146, Y.top])],
  v2: [tip("B", [X.r2, Y.part - 28]), tip("0", [X.r2, Y.part + 28])],
  vL: [tip("D", [X.load, Y.part - 28]), tip("0", [X.load, Y.part + 28])],
  switch: [{ ...tip("B", [228, Y.top]), lean: 158 }, { ...tip("D", [284, Y.top]), lean: 88, reach: [188, 74] }],
};
/** One place on each node, for the arrow keys. */
export const HOMES: Tip[] = [tip("A", [X.source, Y.top]), tip("B", [X.r2, Y.top]), tip("D", [X.load, Y.top]), tip("0", [X.r2, Y.bottom])];
/** Where a wire is cut to put the meter in it: the end the current comes from first. */
export const CUTS: Record<Amp, [Point, Point]> = {
  i1: [[88, Y.bottom], [68, Y.bottom]],
  i2: [[X.r2, 68], [X.r2, 86]],
  iL: [[X.load, 198], [X.load, 216]],
};

// ---- What the reader has done

export interface State {
  closed: boolean;
  /** The switch has been closed at least once, so its rows can be filled. */
  seenClosed: boolean;
  taken: ReadonlySet<Reading>;
  /** Either two probes on wires, or the meter in a cut wire. */
  plus: Tip;
  minus: Tip;
  cut: Amp | null;
}

export const START: State = {
  closed: false,
  seenClosed: false,
  taken: new Set<Reading>(["v1", "v2", "i1", "iL"]),
  plus: ACROSS.v2[0],
  minus: ACROSS.v2[1],
  cut: null,
};
export const EVERY: Reading[] = ["v1", "v2", "vL", "i1", "i2", "iL"];
/** Everything read, and the switch not closed yet. */
export const ALL_OPEN: State = { ...START, taken: new Set(EVERY) };
/** Everything read in both positions, and the switch closed. */
export const ALL_CLOSED: State = { ...ALL_OPEN, closed: true, seenClosed: true };

const PAIR: [Volt, Node, Node][] = [["v1", "A", "B"], ["v2", "B", "0"], ["vL", "D", "0"]];
/** Notes the reading the probes stand on, whichever way round they are. */
export function note(s: State): State {
  const taken = new Set(s.taken);
  if (s.cut) taken.add(s.cut);
  else for (const [r, a, b] of PAIR) if ((s.plus.node === a && s.minus.node === b) || (s.plus.node === b && s.minus.node === a)) taken.add(r);
  return { ...s, taken };
}

export function display(s: State): { value: number; unit: "V" | "A" } {
  return s.cut ? { value: value(s.cut, s.closed), unit: "A" } : { value: solved(s.closed).between(s.plus.node, s.minus.node), unit: "V" };
}

/** A reading, if it was taken or follows from one: with the switch closed, R2 and the load sit on the same two nodes. */
export function known(s: State, r: Reading, closed = s.closed): number | null {
  if (closed && !s.seenClosed) return null;
  const has = s.taken.has(r) || (closed && ((r === "vL" && s.taken.has("v2")) || (r === "v2" && s.taken.has("vL"))));
  return has ? value(r, closed) : null;
}

export type PartName = "supply" | "r1" | "r2" | "load";
/** Watts, once both the volts and the amps are known. */
export function watts(s: State, part: PartName, closed = s.closed): number | null {
  const i = known(s, part === "r2" ? "i2" : part === "load" ? "iL" : "i1", closed);
  const v = part === "supply" ? SUPPLY : known(s, part === "r1" ? "v1" : part === "r2" ? "v2" : "vL", closed);
  if (i !== null && Math.abs(i) < 1e-12) return 0;
  return i === null || v === null ? null : i * v;
}

/** The three checks, for one position of the switch. */
export function checks(s: State, closed: boolean): Record<"volts" | "amps" | "watts", (number | null)[]> {
  const seen = !closed || s.seenClosed;
  return {
    volts: [seen ? SUPPLY : null, known(s, "v1", closed), known(s, "v2", closed)],
    amps: [known(s, "i1", closed), known(s, "i2", closed), known(s, "iL", closed)],
    watts: (["supply", "r1", "r2", "load"] as const).map((p) => (seen ? watts(s, p, closed) : null)),
  };
}
