// The simplex method in dictionary form, in exact rational arithmetic.
//
// The LP is   max c·x  subject to  A x ≤ b,  x ≥ 0,  with b ≥ 0,
// so the slack basis (x = 0) is feasible and no Phase I is needed. Variables
// 0..n-1 are the decision variables x_1..x_n; n..n+m-1 are the slacks
// s_1..s_m, where s_i = b_i − a_i·x. A dictionary writes every basic variable
// and the objective z as affine functions of the nonbasic variables:
//
//   x_B(i) = beta_i + sum_j alpha[i][j] x_j,     z = zeta + sum_j d[j] x_j.
//
// Nothing here touches the DOM, so the build, the browser and the tests run
// the same code.

// ---------- exact rationals ----------

export interface Q {
  n: bigint;
  d: bigint;
}

const babs = (a: bigint): bigint => (a < 0n ? -a : a);
function gcd(a: bigint, b: bigint): bigint {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
export function q(n: number | bigint, d: number | bigint = 1): Q {
  // A non-integer number is taken exactly as the binary fraction it is.
  if (typeof n === "number" && !Number.isInteger(n)) {
    let k = 0;
    while (!Number.isInteger(n) && k < 60) {
      n *= 2;
      k++;
    }
    return q(BigInt(n), BigInt(d) * 2n ** BigInt(k));
  }
  let N = BigInt(n);
  let D = BigInt(d);
  if (D === 0n) throw new Error("zero denominator");
  if (D < 0n) {
    N = -N;
    D = -D;
  }
  const g = gcd(N, D) || 1n;
  return { n: N / g, d: D / g };
}
export const ZERO = q(0);
export const add = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
export const div = (a: Q, b: Q): Q => q(a.n * b.d, a.d * b.n);
export const neg = (a: Q): Q => ({ n: -a.n, d: a.d });
export const sign = (a: Q): number => (a.n > 0n ? 1 : a.n < 0n ? -1 : 0);
export const cmp = (a: Q, b: Q): number => sign(sub(a, b));
export const isZero = (a: Q): boolean => a.n === 0n;
export const toNumber = (a: Q): number => Number(a.n) / Number(a.d);

/** "3", "−3/2": a true minus sign, no spaces. */
export function fmtQ(a: Q): string {
  const s = a.d === 1n ? babs(a.n).toString() : `${babs(a.n)}/${a.d}`;
  return a.n < 0n ? `−${s}` : s;
}

// ---------- LPs and dictionaries ----------

export interface LP {
  /** Objective coefficients, length n. */
  c: number[];
  /** Constraint rows, m × n. */
  A: number[][];
  /** Right-hand sides, length m, all ≥ 0. */
  b: number[];
}

export interface Dict {
  /** basis[i] is the variable expressed by row i. */
  basis: number[];
  beta: Q[];
  /** alpha[i][j] for every variable j; zero when j is basic. */
  alpha: Q[][];
  zeta: Q;
  /** d[j] for every variable j; zero when j is basic. */
  d: Q[];
}

export type Rule = "dantzig" | "greatest" | "bland";
export const RULES: Rule[] = ["dantzig", "greatest", "bland"];
export const RULE_LABEL: Record<Rule, string> = {
  dantzig: "largest coefficient (Dantzig)",
  greatest: "largest increase in z",
  bland: "smallest index (Bland)",
};

export interface Step {
  dict: Dict;
  /** Variable that enters at this step, or null when the dictionary is final. */
  enter: number | null;
  /** Variable that leaves, or null (final, or unbounded). */
  leave: number | null;
  /** Row of the leaving variable. */
  row: number | null;
  /** Ratio-test bound of each row on the entering variable (null: no bound). */
  ratios: (Q | null)[];
  /** Value of x_1..x_n at this dictionary. */
  x: Q[];
}

export interface Run {
  lp: LP;
  rule: Rule;
  steps: Step[];
  status: "optimal" | "unbounded" | "limit";
  /** Dual values y_1..y_m at the last dictionary (−d of each slack). */
  y: Q[];
}

export const nVars = (lp: LP): number => lp.c.length + lp.b.length;

export function initial(lp: LP): Dict {
  const n = lp.c.length;
  const m = lp.b.length;
  if (lp.b.some((v) => v < 0)) throw new Error("b must be nonnegative");
  const N = n + m;
  const basis = Array.from({ length: m }, (_, i) => n + i);
  const beta = lp.b.map((v) => q(v));
  const alpha = lp.A.map((row) => {
    const r: Q[] = Array.from({ length: N }, () => ZERO);
    row.forEach((a, j) => (r[j] = q(-a)));
    return r;
  });
  const d: Q[] = Array.from({ length: N }, () => ZERO);
  lp.c.forEach((v, j) => (d[j] = q(v)));
  return { basis, beta, alpha, zeta: ZERO, d };
}

/** Bounds each row places on variable j when it increases from 0 (null: none). */
export function ratioBounds(D: Dict, j: number): (Q | null)[] {
  return D.alpha.map((row, i) => (sign(row[j]) < 0 ? div(D.beta[i], neg(row[j])) : null));
}

function minRow(D: Dict, ratios: (Q | null)[]): number | null {
  let best: number | null = null;
  ratios.forEach((r, i) => {
    if (r === null) return;
    if (best === null) best = i;
    else {
      const c = cmp(r, ratios[best]!);
      // Ties go to the basic variable with the smallest index (Bland's rule
      // requires this; the other rules use it too, so runs are reproducible).
      if (c < 0 || (c === 0 && D.basis[i] < D.basis[best])) best = i;
    }
  });
  return best;
}

/** The entering variable under a pivot rule, or null if the dictionary is optimal. */
export function choose(D: Dict, rule: Rule): number | null {
  let best: number | null = null;
  let bestScore: Q | null = null;
  let bestUnbounded = false;
  for (let j = 0; j < D.d.length; j++) {
    if (sign(D.d[j]) <= 0) continue;
    if (rule === "bland") return j;
    if (rule === "dantzig") {
      if (best === null || cmp(D.d[j], bestScore!) > 0) {
        best = j;
        bestScore = D.d[j];
      }
      continue;
    }
    // Largest increase: d_j times the step the ratio test allows. An unbounded
    // direction gives an unbounded increase and is taken at once.
    const r = minRow(D, ratioBounds(D, j));
    if (r === null) {
      if (!bestUnbounded) {
        best = j;
        bestUnbounded = true;
      }
      continue;
    }
    if (bestUnbounded) continue;
    const gain = mul(D.d[j], ratioBounds(D, j)[r]!);
    if (best === null || cmp(gain, bestScore!) > 0) {
      best = j;
      bestScore = gain;
    }
  }
  return best;
}

/** Pivot: variable e enters, the basic variable of row r leaves. */
export function pivot(D: Dict, e: number, r: number): Dict {
  const N = D.d.length;
  const l = D.basis[r];
  const piv = D.alpha[r][e]; // negative
  // Solve row r for x_e:  x_e = (x_l − beta_r − sum_{j≠e} alpha_rj x_j) / piv.
  const eBeta = div(neg(D.beta[r]), piv);
  const eRow: Q[] = Array.from({ length: N }, () => ZERO);
  for (let j = 0; j < N; j++) {
    if (j === e) continue;
    if (j === l) eRow[j] = div(q(1), piv);
    else if (!isZero(D.alpha[r][j])) eRow[j] = div(neg(D.alpha[r][j]), piv);
  }
  const substitute = (constant: Q, row: Q[]): [Q, Q[]] => {
    const k = row[e];
    const out = row.slice();
    out[e] = ZERO;
    if (isZero(k)) return [constant, out];
    for (let j = 0; j < N; j++) if (!isZero(eRow[j])) out[j] = add(out[j], mul(k, eRow[j]));
    return [add(constant, mul(k, eBeta)), out];
  };
  const basis = D.basis.slice();
  const beta = D.beta.slice();
  const alpha = D.alpha.map((row) => row.slice());
  for (let i = 0; i < basis.length; i++) {
    if (i === r) continue;
    [beta[i], alpha[i]] = substitute(D.beta[i], D.alpha[i]);
  }
  basis[r] = e;
  beta[r] = eBeta;
  alpha[r] = eRow;
  const [zeta, d] = substitute(D.zeta, D.d);
  return { basis, beta, alpha, zeta, d };
}

/** Values of x_1..x_n in the basic solution of a dictionary. */
export function point(D: Dict, n: number): Q[] {
  const x: Q[] = Array.from({ length: n }, () => ZERO);
  D.basis.forEach((v, i) => {
    if (v < n) x[v] = D.beta[i];
  });
  return x;
}

export function solve(lp: LP, rule: Rule, limit = 10000): Run {
  const n = lp.c.length;
  const m = lp.b.length;
  let D = initial(lp);
  const steps: Step[] = [];
  let status: Run["status"] = "limit";
  for (let k = 0; k <= limit; k++) {
    const enter = choose(D, rule);
    if (enter === null) {
      steps.push({ dict: D, enter: null, leave: null, row: null, ratios: Array(m).fill(null), x: point(D, n) });
      status = "optimal";
      break;
    }
    const ratios = ratioBounds(D, enter);
    const row = minRow(D, ratios);
    steps.push({ dict: D, enter, leave: row === null ? null : D.basis[row], row, ratios, x: point(D, n) });
    if (row === null) {
      status = "unbounded";
      break;
    }
    if (k === limit) break;
    D = pivot(D, enter, row);
  }
  const last = steps[steps.length - 1].dict;
  const y = Array.from({ length: m }, (_, i) => neg(last.d[n + i]));
  return { lp, rule, steps, status, y };
}

/** Number of pivots a run performed. */
export const pivots = (run: Run): number => (run.status === "optimal" ? run.steps.length - 1 : run.steps.length - 1);

/** Klee–Minty cube in dimension k: max sum 2^{k-j} x_j, s.t. 2 sum_{j<i} 2^{i-j} x_j + x_i ≤ 5^i. */
export function kleeMinty(k: number): LP {
  const c = Array.from({ length: k }, (_, j) => 2 ** (k - 1 - j));
  const A = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => (j < i ? 2 ** (i - j + 1) : j === i ? 1 : 0)));
  const b = Array.from({ length: k }, (_, i) => 5 ** (i + 1));
  return { c, A, b };
}

