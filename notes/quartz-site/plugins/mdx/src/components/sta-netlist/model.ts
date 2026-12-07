// Block-based static timing analysis of a small register-to-register netlist.
// Arrival times propagate forward from the launch registers (latest with the
// maximum gate delays, earliest with the minimum ones), required times
// propagate backward from the capture registers, and each node's slack is
// the difference. No DOM access, so the tests and render.ts run it in Node.

export type Kind = "launch" | "gate" | "capture";

export interface Node {
  id: string;
  /** Short text drawn in the node's box: a register name or a gate type. */
  label: string;
  kind: Kind;
  /** Nodes that drive this one, in drawing order. */
  fanin: string[];
  /** Propagation delay from any input to the output, in ns (0 for registers). */
  dmax: number;
  dmin: number;
  /** Layout: column 0 to 4 and vertical position in viewBox units. */
  col: number;
  y: number;
}

export interface Params {
  /** Clock period T, ns. */
  period: number;
  /** Clock arrival at the capture registers minus arrival at the launch registers, ns. */
  skew: number;
  setup: number;
  hold: number;
  /** Clock-to-Q delay of every launch register, ns. */
  tco: number;
}

export interface Timing {
  /** Latest and earliest arrival of a transition at the node's output (or D pin). */
  atMax: number;
  atMin: number;
  /** Latest time the node may settle and still meet every setup check downstream. */
  req: number;
  /** Earliest time the node may change and still meet every hold check downstream. */
  holdReq: number;
  setupSlack: number;
  holdSlack: number;
  /** The fanin that sets atMax and the one that sets atMin (null at launch registers). */
  maxFrom: string | null;
  minFrom: string | null;
  /** The fanout that sets req and the one that sets holdReq (null at capture registers). */
  reqTo: string | null;
  holdReqTo: string | null;
}

export interface Analysis {
  timing: Record<string, Timing>;
  /** Setup-critical path from launch to capture register, and the hold-critical one. */
  setupPath: string[];
  holdPath: string[];
  worstSetup: { node: string; slack: number };
  worstHold: { node: string; slack: number };
  /** Smallest clock period with no negative setup slack, ns. */
  minPeriod: number;
}

// Rows of the drawing: R1 top, R3 bottom.
const Y = { a: 38, b: 94, c: 148, d: 192, e: 262 };

/**
 * The netlist the figure draws. With t_co = 1 ns its longest
 * register-to-register path (R2, g2, g3, g4, Q1) has 6 ns of combinational
 * delay and its shortest (R3, b1, Q3) 0.3 ns, the numbers of the note's
 * worked example.
 */
export const NETLIST: Node[] = [
  { id: "R1", label: "R1", kind: "launch", fanin: [], dmax: 0, dmin: 0, col: 0, y: Y.a },
  { id: "R2", label: "R2", kind: "launch", fanin: [], dmax: 0, dmin: 0, col: 0, y: Y.c },
  { id: "R3", label: "R3", kind: "launch", fanin: [], dmax: 0, dmin: 0, col: 0, y: Y.e },
  { id: "g1", label: "AND", kind: "gate", fanin: ["R1", "R2"], dmax: 1.5, dmin: 1.0, col: 1, y: Y.b },
  { id: "g2", label: "XOR", kind: "gate", fanin: ["R2", "R3"], dmax: 2.0, dmin: 1.4, col: 1, y: Y.d },
  { id: "g3", label: "OR", kind: "gate", fanin: ["g1", "g2"], dmax: 1.5, dmin: 1.0, col: 2, y: Y.c },
  { id: "b1", label: "BUF", kind: "gate", fanin: ["R3"], dmax: 0.4, dmin: 0.3, col: 2, y: Y.e },
  { id: "g4", label: "MUX", kind: "gate", fanin: ["g3", "R1"], dmax: 2.5, dmin: 1.8, col: 3, y: Y.a },
  { id: "Q1", label: "Q1", kind: "capture", fanin: ["g4"], dmax: 0, dmin: 0, col: 4, y: Y.a },
  { id: "Q2", label: "Q2", kind: "capture", fanin: ["g2"], dmax: 0, dmin: 0, col: 4, y: Y.d },
  { id: "Q3", label: "Q3", kind: "capture", fanin: ["b1"], dmax: 0, dmin: 0, col: 4, y: Y.e },
];

