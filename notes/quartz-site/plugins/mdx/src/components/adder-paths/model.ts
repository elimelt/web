// Gate-level model of a W-bit binary adder built the way Yosys builds `a + b`:
// propagate p = a XOR b and generate g = a AND b per bit, a parallel-prefix
// carry network of (G, P) cells, and sums s_i = p_i XOR c_i. The carry
// networks follow Yosys's $lcu techmaps (techmap.v for Brent-Kung,
// techlibs/common/choices/*.v for the others) cell for cell, with the carry-in
// tied to 0 and unused gates removed, so the gate counts and depths here are
// those `stat` and `ltp` report for the same netlist.
//
// timing() runs a unit-delay ternary simulation in closed form: every gate
// has delay 1, inputs are known at t = 0 and every gate output starts unknown,
// so a gate's output is known one delay after its inputs determine it (an
// AND as soon as one input is a known 0). No DOM here.

export type Arch = "ripple" | "brent-kung" | "sklansky" | "kogge-stone" | "han-carlson";
export const ARCHS: Arch[] = ["ripple", "brent-kung", "sklansky", "kogge-stone", "han-carlson"];
export const SHOWN: Arch[] = ["ripple", "brent-kung", "kogge-stone"];
export const ARCH_NAME: Record<Arch, string> = {
  ripple: "Ripple",
  "brent-kung": "Brent–Kung",
  sklansky: "Sklansky",
  "kogge-stone": "Kogge–Stone",
  "han-carlson": "Han–Carlson",
};
export const WIDTHS = [4, 8, 16, 32];

export type Op = "AND" | "OR" | "XOR";

/** Signals 0..W-1 are a, W..2W-1 are b, and gate k drives signal 2W + k. */
export interface Gate {
  op: Op;
  in: [number, number];
}

/** A drawn node: a column's p/g pair, a prefix cell, or a sum output. */
export interface Node {
  kind: "pg" | "cell" | "sum";
  col: number;
  /** The signal whose value the node shows: g, the cell's group G, or the sum bit. */
  out: number;
  /** Nodes whose outputs feed this one: [same column, lower column] for a cell. */
  from: number[];
}

export interface Adder {
  W: number;
  arch: Arch;
  gates: Gate[];
  nodes: Node[];
  /** Signals of s_0..s_W (s_W is the carry-out). */
  sums: number[];
  /** Node drawn for each sum output. */
  sumNodes: number[];
  /** Gate depth of every signal (inputs 0). */
  depth: number[];
  counts: Record<Op, number>;
  total: number;
  /** Longest input-to-output path, in gates. */
  maxDepth: number;
  /** Node ids along one longest path, from a p/g node to a sum node. */
  critical: number[];
}

const log2ceil = (n: number) => Math.ceil(Math.log2(n));

/**
 * The prefix cells (j, k) in evaluation order: (g, p)[j] ← (g, p)[j] ∘ (g, p)[k],
 * where (g, p) ∘ (g', p') = (g + p·g', p·p'). Each loop copies the Yosys techmap,
 * including its iteration order, so a cell reads the values its Verilog reads.
 */
export function prefixCells(arch: Arch, W: number): [number, number][] {
  const out: [number, number][] = [];
  const L = log2ceil(W);
  if (arch === "ripple") {
    for (let j = 1; j < W; j++) out.push([j, j - 1]);
  } else if (arch === "brent-kung") {
    for (let i = 1; i <= L; i++) for (let j = 2 ** i - 1; j < W; j += 2 ** i) out.push([j, j - 2 ** (i - 1)]);
    for (let i = L; i > 0; i--)
      for (let j = 2 ** i + 2 ** (i - 1) - 1; j < W; j += 2 ** i) out.push([j, j - 2 ** (i - 1)]);
  } else if (arch === "kogge-stone") {
    for (let i = 0; i < L; i++) for (let j = W - 1; j >= 2 ** i; j--) out.push([j, j - 2 ** i]);
  } else if (arch === "sklansky") {
    for (let i = 0; i < L; i++)
      for (let j = W - 1; j >= 0; j--) if (j & (2 ** i)) out.push([j, (j & ~(2 ** i - 1)) - 1]);
  } else {
    // Han-Carlson: Brent-Kung first and last layers around Kogge-Stone on odd bits.
    for (let j = W - 1; j >= 0; j--) if (j % 2 === 1) out.push([j, j - 1]);
    for (let i = 1; i < L; i++) for (let j = W - 1; j >= 2 ** i; j--) if (j % 2 === 1) out.push([j, j - 2 ** i]);
    for (let j = W - 1; j > 0; j--) if (j % 2 === 0) out.push([j, j - 1]);
  }
  return out;
}

