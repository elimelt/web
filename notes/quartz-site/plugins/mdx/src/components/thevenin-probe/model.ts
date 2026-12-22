// The Thevenin probe's model. A network of resistors, independent voltage
// sources and independent current sources is solved by modified nodal
// analysis. For any two nodes A and B it runs the two measurements the
// theorem rests on (the open-circuit voltage and the short-circuit current),
// the source-zeroed resistance, and a full solve with a load across A and B.

export interface Pt {
  x: number;
  y: number;
}
export type Seg = [Pt, Pt];

export interface Elem {
  id: string;
  /** R: resistor (ohms). V: voltage source, a is +. I: current source pushing `value` amps from a to b through itself. */
  kind: "R" | "V" | "I";
  a: string;
  b: string;
  value: number;
  /** Drawing: the segment that carries the symbol, and leads drawn as wire. */
  body: Seg;
  leads: Seg[];
}

export interface Net {
  nodes: Array<{ id: string; at: Pt; wires: Seg[] }>;
  elems: Elem[];
  ground: string;
}

export interface Solved {
  v: Map<string, number>;
  /** Current through each element from a to b. */
  i: Map<string, number>;
}

/** Solves A x = b by Gaussian elimination with partial pivoting; null if singular. */
export function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  const scale = Math.max(1e-300, ...A.flat().map(Math.abs));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12 * scale) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

export function solve(nodes: string[], ground: string, elems: Array<Pick<Elem, "id" | "kind" | "a" | "b" | "value">>): Solved | null {
  const ids = nodes.filter((n) => n !== ground);
  const ix = new Map(ids.map((n, k) => [n, k]));
  const vs = elems.filter((e) => e.kind === "V");
  const size = ids.length + vs.length;
  const A = Array.from({ length: size }, () => new Array(size).fill(0));
  const rhs = new Array(size).fill(0);
  for (const e of elems) {
    const i = ix.get(e.a);
    const j = ix.get(e.b);
    if (e.kind === "R") {
      const g = 1 / e.value;
      if (i !== undefined) A[i][i] += g;
      if (j !== undefined) A[j][j] += g;
      if (i !== undefined && j !== undefined) {
        A[i][j] -= g;
        A[j][i] -= g;
      }
    } else if (e.kind === "I") {
      // value amps leave node a and enter node b.
      if (i !== undefined) rhs[i] -= e.value;
      if (j !== undefined) rhs[j] += e.value;
    } else {
      const row = ids.length + vs.indexOf(e);
      if (i !== undefined) {
        A[i][row] += 1;
        A[row][i] += 1;
      }
      if (j !== undefined) {
        A[j][row] -= 1;
        A[row][j] -= 1;
      }
      rhs[row] = e.value;
    }
  }
  const x = solveLinear(A, rhs);
  if (!x) return null;
  const v = new Map<string, number>([[ground, 0]]);
  ids.forEach((n, k) => v.set(n, x[k]));
  const i = new Map<string, number>();
  for (const e of elems) {
    if (e.kind === "R") i.set(e.id, (v.get(e.a)! - v.get(e.b)!) / e.value);
    else if (e.kind === "I") i.set(e.id, e.value);
    else i.set(e.id, x[ids.length + vs.indexOf(e)]);
  }
  return { v, i };
}

export interface Probe {
  /** Open-circuit voltage V(A) − V(B). */
  voc: number;
  /** Short-circuit current from A to B through an external short; Infinity if the short meets an ideal voltage source. */
  isc: number;
  /** Resistance between A and B with the independent sources zeroed; Infinity if no path. */
  rth: number;
}

