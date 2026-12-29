// Block-based static timing analysis of a small register-to-register netlist:
// latest and earliest arrivals forward, required times backward, slack as the
// difference. The netlist and its delays are the note's worked example.

export interface Node {
  id: string;
  label: string;
  kind: "launch" | "gate" | "capture";
  fanin: string[];
  /** Longest and shortest delay from any input to the output, ns. */
  dmax: number;
  dmin: number;
}
export interface Params {
  period: number;
  /** How much later the clock reaches the capturing registers, ns. */
  skew: number;
  setup: number;
  hold: number;
  clockToQ: number;
}
export interface Timing {
  latest: number;
  earliest: number;
  required: number;
  holdRequired: number;
  slack: number;
  holdSlack: number;
}

const launch = (id: string): Node => ({ id, label: id, kind: "launch", fanin: [], dmax: 0, dmin: 0 });
const gate = (id: string, label: string, fanin: string[], dmax: number, dmin: number): Node => ({ id, label, kind: "gate", fanin, dmax, dmin });
const capture = (id: string, from: string): Node => ({ id, label: id, kind: "capture", fanin: [from], dmax: 0, dmin: 0 });

/** Listed so that every node follows the ones that drive it. */
export const NETLIST: Node[] = [
  launch("R1"),
  launch("R2"),
  launch("R3"),
  gate("g1", "AND", ["R1", "R2"], 1.5, 1.0),
  gate("g2", "XOR", ["R2", "R3"], 2.0, 1.4),
  gate("g3", "OR", ["g1", "g2"], 1.5, 1.0),
  gate("b1", "BUF", ["R3"], 0.4, 0.3),
  gate("g4", "MUX", ["g3", "R1"], 2.5, 1.8),
  capture("Q1", "g4"),
  capture("Q2", "g2"),
  capture("Q3", "b1"),
];
export const EXAMPLE: Params = { period: 10, skew: 0, setup: 2, hold: 1.5, clockToQ: 1 };

export const CRITICAL = ["R2", "g2", "g3", "g4", "Q1"];
export const SHORTEST = ["R3", "b1", "Q3"];

export function analyze(nodes: Node[], p: Params): Record<string, Timing> {
  const t: Record<string, Timing> = {};
  for (const n of nodes) {
    const latest = n.kind === "launch" ? p.clockToQ : Math.max(...n.fanin.map((f) => t[f].latest)) + n.dmax;
    const earliest = n.kind === "launch" ? p.clockToQ : Math.min(...n.fanin.map((f) => t[f].earliest)) + n.dmin;
    t[n.id] = { latest, earliest, required: Infinity, holdRequired: -Infinity, slack: 0, holdSlack: 0 };
  }
  for (const n of [...nodes].reverse()) {
    const me = t[n.id];
    if (n.kind === "capture") {
      me.required = p.period + p.skew - p.setup;
      me.holdRequired = p.skew + p.hold;
    }
    for (const f of n.fanin) {
      t[f].required = Math.min(t[f].required, me.required - n.dmax);
      t[f].holdRequired = Math.max(t[f].holdRequired, me.holdRequired - n.dmin);
    }
    me.slack = me.required - me.latest;
    me.holdSlack = me.earliest - me.holdRequired;
  }
  return t;
}