// ---------- names ----------

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const subscript = (k: number): string => String(k).split("").map((ch) => SUB[Number(ch)]).join("");
export function varName(j: number, n: number): string {
  return j < n ? `x${subscript(j + 1)}` : `s${subscript(j - n + 1)}`;
}

// ---------- 2-D geometry for the figure ----------

export type P2 = [number, number];

/**
 * The feasible polygon of a 2-variable LP, clipped to a box, by successive
 * half-plane clipping (Sutherland–Hodgman) in floating point. It is only
 * drawn; the simplex itself is exact.
 */
export function polygon(lp: LP, box: [number, number, number, number]): P2[] {
  const [x0, y0, x1, y1] = box;
  let poly: P2[] = [
    [Math.max(0, x0), Math.max(0, y0)],
    [x1, Math.max(0, y0)],
    [x1, y1],
    [Math.max(0, x0), y1],
  ];
  for (let i = 0; i < lp.b.length; i++) {
    const [a, b] = lp.A[i];
    const rhs = lp.b[i];
    const f = (p: P2) => a * p[0] + b * p[1] - rhs;
    const out: P2[] = [];
    for (let k = 0; k < poly.length; k++) {
      const P = poly[k];
      const R = poly[(k + 1) % poly.length];
      const fp = f(P);
      const fr = f(R);
      if (fp <= 1e-12) out.push(P);
      if ((fp < -1e-12 && fr > 1e-12) || (fp > 1e-12 && fr < -1e-12)) {
        const t = fp / (fp - fr);
        out.push([P[0] + t * (R[0] - P[0]), P[1] + t * (R[1] - P[1])]);
      }
    }
    poly = out;
    if (!poly.length) break;
  }
  return poly;
}

