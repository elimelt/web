// ASMD charts for two GCD circuits, and a cycle-by-cycle simulator that runs
// the chart itself as the controller. Each cycle starts in a state box and
// follows the chart: a decision box reads a status signal (or the input
// start) computed from the register values held during the cycle, and a
// conditional output box asserts its control signal. The walk ends at the
// next state. The datapath then applies the RTL operation of every asserted
// control signal at the clock edge. No DOM access, so the tests and render.ts
// run it in Node.

export const W = 8;
const MASK = (1 << W) - 1;

export type Design = "subtractive" | "binary";
export const DESIGNS: Design[] = ["subtractive", "binary"];

export type Regs = Record<string, number>;
export type Status = Record<string, number>;

export interface Node {
  id: string;
  kind: "state" | "dec" | "out" | "conn";
  x: number;
  y: number;
  /** State name, status signal tested, control signal asserted, or target state of a connector. */
  label: string;
  /** Moore output written in a state box. */
  moore?: string;
}

export interface Edge {
  from: string;
  to: string;
  exit?: 0 | 1;
  pts: [number, number][];
}

export interface Control {
  name: string;
  rtl: string;
  apply: (r: Regs, x: number, y: number) => Regs;
}

export interface Spec {
  design: Design;
  title: string;
  regs: string[];
  status: string[];
  controls: Control[];
  statusOf: (r: Regs) => Status;
  nodes: Node[];
  edges: Edge[];
  width: number;
  height: number;
}

// Box sizes in viewBox units, shared by render.ts.
export const SIZE = {
  state: [88, 30],
  dec: [70, 32],
  out: [58, 24],
  conn: [56, 20],
} as const;

const half = (v: number) => v >> 1;
const sub = (u: number, v: number) => (u - v) & MASK;

// Geometry helpers: the four vertices of a diamond and the edges of a box.
const L = (n: Node): [number, number] => [n.x - SIZE[n.kind][0] / 2, n.y];
const R = (n: Node): [number, number] => [n.x + SIZE[n.kind][0] / 2, n.y];
const T = (n: Node): [number, number] => [n.x, n.y - SIZE[n.kind][1] / 2];
const B = (n: Node): [number, number] => [n.x, n.y + SIZE[n.kind][1] / 2];

function chart(nodes: Node[], route: (n: Record<string, Node>) => Edge[]) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  return { nodes, edges: route(byId) };
}

// Spine of both charts: S_idle, the start decision, load and S_calc.
const X = 170;
const top = (load: string): Node[] => [
  { id: "idle", kind: "state", x: X, y: 22, label: "S_idle", moore: "ready" },
  { id: "start", kind: "dec", x: X, y: 70, label: "start" },
  { id: "load", kind: "out", x: X, y: 114, label: load },
  { id: "calc", kind: "state", x: X, y: 158, label: "S_calc" },
  { id: "eq", kind: "dec", x: X, y: 206, label: "a_eq_b" },
];
const topEdges = (n: Record<string, Node>): Edge[] => [
  { from: "idle", to: "start", pts: [B(n.idle), T(n.start)] },
  { from: "start", to: "idle", exit: 0, pts: [L(n.start), [40, n.start.y], [40, n.idle.y], L(n.idle)] },
  { from: "start", to: "load", exit: 1, pts: [B(n.start), T(n.load)] },
  { from: "load", to: "calc", pts: [B(n.load), T(n.calc)] },
  { from: "calc", to: "eq", pts: [B(n.calc), T(n.eq)] },
];
// A leaf's return to S_calc along the bus under the tree and up the left side.
const bus = (n: Record<string, Node>, id: string, y: number): Edge => ({
  from: id,
  to: "calc",
  pts: [B(n[id]), [n[id].x, y], [10, y], [10, n.calc.y], L(n.calc)],
});

const SUBTRACTIVE: Spec = (() => {
  const nodes: Node[] = [
    ...top("load"),
    { id: "toIdle", kind: "conn", x: 290, y: 206, label: "S_idle" },
    { id: "gt", kind: "dec", x: X, y: 256, label: "a_gt_b" },
    { id: "sub_a", kind: "out", x: 110, y: 306, label: "sub_a" },
    { id: "sub_b", kind: "out", x: 230, y: 306, label: "sub_b" },
  ];
  const c = chart(nodes, (n) => [
    ...topEdges(n),
    { from: "eq", to: "toIdle", exit: 1, pts: [R(n.eq), L(n.toIdle)] },
    { from: "eq", to: "gt", exit: 0, pts: [B(n.eq), T(n.gt)] },
    { from: "gt", to: "sub_a", exit: 1, pts: [L(n.gt), [n.sub_a.x, n.gt.y], T(n.sub_a)] },
    { from: "gt", to: "sub_b", exit: 0, pts: [R(n.gt), [n.sub_b.x, n.gt.y], T(n.sub_b)] },
    bus(n, "sub_a", 336),
    bus(n, "sub_b", 336),
  ]);
  return {
    design: "subtractive",
    title: "Subtractive GCD",
    regs: ["a", "b"],
    status: ["a_eq_b", "a_gt_b"],
    controls: [
      { name: "load", rtl: "a ← x, b ← y", apply: (_r, x, y) => ({ a: x & MASK, b: y & MASK }) },
      { name: "sub_a", rtl: "a ← a − b", apply: (r) => ({ a: sub(r.a, r.b) }) },
      { name: "sub_b", rtl: "b ← b − a", apply: (r) => ({ b: sub(r.b, r.a) }) },
    ],
    statusOf: (r) => ({ a_eq_b: +(r.a === r.b), a_gt_b: +(r.a > r.b) }),
    ...c,
    width: 346,
    height: 346,
  };
})();

