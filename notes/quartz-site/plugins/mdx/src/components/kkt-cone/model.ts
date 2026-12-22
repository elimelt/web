// The KKT cone's model: a convex quadratic objective in two variables,
// f0(x) = 1/2 (x - c)^T Q (x - c), with two linear inequality constraints
// g_i(x) = a_i^T x - b_i <= 0. For a candidate point x it evaluates the four
// KKT conditions with multipliers fitted by nonnegative least squares, and it
// finds the true optimum with Hildreth's dual coordinate ascent, a method
// unrelated to the active-set enumeration the tests use as a reference.
// Nothing here touches the DOM.

export type Vec = [number, number];
/** Symmetric 2 x 2 matrix [[q11, q12], [q12, q22]]. */
export type Sym = [number, number, number];

export interface Constraint {
  a: Vec;
  b: number;
}

export interface Problem {
  q: Sym;
  c: Vec;
  cons: Constraint[];
}

export const DEFAULT: Problem = {
  q: [1.6, 0.5, 1],
  c: [3.2, 2.5],
  cons: [
    { a: [1, 2], b: 4 },
    { a: [2, -1], b: 3 },
  ],
};

/** Tolerances for a condition to count as met: gradient units, constraint units, and their product. */
export const TOL = { stat: 0.04, feas: 1e-6, slack: 0.02, active: 1e-6 };

const dot = (u: Vec, v: Vec): number => u[0] * v[0] + u[1] * v[1];
const mulQ = (q: Sym, v: Vec): Vec => [q[0] * v[0] + q[1] * v[1], q[1] * v[0] + q[2] * v[1]];

export const f0 = (p: Problem, x: Vec): number => {
  const d: Vec = [x[0] - p.c[0], x[1] - p.c[1]];
  return 0.5 * dot(d, mulQ(p.q, d));
};
export const grad = (p: Problem, x: Vec): Vec => mulQ(p.q, [x[0] - p.c[0], x[1] - p.c[1]]);
export const gval = (k: Constraint, x: Vec): number => dot(k.a, x) - k.b;

/**
 * Nonnegative least squares in the plane: minimize |t - sum_i lambda_i v_i|
 * over lambda >= 0. With at most two vectors it is exact to try every support
 * and keep the best one whose coefficients are nonnegative.
 */
export function nnls(vs: Vec[], t: Vec): { lambda: number[]; residual: number } {
  const n = vs.length;
  let best = { lambda: new Array<number>(n).fill(0), residual: Math.hypot(t[0], t[1]) };
  const consider = (lambda: number[]) => {
    if (lambda.some((l) => !(l >= 0))) return;
    const r: Vec = [t[0], t[1]];
    lambda.forEach((l, i) => {
      r[0] -= l * vs[i][0];
      r[1] -= l * vs[i][1];
    });
    const res = Math.hypot(r[0], r[1]);
    if (res < best.residual - 1e-15) best = { lambda, residual: res };
  };
  for (let i = 0; i < n; i++) {
    const vv = dot(vs[i], vs[i]);
    if (vv > 0) consider(vs.map((_, j) => (j === i ? dot(vs[i], t) / vv : 0)));
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const det = vs[i][0] * vs[j][1] - vs[i][1] * vs[j][0];
      if (Math.abs(det) < 1e-12) continue;
      const li = (t[0] * vs[j][1] - t[1] * vs[j][0]) / det;
      const lj = (vs[i][0] * t[1] - vs[i][1] * t[0]) / det;
      consider(vs.map((_, k) => (k === i ? li : k === j ? lj : 0)));
    }
  return best;
}

export interface Kkt {
  g: number[];
  active: boolean[];
  lambda: number[];
  /** |grad f0 + sum lambda_i grad g_i| at the fitted multipliers. */
  residual: number;
  /** lambda_i g_i(x). */
  slack: number[];
  ok: { primal: boolean; dual: boolean; slack: boolean; stationary: boolean };
  all: boolean;
}

