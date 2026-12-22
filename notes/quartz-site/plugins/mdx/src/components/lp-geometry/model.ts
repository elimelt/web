// The LP geometry figure's model: max <c, x> subject to three constraints
// <a_i, x> <= b_i and x >= 0 in two variables, solved exactly in rational
// arithmetic. Each constraint is given by two points on its line, snapped to
// a half-unit grid, so every coefficient is an integer after scaling and
// every vertex, objective value and dual price is an exact fraction. The
// optimum is found by enumerating vertices; the dual prices come from the
// constraints tight at the optimal vertex (complementary slackness). No DOM.

export const BOX = 9;
export const STEP = 0.5;

export interface Q {
  n: number;
  d: number;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
export const q = (n: number, d = 1): Q => {
  if (d < 0) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1;
  return { n: n / g || 0, d: d / g };
};
export const qv = (x: Q): number => x.n / x.d;
export const qcmp = (a: Q, b: Q): number => Math.sign(a.n * b.d - b.n * a.d) || 0;
export const qstr = (x: Q): string => (x.d === 1 ? `${x.n}` : `${x.n}/${x.d}`).replace("-", "−");

export type Pt = [number, number];

/** A constraint line through p and q; the feasible side is to the right of p -> q. */
export interface Line {
  p: Pt;
  q: Pt;
}

/** Integer row a1 x1 + a2 x2 <= b, reduced by the gcd. */
export interface Row {
  a: [number, number];
  b: number;
}

export function row(l: Line): Row {
  // Points are multiples of 1/2, so scale by 2 to make them integers.
  const [px, py] = [l.p[0] * 2, l.p[1] * 2];
  const [qx, qy] = [l.q[0] * 2, l.q[1] * 2];
  const a1 = py - qy;
  const a2 = qx - px;
  const b2 = a1 * px + a2 * py; // = 2 b when a is in these units
  // a . x <= b  with x in true units: a1 x1 + a2 x2 <= b2 / 2
  let [A1, A2, B] = [a1 * 2, a2 * 2, b2];
  const g = gcd(gcd(A1, A2), B) || 1;
  [A1, A2, B] = [A1 / g, A2 / g, B / g];
  return { a: [A1, A2], b: B };
}

export interface Vertex {
  x: [Q, Q];
  /** Indices of the boundary rows through it: 0-2 the constraints, 3 is x1 >= 0, 4 is x2 >= 0. */
  tight: number[];
}

export type Status = "optimal" | "unbounded" | "infeasible";

export interface Solution {
  rows: Row[];
  status: Status;
  vertices: Vertex[];
  /** Indices into vertices of the optimal ones (two when the objective is parallel to an edge). */
  opt: number[];
  z: Q | null;
  /** A dual optimal y, one price per constraint. */
  y: Q[] | null;
  /** True when more than two boundary lines pass through the optimal vertex, so the dual may not be unique. */
  degenerate: boolean;
  /** A direction of unbounded improvement. */
  ray: Pt | null;
}

/** The five boundary rows: the three constraints, then -x1 <= 0 and -x2 <= 0. */
export const boundary = (rows: Row[]): Row[] => [...rows, { a: [-1, 0], b: 0 }, { a: [0, -1], b: 0 }];

export function intersect(r: Row, s: Row): [Q, Q] | null {
  const det = r.a[0] * s.a[1] - r.a[1] * s.a[0];
  if (det === 0) return null;
  return [q(r.b * s.a[1] - r.a[1] * s.b, det), q(r.a[0] * s.b - r.b * s.a[0], det)];
}

/** a . x compared with b for a rational point: negative, zero or positive. */
const side = (r: Row, x: [Q, Q]): number => {
  const d = x[0].d * x[1].d;
  return Math.sign(r.a[0] * x[0].n * x[1].d + r.a[1] * x[1].n * x[0].d - r.b * d);
};

export const feasible = (rows: Row[], x: [Q, Q]): boolean => boundary(rows).every((r) => side(r, x) <= 0);

export const objective = (c: Pt, x: [Q, Q]): Q => q(c[0] * x[0].n * x[1].d + c[1] * x[1].n * x[0].d, x[0].d * x[1].d);

export function vertices(rows: Row[]): Vertex[] {
  const all = boundary(rows);
  const out: Vertex[] = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const x = intersect(all[i], all[j]);
      if (!x || !feasible(rows, x)) continue;
      if (out.some((v) => qcmp(v.x[0], x[0]) === 0 && qcmp(v.x[1], x[1]) === 0)) continue;
      out.push({ x, tight: all.map((r, k) => (side(r, x) === 0 ? k : -1)).filter((k) => k >= 0) });
    }
  }
  return out;
}