const BINARY: Spec = (() => {
  const nodes: Node[] = [
    ...top("load"),
    { id: "aodd", kind: "dec", x: X, y: 256, label: "a_odd" },
    { id: "boddL", kind: "dec", x: 86, y: 304, label: "b_odd" },
    { id: "boddR", kind: "dec", x: 246, y: 304, label: "b_odd" },
    { id: "half_ab", kind: "out", x: 46, y: 354, label: "half_ab" },
    { id: "half_a", kind: "out", x: 124, y: 354, label: "half_a" },
    { id: "half_b", kind: "out", x: 202, y: 354, label: "half_b" },
    // a_gt_b sits well clear of half_b so that its exit labels read as its own,
    // and its children lie outside its corners.
    { id: "gt", kind: "dec", x: 292, y: 354, label: "a_gt_b" },
    { id: "sub_a", kind: "out", x: 244, y: 402, label: "sub_a" },
    { id: "sub_b", kind: "out", x: 340, y: 402, label: "sub_b" },
    { id: "shift", kind: "state", x: X, y: 470, label: "S_shift" },
    { id: "kz", kind: "dec", x: X, y: 518, label: "k_zero" },
    { id: "dbl", kind: "out", x: 262, y: 518, label: "dbl" },
    { id: "toIdle", kind: "conn", x: X, y: 566, label: "S_idle" },
  ];
  const c = chart(nodes, (n) => [
    ...topEdges(n),
    { from: "eq", to: "shift", exit: 1, pts: [R(n.eq), [378, n.eq.y], [378, n.shift.y], R(n.shift)] },
    { from: "eq", to: "aodd", exit: 0, pts: [B(n.eq), T(n.aodd)] },
    { from: "aodd", to: "boddL", exit: 0, pts: [L(n.aodd), [n.boddL.x, n.aodd.y], T(n.boddL)] },
    { from: "aodd", to: "boddR", exit: 1, pts: [R(n.aodd), [n.boddR.x, n.aodd.y], T(n.boddR)] },
    { from: "boddL", to: "half_ab", exit: 0, pts: [L(n.boddL), [n.half_ab.x, n.boddL.y], T(n.half_ab)] },
    { from: "boddL", to: "half_a", exit: 1, pts: [R(n.boddL), [n.half_a.x, n.boddL.y], T(n.half_a)] },
    { from: "boddR", to: "half_b", exit: 0, pts: [L(n.boddR), [n.half_b.x, n.boddR.y], T(n.half_b)] },
    { from: "boddR", to: "gt", exit: 1, pts: [R(n.boddR), [n.gt.x, n.boddR.y], T(n.gt)] },
    { from: "gt", to: "sub_a", exit: 1, pts: [L(n.gt), [n.sub_a.x, n.gt.y], T(n.sub_a)] },
    { from: "gt", to: "sub_b", exit: 0, pts: [R(n.gt), [n.sub_b.x, n.gt.y], T(n.sub_b)] },
    ...["half_ab", "half_a", "half_b", "sub_a", "sub_b"].map((id) => bus(n, id, 432)),
    { from: "shift", to: "kz", pts: [B(n.shift), T(n.kz)] },
    { from: "kz", to: "dbl", exit: 0, pts: [R(n.kz), L(n.dbl)] },
    { from: "dbl", to: "shift", pts: [T(n.dbl), [n.dbl.x, n.shift.y], R(n.shift)] },
    { from: "kz", to: "toIdle", exit: 1, pts: [B(n.kz), T(n.toIdle)] },
  ]);
  return {
    design: "binary",
    title: "Binary GCD",
    regs: ["a", "b", "k"],
    status: ["a_eq_b", "a_odd", "b_odd", "a_gt_b", "k_zero"],
    controls: [
      { name: "load", rtl: "a ← x, b ← y, k ← 0", apply: (_r, x, y) => ({ a: x & MASK, b: y & MASK, k: 0 }) },
      { name: "half_ab", rtl: "a ← a ≫ 1, b ← b ≫ 1, k ← k + 1", apply: (r) => ({ a: half(r.a), b: half(r.b), k: (r.k + 1) & 15 }) },
      { name: "half_a", rtl: "a ← a ≫ 1", apply: (r) => ({ a: half(r.a) }) },
      { name: "half_b", rtl: "b ← b ≫ 1", apply: (r) => ({ b: half(r.b) }) },
      { name: "sub_a", rtl: "a ← (a − b) ≫ 1", apply: (r) => ({ a: half(sub(r.a, r.b)) }) },
      { name: "sub_b", rtl: "b ← (b − a) ≫ 1", apply: (r) => ({ b: half(sub(r.b, r.a)) }) },
      { name: "dbl", rtl: "a ← a ≪ 1, k ← k − 1", apply: (r) => ({ a: (r.a << 1) & MASK, k: (r.k - 1) & 15 }) },
    ],
    statusOf: (r) => ({
      a_eq_b: +(r.a === r.b),
      a_odd: r.a & 1,
      b_odd: r.b & 1,
      a_gt_b: +(r.a > r.b),
      k_zero: +(r.k === 0),
    }),
    ...c,
    width: 384,
    height: 580,
  };
})();