export const TCO = 1;

export interface Preset {
  params: Params;
  selected: string;
}

export const PRESETS: Record<string, Preset> = {
  example: { params: { period: 10, skew: 0, setup: 2, hold: 1.5, tco: TCO }, selected: "Q1" },
  skew: { params: { period: 8.5, skew: 0.6, setup: 2, hold: 0.5, tco: TCO }, selected: "Q1" },
};

export const presetKey = (v: unknown): string => (typeof v === "string" && v in PRESETS ? v : "example");

/** Nodes in an order where every node follows its fanin (Kahn's algorithm). */
export function topoOrder(nodes: Node[]): Node[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const indeg = new Map(nodes.map((n) => [n.id, n.fanin.length]));
  const fanout = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const n of nodes) for (const f of n.fanin) fanout.get(f)!.push(n.id);
  const ready = nodes.filter((n) => n.fanin.length === 0).map((n) => n.id);
  const out: Node[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    out.push(byId.get(id)!);
    for (const t of fanout.get(id)!) {
      indeg.set(t, indeg.get(t)! - 1);
      if (indeg.get(t) === 0) ready.push(t);
    }
  }
  if (out.length !== nodes.length) throw new Error("netlist has a combinational cycle");
  return out;
}

export function fanouts(nodes: Node[]): Map<string, string[]> {
  const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const n of nodes) for (const f of n.fanin) out.get(f)!.push(n.id);
  return out;
}

export function analyze(nodes: Node[], p: Params): Analysis {
  const order = topoOrder(nodes);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const fo = fanouts(nodes);
  const t: Record<string, Timing> = {};
  // Forward pass: arrival times. Launch registers are clocked at 0.
  for (const n of order) {
    const tm: Timing = {
      atMax: 0, atMin: 0, req: Infinity, holdReq: -Infinity, setupSlack: 0, holdSlack: 0,
      maxFrom: null, minFrom: null, reqTo: null, holdReqTo: null,
    };
    if (n.kind === "launch") {
      tm.atMax = tm.atMin = p.tco;
    } else {
      let hi = -Infinity;
      let lo = Infinity;
      for (const f of n.fanin) {
        if (t[f].atMax > hi) { hi = t[f].atMax; tm.maxFrom = f; }
        if (t[f].atMin < lo) { lo = t[f].atMin; tm.minFrom = f; }
      }
      tm.atMax = hi + n.dmax;
      tm.atMin = lo + n.dmin;
    }
    t[n.id] = tm;
  }
  // Backward pass: required times. Capture registers are clocked at the skew.
  for (const n of [...order].reverse()) {
    const tm = t[n.id];
    if (n.kind === "capture") {
      tm.req = p.period + p.skew - p.setup;
      tm.holdReq = p.skew + p.hold;
    } else {
      for (const g of fo.get(n.id)!) {
        const d = byId.get(g)!;
        const r = t[g].req - d.dmax;
        const h = t[g].holdReq - d.dmin;
        if (r < tm.req) { tm.req = r; tm.reqTo = g; }
        if (h > tm.holdReq) { tm.holdReq = h; tm.holdReqTo = g; }
      }
    }
    tm.setupSlack = tm.req - tm.atMax;
    tm.holdSlack = tm.atMin - tm.holdReq;
  }
  const ends = nodes.filter((n) => n.kind === "capture");
  const worst = (key: "setupSlack" | "holdSlack") =>
    ends.reduce((a, n) => (t[n.id][key] < t[a.id][key] ? n : a), ends[0]).id;
  const ws = worst("setupSlack");
  const wh = worst("holdSlack");
  const trace = (end: string, key: "maxFrom" | "minFrom") => {
    const path = [end];
    let cur: string | null = t[end][key];
    while (cur) { path.unshift(cur); cur = t[cur][key]; }
    return path;
  };
  return {
    timing: t,
    setupPath: trace(ws, "maxFrom"),
    holdPath: trace(wh, "minFrom"),
    worstSetup: { node: ws, slack: t[ws].setupSlack },
    worstHold: { node: wh, slack: t[wh].holdSlack },
    minPeriod: p.period - t[ws].setupSlack,
  };
}
