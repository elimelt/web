// The breadboard model. Ten vertical strips of five connected holes and one
// rail along the bottom make eleven nodes. Resistors and ideal voltage
// sources each plug into two holes, and the circuit is solved by modified
// nodal analysis: one unknown per node voltage and one per source current,
// solved as a dense linear system. Nothing here touches the DOM.

export const STRIPS = 10;
export const ROWS = 5;
/** Node index of the rail; strips are 0..STRIPS-1. */
export const RAIL = STRIPS;
export const NODES = STRIPS + 1;
export const MAX_PARTS = 10;
export const MAX_SOURCES = 2;

/** A hole: the node it belongs to and its position along that node. */
export interface Hole {
  node: number;
  slot: number;
}

export interface Part {
  id: string;
  kind: "R" | "V";
  /** For a source, a is the + terminal. */
  a: Hole;
  b: Hole;
  /** Ohms for a resistor, volts for a source. */
  value: number;
}

export interface Solution {
  /** Node voltage relative to the − terminal of the source that drives its group; null if no source reaches it. */
  v: (number | null)[];
  /** Current through each part from its a terminal to its b terminal, in amps. */
  i: Map<string, number>;
  /** Power absorbed by each part, in watts (negative for a source that delivers power). */
  p: Map<string, number>;
  error: string | null;
}

export const nodeName = (n: number): string => (n === RAIL ? "rail" : `column ${n + 1}`);
export const sameHole = (x: Hole, y: Hole): boolean => x.node === y.node && x.slot === y.slot;
export const holesOf = (node: number): number => (node === RAIL ? STRIPS : ROWS);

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

