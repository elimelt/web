// Runs an ASM chart the way the circuit does: one state box and everything
// hanging from it per clock cycle. Tests read the values the registers hold,
// and what the boxes on the path ask for is stored at the edge that ends it.

export type Regs = Record<string, number | null>;
export type Inputs = Record<string, number>;

/** A box of the chart: `to` leads on from a state or rounded box, `yes`/`no` from a diamond. */
export interface Node {
  id: string;
  kind: "state" | "test" | "do";
  /** Centre, width, height, in the drawing's units. */
  at: [number, number, number, number];
  /** Upper line: a state's name, a condition, a control signal. */
  name?: string;
  /** The controller's output asserted here, where it isn't the name. */
  out?: string;
  /** The register operation, as written in the box. */
  op?: string;
  set?: (r: Regs, i: Inputs) => Regs;
  test?: (r: Regs, i: Inputs) => boolean;
  to?: string;
  yes?: string;
  no?: string;
  /** The number that ties it to a line of code. */
  tag?: number;
}

export interface Chart {
  size: [number, number, number, number];
  start: string;
  regs: string[];
  nodes: Node[];
  /** Lines between boxes, by "from" or "from:yes". */
  edges: Record<string, string>;
  /** Where the yes and no of a diamond stand. */
  labels: Record<string, [number, number]>;
  /** What the state box and its boxes cover, by state. */
  blocks: Record<string, [number, number, number, number]>;
}

export interface Cycle {
  state: string;
  regs: Regs;
  /** Boxes and lines the cycle runs through. */
  nodes: string[];
  edges: string[];
  signals: string[];
  tests: { name: string; yes: boolean }[];
  /** What waits at the registers for the next edge; only registers that a box sets. */
  waiting: Regs;
  next: string;
}

export function cycle(c: Chart, state: string, regs: Regs, inputs: Inputs): Cycle {
  const by = (id: string) => c.nodes.find((n) => n.id === id)!;
  const out: Cycle = { state, regs, nodes: [], edges: [], signals: [], tests: [], waiting: {}, next: state };
  let n = by(state);
  do {
    out.nodes.push(n.id);
    if (n.set) Object.assign(out.waiting, n.set(regs, inputs));
    const signal = n.out ?? (n.kind === "do" ? n.name : undefined);
    if (signal) out.signals.push(signal);
    let to = n.to;
    let edge = n.id;
    if (n.test) {
      const yes = n.test(regs, inputs);
      out.tests.push({ name: n.name!, yes });
      to = yes ? n.yes : n.no;
      edge += yes ? ":yes" : ":no";
    }
    out.edges.push(edge);
    n = by(to!);
  } while (n.kind !== "state");
  out.next = n.id;
  return out;
}

/** Every cycle from the one with start = 1 to the first one back in the start state. */
export function run(c: Chart, inputs: Inputs = {}, most = 600): Cycle[] {
  const out: Cycle[] = [];
  let state = c.start;
  let regs: Regs = Object.fromEntries(c.regs.map((r) => [r, null]));
  for (let t = 0; t < most; t++) {
    const now = cycle(c, state, regs, { ...inputs, start: t ? 0 : 1 });
    out.push(now);
    if (t && state === c.start) break;
    state = now.next;
    regs = { ...regs, ...now.waiting };
  }
  return out;
}

// ---- The counter, as drawn and with three repairs

const n = (r: Regs) => r.n ?? 0;
const add = (r: Regs): Regs => ({ n: (n(r) + 1) % 16 });

const idle: Node[] = [
  { id: "S_idle", kind: "state", at: [150, 35, 124, 38], name: "S_idle", to: "start" },
  { id: "start", kind: "test", at: [150, 101, 112, 54], name: "start", test: (_, i) => i.start === 1, yes: "clear", no: "S_idle" },
  { id: "clear", kind: "do", at: [150, 164, 116, 34], op: "n ← 0", set: () => ({ n: 0 }), to: "S_run" },
];
const idleEdges = { S_idle: "M150 54V74", "start:no": "M94 101H34V35H88", "start:yes": "M150 128V147" };
const idleLabels: Chart["labels"] = { "start:no": [76, 93], "start:yes": [168, 142] };
const idleBlock: Chart["blocks"][string] = [56, 6, 188, 184];

function counter(nodes: Node[], edges: Chart["edges"], labels: Chart["labels"], blocks: Chart["blocks"]): Chart {
  return { size: [8, 0, 284, 430], start: "S_idle", regs: ["n"], nodes: [...idle, ...nodes], edges: { ...idleEdges, ...edges }, labels: { ...idleLabels, ...labels }, blocks: { S_idle: idleBlock, ...blocks } };
}

const looped = (name: string, test: Node["test"]): Chart =>
  counter(
    [
      { id: "S_run", kind: "state", at: [150, 250, 136, 54], name: "S_run", op: "n ← n + 1", set: add, to: "three" },
      { id: "three", kind: "test", at: [150, 346, 132, 64], name, test, yes: "S_idle", no: "S_run" },
    ],
    { clear: "M150 181V223", S_run: "M150 277V314", "three:no": "M84 346H34V250H82", "three:yes": "M216 346H274V35H212" },
    { "three:no": [68, 338], "three:yes": [259, 338] },
    { S_run: [56, 210, 188, 182] },
  );