export function build(arch: Arch, W: number): Adder {
  const raw: Gate[] = [];
  const rawOwner: number[] = []; // the node each gate is drawn as part of
  const nodes: Node[] = [];
  const gate = (op: Op, x: number, y: number) => {
    rawOwner.push(nodes.length);
    return raw.push({ op, in: [x, y] }) - 1 + 2 * W;
  };
  const p: number[] = [];
  const g: number[] = [];
  const at: number[] = []; // latest node in each column
  for (let i = 0; i < W; i++) {
    p[i] = gate("XOR", i, W + i);
    g[i] = gate("AND", i, W + i);
    at[i] = nodes.push({ kind: "pg", col: i, out: g[i], from: [] }) - 1;
  }
  const p0 = [...p];
  for (const [j, k] of prefixCells(arch, W)) {
    g[j] = gate("OR", g[j], gate("AND", p[j], g[k]));
    p[j] = gate("AND", p[j], p[k]);
    at[j] = nodes.push({ kind: "cell", col: j, out: g[j], from: [at[j], at[k]] }) - 1;
  }
  // s_0 = p_0 (the carry-in is 0) and s_W = c_W need no gate.
  const sums: number[] = [];
  const sumNodes: number[] = [];
  for (let i = 0; i <= W; i++) {
    const out = i === 0 ? p0[0] : i === W ? g[W - 1] : gate("XOR", p0[i], g[i - 1]);
    const from = i === 0 ? [at[0]] : i === W ? [at[W - 1]] : [at[i], at[i - 1]];
    sums.push(out);
    sumNodes.push(nodes.push({ kind: "sum", col: i, out, from }) - 1);
  }

  // Keep only gates that reach an output (Yosys's opt_clean drops the rest),
  // and renumber signals.
  const live = new Array(raw.length).fill(false);
  const stack = sums.filter((s) => s >= 2 * W);
  while (stack.length) {
    const k = stack.pop()! - 2 * W;
    if (live[k]) continue;
    live[k] = true;
    for (const s of raw[k].in) if (s >= 2 * W) stack.push(s);
  }
  const map: number[] = [];
  for (let s = 0; s < 2 * W; s++) map[s] = s;
  const gates: Gate[] = [];
  raw.forEach((gt, k) => {
    if (!live[k]) return;
    map[2 * W + k] = 2 * W + gates.length;
    gates.push({ op: gt.op, in: [map[gt.in[0]], map[gt.in[1]]] });
  });
  for (const n of nodes) n.out = map[n.out];
  const outs = sums.map((s) => map[s]);

  const depth = new Array(2 * W).fill(0);
  for (const gt of gates) depth.push(1 + Math.max(depth[gt.in[0]], depth[gt.in[1]]));
  const counts: Record<Op, number> = { AND: 0, OR: 0, XOR: 0 };
  for (const gt of gates) counts[gt.op]++;
  const maxDepth = Math.max(...outs.map((s) => depth[s]));

  // One longest path, traced back from the deepest output (the highest bit on
  // ties) through the deeper fanin (the first input on ties), then mapped to nodes.
  let s = outs[outs.map((o) => depth[o]).lastIndexOf(maxDepth)];
  const sigPath = [s];
  while (s >= 2 * W) {
    const [x, y] = gates[s - 2 * W].in;
    s = depth[x] >= depth[y] ? x : y;
    sigPath.push(s);
  }
  const owner: number[] = [];
  raw.forEach((_, k) => {
    if (live[k]) owner[map[2 * W + k]] = rawOwner[k];
  });
  const lastSum = sumNodes[outs.map((o) => depth[o]).lastIndexOf(maxDepth)];
  const critical = [lastSum];
  for (const sig of sigPath) {
    const id = owner[sig];
    if (id !== undefined && id !== critical[critical.length - 1]) critical.push(id);
  }
  critical.reverse();

  return { W, arch, gates, nodes, sums: outs, sumNodes, depth, counts, total: gates.length, maxDepth, critical };
}

export interface Timing {
  /** Final value of every signal. */
  value: boolean[];
  /** Time (in gate delays) at which each signal becomes known. */
  settle: number[];
  /** Time at which every sum output is known. */
  done: number;
}

/** Bit i of a non-negative integer. */
export const bit = (x: bigint, i: number): boolean => ((x >> BigInt(i)) & 1n) === 1n;

export function timing(ad: Adder, a: bigint, b: bigint): Timing {
  const { W } = ad;
  const value: boolean[] = [];
  const settle: number[] = [];
  for (let i = 0; i < W; i++) value.push(bit(a, i));
  for (let i = 0; i < W; i++) value.push(bit(b, i));
  for (let i = 0; i < 2 * W; i++) settle.push(0);
  for (const gt of ad.gates) {
    const [x, y] = gt.in;
    const vx = value[x];
    const vy = value[y];
    const both = Math.max(settle[x], settle[y]);
    if (gt.op === "XOR") {
      value.push(vx !== vy);
      settle.push(1 + both);
    } else {
      // The controlling value is 0 for AND and 1 for OR.
      const ctl = gt.op === "OR";
      value.push(gt.op === "AND" ? vx && vy : vx || vy);
      let t = both;
      if (vx === ctl) t = Math.min(t, settle[x]);
      if (vy === ctl) t = Math.min(t, settle[y]);
      settle.push(1 + t);
    }
  }
  return { value, settle, done: Math.max(...ad.sums.map((s) => settle[s])) };
}

/** The sum a + b read from the outputs. */
export function sumOf(ad: Adder, t: Timing): bigint {
  let s = 0n;
  ad.sums.forEach((sig, i) => {
    if (t.value[sig]) s |= 1n << BigInt(i);
  });
  return s;
}

/** Operands whose carry is generated at bit 0 and propagated through every other bit. */
export const worstCase = (W: number): [bigint, bigint] => [1n, (1n << BigInt(W)) - 1n];

/** W random bits from a generator returning floats in [0, 1). */
export function randomBits(W: number, rand: () => number): bigint {
  let x = 0n;
  for (let i = 0; i < W; i++) if (rand() < 0.5) x |= 1n << BigInt(i);
  return x;
}

export interface Preset {
  arch: Arch;
  W: number;
}

export function presetOf(arch: unknown, width: unknown): Preset {
  const a = SHOWN.includes(arch as Arch) ? (arch as Arch) : "ripple";
  const w = Number(width);
  return { arch: a, W: WIDTHS.includes(w) ? w : 8 };
}