/** Groups of nodes joined by parts. */
function groups(parts: Part[]): number[] {
  const parent = Array.from({ length: NODES }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (const p of parts) parent[find(p.a.node)] = find(p.b.node);
  return parent.map((_, i) => find(i));
}

export function solve(parts: Part[]): Solution {
  const g = groups(parts);
  const sources = parts.filter((p) => p.kind === "V");
  // Each group that holds a source is grounded at its first source's − terminal.
  const ground = new Map<number, number>();
  for (const s of sources) if (!ground.has(g[s.b.node])) ground.set(g[s.b.node], s.b.node);
  const live = (n: number) => ground.has(g[n]);
  const unknown = new Map<number, number>();
  for (let n = 0; n < NODES; n++) if (live(n) && ground.get(g[n]) !== n && parts.some((p) => p.a.node === n || p.b.node === n)) unknown.set(n, unknown.size);
  const liveSources = sources.filter((s) => live(s.a.node));
  const size = unknown.size + liveSources.length;
  const A = Array.from({ length: size }, () => new Array(size).fill(0));
  const rhs = new Array(size).fill(0);
  for (const p of parts) {
    if (p.kind !== "R" || !live(p.a.node)) continue;
    const ga = 1 / p.value;
    const i = unknown.get(p.a.node);
    const j = unknown.get(p.b.node);
    if (i !== undefined) A[i][i] += ga;
    if (j !== undefined) A[j][j] += ga;
    if (i !== undefined && j !== undefined) {
      A[i][j] -= ga;
      A[j][i] -= ga;
    }
  }
  liveSources.forEach((s, k) => {
    const row = unknown.size + k;
    const i = unknown.get(s.a.node);
    const j = unknown.get(s.b.node);
    // The source current flows from a to b through the source: it leaves node a's KCL sum.
    if (i !== undefined) {
      A[i][row] += 1;
      A[row][i] += 1;
    }
    if (j !== undefined) {
      A[j][row] -= 1;
      A[row][j] -= 1;
    }
    rhs[row] = s.value;
  });
  const v: (number | null)[] = new Array(NODES).fill(null);
  const i = new Map<string, number>();
  const p = new Map<string, number>();
  const x = size ? solveLinear(A, rhs) : [];
  if (!x) {
    for (const part of parts) {
      i.set(part.id, NaN);
      p.set(part.id, NaN);
    }
    return { v, i, p, error: "A source is shorted or two sources form a loop with no resistance, so the circuit has no solution. Delete one of them." };
  }
  for (let n = 0; n < NODES; n++) {
    if (!live(n)) continue;
    const k = unknown.get(n);
    v[n] = k === undefined ? 0 : x[k];
  }
  const volt = (n: number) => v[n] ?? 0;
  for (const part of parts) {
    if (part.kind === "R") {
      const cur = live(part.a.node) ? (volt(part.a.node) - volt(part.b.node)) / part.value : 0;
      i.set(part.id, cur);
      p.set(part.id, cur * cur * part.value);
    } else {
      const k = liveSources.indexOf(part);
      const cur = k >= 0 ? x[unknown.size + k] : 0;
      i.set(part.id, cur);
      p.set(part.id, part.value * cur);
    }
  }
  // Nodes with no part are not part of any circuit.
  for (let n = 0; n < NODES; n++) if (!parts.some((q) => q.a.node === n || q.b.node === n)) v[n] = null;
  return { v, i, p, error: null };
}

/** Currents leaving a node through each part that touches it; they sum to zero by KCL. */
export function kcl(parts: Part[], sol: Solution, node: number): Array<{ id: string; out: number }> {
  const out: Array<{ id: string; out: number }> = [];
  for (const p of parts) {
    const cur = sol.i.get(p.id) ?? 0;
    if (p.a.node === node) out.push({ id: p.id, out: cur });
    if (p.b.node === node) out.push({ id: p.id, out: -cur });
  }
  return out;
}

/** A walk through parts, node to node. nodes has one more entry than parts. */
export interface Path {
  parts: string[];
  nodes: number[];
}

export type PathEdit = { ok: true; path: Path } | { ok: false; why: string };

/** Extends a walk by one part. The first part's direction is fixed by the second. */
export function extend(all: Part[], path: Path, id: string): PathEdit {
  const part = all.find((p) => p.id === id);
  if (!part) return { ok: false, why: "No such part." };
  if (path.parts.includes(id)) return { ok: false, why: `${id} is already in the loop.` };
  const ends = [part.a.node, part.b.node];
  if (!path.parts.length) return { ok: true, path: { parts: [id], nodes: ends } };
  if (path.parts.length === 1) {
    const [x, y] = path.nodes;
    if (ends.includes(y)) return { ok: true, path: { parts: [...path.parts, id], nodes: [x, y, ends[0] === y ? ends[1] : ends[0]] } };
    if (ends.includes(x)) return { ok: true, path: { parts: [...path.parts, id], nodes: [y, x, ends[0] === x ? ends[1] : ends[0]] } };
    return { ok: false, why: `${id} does not touch either end of ${path.parts[0]}.` };
  }
  const last = path.nodes[path.nodes.length - 1];
  if (last === path.nodes[0]) return { ok: false, why: "The loop is already closed. Clear it to start another." };
  if (!ends.includes(last)) return { ok: false, why: `${id} does not connect to ${nodeName(last)}, where the walk ends.` };
  return { ok: true, path: { parts: [...path.parts, id], nodes: [...path.nodes, ends[0] === last ? ends[1] : ends[0]] } };
}

export const closed = (path: Path): boolean => path.parts.length > 1 && path.nodes[0] === path.nodes[path.nodes.length - 1];

/** The voltage drop across each step of the walk: V(from) − V(to). */
export function drops(path: Path, sol: Solution): number[] {
  return path.parts.map((_, k) => (sol.v[path.nodes[k]] ?? 0) - (sol.v[path.nodes[k + 1]] ?? 0));
}

// ---- Editing.

export type Edit = { ok: true; parts: Part[]; id: string } | { ok: false; why: string };

const used = (parts: Part[], h: Hole) => parts.some((p) => sameHole(p.a, h) || sameHole(p.b, h));

export function place(parts: Part[], kind: "R" | "V", a: Hole, b: Hole, value: number): Edit {
  if (parts.length >= MAX_PARTS) return { ok: false, why: `The board holds at most ${MAX_PARTS} parts.` };
  if (kind === "V" && parts.filter((p) => p.kind === "V").length >= MAX_SOURCES) return { ok: false, why: `At most ${MAX_SOURCES} sources.` };
  if (used(parts, a) || used(parts, b)) return { ok: false, why: "That hole already holds a lead." };
  if (a.node === b.node) return { ok: false, why: `Both holes are in ${nodeName(a.node)}, which is one node: the part would be shorted.` };
  let k = 1;
  while (parts.some((p) => p.id === `${kind}${k}`)) k++;
  const id = `${kind}${k}`;
  return { ok: true, id, parts: [...parts, { id, kind, a, b, value }] };
}

export const remove = (parts: Part[], id: string): Part[] => parts.filter((p) => p.id !== id);
export const setValue = (parts: Part[], id: string, value: number): Part[] => parts.map((p) => (p.id === id ? { ...p, value } : p));

export const RESISTOR_VALUES = [1, 2.2, 4.7, 10, 22, 47, 100, 220, 470, 1000];
export const SOURCE_VALUES = [1.5, 5, 9, 12, 120];

// ---- Presets. The worked example from the note, then the same with the 10 Ω load.

const h = (node: number, slot: number): Hole => ({ node, slot });
const example: Part[] = [
  { id: "V1", kind: "V", a: h(0, 4), b: h(RAIL, 0), value: 120 },
  { id: "R1", kind: "R", a: h(0, 1), b: h(3, 1), value: 1 },
  { id: "R2", kind: "R", a: h(3, 4), b: h(RAIL, 3), value: 10 },
];

export const presets: Record<string, { label: string; parts: Part[] }> = {
  example: { label: "Worked example", parts: example },
  loaded: { label: "With a 10 Ω load", parts: [...example, { id: "R3", kind: "R", a: h(3, 2), b: h(RAIL, 6), value: 10 }] },
  empty: { label: "Empty board", parts: [] },
};