export const COUNTERS: Record<string, Chart> = {
  first: looped("n = 3", (r) => n(r) === 3),
  next: looped("n + 1 = 3", (r) => n(r) + 1 === 3),
  exit: counter(
    [
      { id: "S_run", kind: "state", at: [150, 236, 124, 38], name: "S_run", to: "three" },
      { id: "three", kind: "test", at: [150, 310, 126, 60], name: "n = 3", test: (r) => n(r) === 3, yes: "S_idle", no: "add" },
      { id: "add", kind: "do", at: [150, 384, 126, 34], op: "n ← n + 1", set: add, to: "S_run" },
    ],
    { clear: "M150 181V217", S_run: "M150 255V280", "three:no": "M150 340V367", "three:yes": "M213 310H274V35H212", add: "M150 401V420H34V236H88" },
    { "three:no": [166, 357], "three:yes": [259, 302] },
    { S_run: [56, 206, 188, 204] },
  ),
  split: counter(
    [
      { id: "S_run", kind: "state", at: [150, 236, 136, 50], name: "S_run", op: "n ← n + 1", set: add, to: "S_test" },
      { id: "S_test", kind: "state", at: [150, 310, 124, 36], name: "S_test", to: "three" },
      { id: "three", kind: "test", at: [150, 382, 126, 60], name: "n = 3", test: (r) => n(r) === 3, yes: "S_idle", no: "S_run" },
    ],
    { clear: "M150 181V211", S_run: "M150 261V292", S_test: "M150 328V352", "three:no": "M87 382H34V236H82", "three:yes": "M213 382H274V35H212" },
    { "three:no": [70, 374], "three:yes": [259, 374] },
    { S_run: [56, 203, 188, 66], S_test: [56, 282, 188, 140] },
  ),
};

// ---- GCD by repeated subtraction: the chart that gcd.sv is written from

const mask = 255;
export const GCD: Chart = {
  size: [-12, 0, 380, 546],
  start: "S_idle",
  regs: ["a", "b"],
  nodes: [
    { id: "S_idle", kind: "state", at: [180, 38, 140, 50], name: "S_idle", out: "ready", to: "start", tag: 1 },
    { id: "start", kind: "test", at: [180, 113, 112, 56], name: "start", test: (_, i) => i.start === 1, yes: "load", no: "S_idle", tag: 2 },
    { id: "load", kind: "do", at: [180, 186, 158, 50], name: "load", op: "a ← x, b ← y", set: (_, i) => ({ a: i.x & mask, b: i.y & mask }), to: "S_calc", tag: 3 },
    { id: "S_calc", kind: "state", at: [180, 261, 140, 36], name: "S_calc", to: "eq" },
    { id: "eq", kind: "test", at: [180, 329, 112, 56], name: "a = b", test: (r) => r.a === r.b, yes: "S_idle", no: "gt", tag: 4 },
    { id: "gt", kind: "test", at: [180, 409, 112, 56], name: "a > b", test: (r) => r.a! > r.b!, yes: "sub_a", no: "sub_b" },
    { id: "sub_a", kind: "do", at: [84, 484, 132, 50], name: "sub_a", op: "a ← a − b", set: (r) => ({ a: (r.a! - r.b!) & mask }), to: "S_calc", tag: 5 },
    { id: "sub_b", kind: "do", at: [276, 484, 132, 50], name: "sub_b", op: "b ← b − a", set: (r) => ({ b: (r.b! - r.a!) & mask }), to: "S_calc", tag: 6 },
  ],
  edges: {
    S_idle: "M180 63V85",
    "start:no": "M124 113H52V38H110",
    "start:yes": "M180 141V161",
    load: "M180 211V243",
    S_calc: "M180 279V301",
    "eq:no": "M180 357V381",
    "eq:yes": "M236 329H358V38H250",
    "gt:yes": "M124 409H84V459",
    "gt:no": "M236 409H276V459",
    sub_a: "M84 509V532H-2V261H110",
    sub_b: "M276 509V532H-2V261H110",
  },
  labels: { "start:no": [106, 105], "start:yes": [198, 156], "eq:no": [196, 374], "eq:yes": [252, 321], "gt:yes": [106, 401], "gt:no": [254, 401] },
  blocks: { S_idle: [72, 5, 212, 214], S_calc: [8, 234, 342, 288] },
};

/** The lines of gcd.sv that a box, or the arm of the case it stands in, became. */
export const LINES: Record<string, number[]> = { S_idle: [26], start: [20], load: [27], S_calc: [21], eq: [21], gt: [28, 29], sub_a: [28], sub_b: [29] };

/** Lines at work in a cycle: the outputs it asserts and the arm that changes the state. */
export function linesOf(c: Cycle): number[] {
  const out = c.signals.map((s) => LINES[s === "ready" ? "S_idle" : s][0]);
  if (c.next !== c.state) out.push(LINES[c.state === "S_idle" ? "start" : "eq"][0]);
  return out;
}