/**
 * Outward normals of the constraints that define the vertex of a dictionary:
 * one for each nonbasic variable (x_j = 0 has normal −e_j; s_i = 0 has a_i).
 * The objective satisfies c = sum_j (−d_j) · normal_j, so the dictionary is
 * optimal exactly when every weight −d_j is nonnegative.
 */
export function normalCone(lp: LP, D: Dict): { j: number; normal: number[]; weight: Q }[] {
  const n = lp.c.length;
  const out: { j: number; normal: number[]; weight: Q }[] = [];
  const basic = new Set(D.basis);
  for (let j = 0; j < nVars(lp); j++) {
    if (basic.has(j)) continue;
    const normal = j < n ? lp.c.map((_, k) => (k === j ? -1 : 0)) : lp.A[j - n].slice();
    out.push({ j, normal, weight: neg(D.d[j]) });
  }
  return out;
}

// ---------- the figure's presets and objective directions ----------

export interface Preset {
  lp: LP;
  rule: Rule;
  /** View box [x0, y0, x1, y1] in LP coordinates. */
  box: [number, number, number, number];
}

export const presets: Record<string, Preset> = {
  production: {
    lp: { c: [3, 2], A: [[2, 1], [1, 2], [0, 1]], b: [8, 7, 3] },
    rule: "dantzig",
    box: [-1, -1, 5, 4.4],
  },
  "klee-minty": {
    lp: kleeMinty(2),
    rule: "dantzig",
    box: [-1.4, -7, 7, 27],
  },
  degenerate: {
    lp: { c: [2, 3], A: [[1, 1], [1, 3], [1, 0]], b: [4, 6, 3] },
    rule: "bland",
    box: [-1, -0.85, 5, 3.2],
  },
};

export function startPreset(key: unknown): string {
  return typeof key === "string" && key in presets ? key : "production";
}

/** Primitive integer directions with entries in [−3, 3], by angle from +x. */
export const DIRECTIONS: P2[] = (() => {
  const g = (a: number, b: number): number => (b ? g(b, a % b) : Math.abs(a));
  const out: P2[] = [];
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if ((a || b) && g(Math.abs(a), Math.abs(b)) === 1) out.push([a, b]);
  const ang = (p: P2) => (Math.atan2(p[1], p[0]) + 2 * Math.PI) % (2 * Math.PI);
  return out.sort((p, r) => ang(p) - ang(r));
})();

/** Index of the direction closest in angle to (cx, cy). */
export function nearestDirection(cx: number, cy: number): number {
  const t = Math.atan2(cy, cx);
  let best = 0;
  let bestGap = Infinity;
  DIRECTIONS.forEach(([a, b], i) => {
    let gap = Math.abs(Math.atan2(b, a) - t);
    gap = Math.min(gap, 2 * Math.PI - gap);
    if (gap < bestGap - 1e-12) {
      best = i;
      bestGap = gap;
    }
  });
  return best;
}