export const SPECS: Record<Design, Spec> = { subtractive: SUBTRACTIVE, binary: BINARY };

export const designOf = (v: unknown): Design => (v === "binary" ? "binary" : "subtractive");

export const clampInput = (v: unknown, fallback: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= MASK ? n : fallback;
};

export interface Step {
  node: string;
  /** For a decision box: the value read and the exit taken. */
  value?: number;
}

export interface Cycle {
  index: number;
  state: string;
  start: number;
  /** Register values held during the cycle; null before the first load. */
  regs: Regs | null;
  /** Register values after the clock edge that ends the cycle. */
  next: Regs;
  status: Status | null;
  asserted: string[];
  path: Step[];
  edges: number[];
  nextState: string;
}

const STATE_OF: Record<string, string> = { S_idle: "idle", S_calc: "calc", S_shift: "shift" };

/** Follows the chart from a state box to the next state box (or connector). */
function walk(spec: Spec, stateNode: string, inputs: Record<string, number>) {
  const path: Step[] = [{ node: stateNode }];
  const edges: number[] = [];
  const asserted: string[] = [];
  let id = stateNode;
  for (let guard = 0; guard < 32; guard++) {
    const node = spec.nodes.find((n) => n.id === id)!;
    let k: number;
    if (node.kind === "dec") {
      const v = inputs[node.label];
      path[path.length - 1].value = v;
      k = spec.edges.findIndex((e) => e.from === id && e.exit === v);
    } else {
      k = spec.edges.findIndex((e) => e.from === id);
    }
    edges.push(k);
    const to = spec.nodes.find((n) => n.id === spec.edges[k].to)!;
    if (to.kind === "state") return { path, edges, asserted, next: to.label };
    if (to.kind === "conn") {
      path.push({ node: to.id });
      return { path, edges, asserted, next: to.label };
    }
    if (to.kind === "out") asserted.push(to.label);
    path.push({ node: to.id });
    id = to.id;
  }
  throw new Error("chart has a loop without a state box");
}

/**
 * Every cycle from the one in which start = 1 to the first cycle back in
 * S_idle, inclusive. Register contents before the first load are unknown
 * (shown as a dash); the simulator holds them at 0, as the netlist check does
 * after reset.
 */
export function trace(design: Design, x: number, y: number, limit = 4096): Cycle[] {
  const spec = SPECS[design];
  let regs: Regs = Object.fromEntries(spec.regs.map((r) => [r, 0]));
  let state = "S_idle";
  let loaded = false;
  const out: Cycle[] = [];
  for (let i = 0; i < limit; i++) {
    const start = i === 0 ? 1 : 0;
    const status = spec.statusOf(regs);
    const w = walk(spec, STATE_OF[state], { ...status, start });
    let next = { ...regs };
    for (const name of w.asserted) next = { ...next, ...spec.controls.find((c) => c.name === name)!.apply(regs, x, y) };
    out.push({
      index: i,
      state,
      start,
      regs: loaded ? { ...regs } : null,
      next: { ...next },
      status: loaded ? status : null,
      asserted: state === "S_idle" ? ["ready", ...w.asserted] : w.asserted,
      path: w.path,
      edges: w.edges,
      nextState: w.next,
    });
    if (i > 0 && state === "S_idle") return out;
    if (w.asserted.includes("load")) loaded = true;
    regs = next;
    state = w.next;
  }
  throw new Error("no termination within the cycle limit");
}

/** Cycles from the start cycle to the first cycle with ready = 1. */
export const latency = (t: Cycle[]): number => t.length - 1;

export const gcdResult = (t: Cycle[]): number => t[t.length - 1].regs!.a;