export function probe(net: Net, a: string, b: string): Probe {
  const nodes = net.nodes.map((n) => n.id);
  const open = solve(nodes, net.ground, net.elems)!;
  const voc = open.v.get(a)! - open.v.get(b)!;
  const short = solve(nodes, net.ground, [...net.elems, { id: "short", kind: "V", a, b, value: 0 }]);
  const isc = short ? short.i.get("short")! : Infinity;
  // Zero the sources: voltage sources become 0 V (a short), current sources are removed (open).
  const zeroed = net.elems.filter((e) => e.kind !== "I").map((e) => (e.kind === "V" ? { ...e, value: 0 } : e));
  const test = solve(nodes, net.ground, [...zeroed, { id: "test", kind: "I", a: b, b: a, value: 1 }]);
  const rth = test ? test.v.get(a)! - test.v.get(b)! : Infinity;
  return { voc, isc, rth };
}

/** Full solve with a load resistor across A and B: the voltage across it and the current from A into it. */
export function loaded(net: Net, a: string, b: string, rl: number): { v: number; i: number } {
  const s = solve(
    net.nodes.map((n) => n.id),
    net.ground,
    [...net.elems, { id: "load", kind: "R", a, b, value: rl }],
  )!;
  const v = s.v.get(a)! - s.v.get(b)!;
  return { v, i: v / rl };
}

/** The same load on the Thevenin equivalent. */
export const thevenin = (p: Probe, rl: number): { v: number; i: number } => {
  if (p.rth === 0) return { v: p.voc, i: p.voc / rl };
  const i = p.voc / (p.rth + rl);
  return { v: i * rl, i };
};

// ---- Networks.

const P = (x: number, y: number): Pt => ({ x, y });
const seg = (x1: number, y1: number, x2: number, y2: number): Seg => [P(x1, y1), P(x2, y2)];
const el = (id: string, kind: Elem["kind"], a: string, b: string, value: number, body: Seg, leads: Seg[] = []): Elem => ({ id, kind, a, b, value, body, leads });

export interface Preset {
  label: string;
  width: number;
  height: number;
  net: Net;
  terminals: [string, string];
  rl: number;
}

export const presets: Record<string, Preset> = {
  divider: {
    label: "Loaded divider",
    width: 340,
    height: 230,
    terminals: ["m", "g"],
    rl: 6000,
    net: {
      ground: "g",
      nodes: [
        { id: "t", at: P(60, 40), wires: [] },
        { id: "m", at: P(260, 40), wires: [] },
        { id: "g", at: P(160, 200), wires: [seg(60, 200, 260, 200)] },
      ],
      elems: [
        el("V1", "V", "t", "g", 12, seg(60, 40, 60, 200)),
        el("R1", "R", "t", "m", 4000, seg(60, 40, 260, 40)),
        el("R2", "R", "m", "g", 12000, seg(260, 40, 260, 200)),
      ],
    },
  },
  network: {
    label: "Two sources and a bridge",
    width: 600,
    height: 300,
    terminals: ["n3", "g"],
    rl: 2000,
    net: {
      ground: "g",
      nodes: [
        { id: "n1", at: P(60, 90), wires: [seg(60, 40, 60, 90)] },
        { id: "n2", at: P(220, 90), wires: [] },
        { id: "n3", at: P(380, 90), wires: [seg(380, 90, 380, 150)] },
        { id: "n4", at: P(540, 90), wires: [seg(540, 40, 540, 90)] },
        { id: "g", at: P(300, 270), wires: [seg(60, 270, 540, 270)] },
      ],
      elems: [
        el("V1", "V", "n1", "g", 10, seg(60, 90, 60, 270)),
        el("R7", "R", "n1", "n4", 1500, seg(60, 40, 540, 40)),
        el("R1", "R", "n1", "n2", 2000, seg(60, 90, 220, 90)),
        el("R2", "R", "n2", "g", 3000, seg(220, 90, 220, 270)),
        el("R3", "R", "n2", "n3", 1000, seg(220, 90, 380, 90)),
        el("I1", "I", "g", "n3", 0.002, seg(380, 270, 380, 150)),
        el("R5", "R", "n3", "n4", 5000, seg(380, 90, 540, 90)),
        el("R6", "R", "n4", "g", 2200, seg(540, 90, 540, 270)),
      ],
    },
  },
};

export const presetNames = Object.keys(presets);