/** Directions d >= 0 with a_i . d <= 0 for every constraint: the recession cone's candidate rays. */
export function recession(rows: Row[]): Pt[] {
  const cands: Pt[] = [[1, 0], [0, 1]];
  for (const r of rows) cands.push([-r.a[1], r.a[0]], [r.a[1], -r.a[0]]);
  return cands.filter((d) => d[0] >= 0 && d[1] >= 0 && (d[0] || d[1]) && rows.every((r) => r.a[0] * d[0] + r.a[1] * d[1] <= 0));
}

/** Nonnegative weights w with w_i n_i + w_j n_j = c for two outward normals, or null. */
function cone(ni: [number, number], nj: [number, number], c: Pt): [Q, Q] | null {
  const det = ni[0] * nj[1] - ni[1] * nj[0];
  if (det === 0) return null;
  const wi = q(c[0] * nj[1] - c[1] * nj[0], det);
  const wj = q(ni[0] * c[1] - ni[1] * c[0], det);
  return wi.n >= 0 && wj.n >= 0 ? [wi, wj] : null;
}

export const solve = (lines: Line[], c: Pt): Solution => solveRows(lines.map(row), c);

export function solveRows(rows: Row[], c: Pt): Solution {
  const verts = vertices(rows);
  const base = { rows, vertices: verts, opt: [], z: null, y: null, degenerate: false, ray: null };
  if (!verts.length) return { ...base, status: "infeasible" };
  const ray = recession(rows).find((d) => c[0] * d[0] + c[1] * d[1] > 0);
  if (ray) return { ...base, status: "unbounded", ray };
  let z = objective(c, verts[0].x);
  for (const v of verts) if (qcmp(objective(c, v.x), z) > 0) z = objective(c, v.x);
  const opt = verts.map((v, i) => (qcmp(objective(c, v.x), z) === 0 ? i : -1)).filter((i) => i >= 0);
  // Dual: c lies in the cone of the outward normals of the rows tight at an
  // optimal vertex. Try pairs of tight rows in index order and take the first
  // that gives nonnegative weights; the weights on rows 0-2 are y.
  const all = boundary(rows);
  const v = verts[opt[0]];
  let y: Q[] | null = null;
  const t = v.tight;
  if (c[0] === 0 && c[1] === 0) y = [q(0), q(0), q(0)];
  for (let i = 0; i < t.length && !y; i++) {
    for (let j = i + 1; j < t.length && !y; j++) {
      const w = cone(all[t[i]].a, all[t[j]].a, c);
      if (!w) continue;
      y = [q(0), q(0), q(0)];
      if (t[i] < 3) y[t[i]] = w[0];
      if (t[j] < 3) y[t[j]] = w[1];
    }
    // c parallel to a single normal
    if (!y) {
      const n = all[t[i]].a;
      if (n[0] * c[1] - n[1] * c[0] === 0 && n[0] * c[0] + n[1] * c[1] >= 0) {
        const k = n[0] ? q(c[0], n[0]) : q(c[1], n[1]);
        y = [q(0), q(0), q(0)];
        if (t[i] < 3) y[t[i]] = k;
      }
    }
  }
  return { ...base, status: "optimal", opt, z, y, degenerate: t.length > 2 };
}

export const dualObjective = (rows: Row[], y: Q[]): Q => y.reduce((s, yi, i) => q(s.n * yi.d + rows[i].b * yi.n * s.d, s.d * yi.d), q(0));

/** The note's first simplex example: max 3x1 + 2x2, 2x1 + x2 <= 8, x1 + 2x2 <= 7, x2 <= 3. */
export const PRESET: { lines: Line[]; c: Pt } = {
  lines: [
    { p: [1, 6], q: [4, 0] },
    { p: [0, 3.5], q: [7, 0] },
    { p: [6, 3], q: [8, 3] },
  ],
  c: [3, 2],
};

/** Moves a point by a step, keeping it on the grid and in the box. */
export const clampPt = (x: number, y: number): Pt => [
  Math.min(BOX, Math.max(0, Math.round(x / STEP) * STEP)),
  Math.min(BOX, Math.max(0, Math.round(y / STEP) * STEP)),
];
export const C_MAX = 5;