/** The four KKT conditions at x, with multipliers fitted by NNLS to -grad f0 over every constraint gradient. */
export function kkt(p: Problem, x: Vec): Kkt {
  const g = p.cons.map((k) => gval(k, x));
  const gr = grad(p, x);
  const { lambda, residual } = nnls(
    p.cons.map((k) => k.a),
    [-gr[0], -gr[1]],
  );
  const slack = lambda.map((l, i) => l * g[i]);
  const ok = {
    primal: g.every((v) => v <= TOL.feas),
    dual: lambda.every((l) => l >= 0),
    slack: slack.every((s) => Math.abs(s) <= TOL.slack),
    stationary: residual <= TOL.stat,
  };
  return {
    g,
    active: g.map((v) => Math.abs(v) <= TOL.active),
    lambda,
    residual,
    slack,
    ok,
    all: ok.primal && ok.dual && ok.slack && ok.stationary,
  };
}

/**
 * The optimum by Hildreth's method: coordinate ascent on the dual of
 * min 1/2 x^T Q x - (Qc)^T x subject to A x <= b, whose variables are the
 * multipliers themselves. Returns x* and lambda*.
 */
export function optimum(p: Problem, sweeps = 20000): { x: Vec; lambda: number[] } {
  const det = p.q[0] * p.q[2] - p.q[1] * p.q[1];
  const qinv: Sym = [p.q[2] / det, -p.q[1] / det, p.q[0] / det];
  const m = p.cons.length;
  // Dual: maximize -1/2 l^T H l - d^T l, with H = A Q^-1 A^T and d = b - A c.
  const h = p.cons.map((ki) => p.cons.map((kj) => dot(ki.a, mulQ(qinv, kj.a))));
  const d = p.cons.map((k) => k.b - dot(k.a, p.c));
  const lambda = new Array<number>(m).fill(0);
  for (let s = 0; s < sweeps; s++) {
    let change = 0;
    for (let i = 0; i < m; i++) {
      let w = d[i];
      for (let j = 0; j < m; j++) if (j !== i) w += h[i][j] * lambda[j];
      const next = Math.max(0, -w / h[i][i]);
      change = Math.max(change, Math.abs(next - lambda[i]));
      lambda[i] = next;
    }
    if (change < 1e-15) break;
  }
  // x = c - Q^-1 A^T lambda.
  const at: Vec = [0, 0];
  p.cons.forEach((k, i) => {
    at[0] += lambda[i] * k.a[0];
    at[1] += lambda[i] * k.a[1];
  });
  const shift = mulQ(qinv, at);
  return { x: [p.c[0] - shift[0], p.c[1] - shift[1]], lambda };
}

/** Where the two constraint lines cross, if they do. */
export function corner(p: Problem): Vec | null {
  const [k1, k2] = p.cons;
  const det = k1.a[0] * k2.a[1] - k1.a[1] * k2.a[0];
  if (Math.abs(det) < 1e-12) return null;
  return [(k1.b * k2.a[1] - k1.a[1] * k2.b) / det, (k1.a[0] * k2.b - k1.b * k2.a[0]) / det];
}

/** Orthogonal projection of x onto the line a^T x = b. */
export function ontoLine(k: Constraint, x: Vec): Vec {
  const t = gval(k, x) / dot(k.a, k.a);
  return [x[0] - t * k.a[0], x[1] - t * k.a[1]];
}

/**
 * Snaps a raw position onto the corner or a constraint line when it lies
 * within `reach` (in the same units as x), so that a dragged point can make a
 * constraint exactly active.
 */
export function snap(p: Problem, x: Vec, reach: number, cornerReach = reach * 1.3): Vec {
  const cr = corner(p);
  if (cr && Math.hypot(x[0] - cr[0], x[1] - cr[1]) <= cornerReach) return cr;
  let best: Vec = x;
  let bestD = reach;
  for (const k of p.cons) {
    const dist = Math.abs(gval(k, x)) / Math.hypot(k.a[0], k.a[1]);
    if (dist <= bestD) {
      best = ontoLine(k, x);
      bestD = dist;
    }
  }
  return best;
}

/** The two eigenvalues and the angle of the first eigenvector of Q, for drawing contours. */
export function eig(q: Sym): { l1: number; l2: number; angle: number } {
  const tr = q[0] + q[2];
  const disc = Math.sqrt(((q[0] - q[2]) / 2) ** 2 + q[1] * q[1]);
  const l1 = tr / 2 + disc;
  const l2 = tr / 2 - disc;
  const angle = 0.5 * Math.atan2(2 * q[1], q[0] - q[2]);
  return { l1, l2, angle };
}
