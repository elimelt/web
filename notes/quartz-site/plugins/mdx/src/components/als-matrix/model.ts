// The ALS figure's model: regularized matrix factorization with k = 2 fitted
// by alternating least squares on a small rating matrix. A zero cell is
// unobserved. With biases the score is mu + b_u + b_i + x_u.y_i, mu the mean
// observed rating; without, it is x_u.y_i. Each half-step solves, for every
// user (or item) in turn, the ridge regression of that row's observed ratings
// on the other side's current vectors, which is the exact minimizer of the
// objective over that block, so the objective never increases.

export const K = 2;

export interface Params {
  lambda: number;
  biases: boolean;
}

export interface Factors {
  X: number[][];
  Y: number[][];
  bu: number[];
  bi: number[];
  mu: number;
}

/** A fixed starting point, the same in the figure, the tests and the NumPy reference. */
export function init(nu: number, ni: number): Factors {
  return {
    X: Array.from({ length: nu }, (_, u) => Array.from({ length: K }, (_, f) => (((u * 3 + f * 5) % 7) - 3) / 10)),
    Y: Array.from({ length: ni }, (_, i) => Array.from({ length: K }, (_, f) => (((i * 5 + f * 3) % 9) - 4) / 10)),
    bu: new Array(nu).fill(0),
    bi: new Array(ni).fill(0),
    mu: 0,
  };
}

export function meanRating(R: number[][]): number {
  let s = 0;
  let n = 0;
  for (const row of R) for (const r of row) if (r > 0) {
    s += r;
    n += 1;
  }
  return n ? s / n : 0;
}

/** Solves the symmetric positive-definite system A x = b (Gaussian elimination; A is at most 3 by 3). */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let j = r + 1; j < n; j++) s -= M[r][j] * x[j];
    x[r] = s / M[r][r];
  }
  return x;
}

/**
 * The ridge solution for one row a: minimizes
 * sum_j (r_aj - mu - b_j - [b_a] - v_a.w_j)^2 + lambda (|v_a|^2 + [b_a^2])
 * over the observed j, with b_a present only with biases.
 */
export function ridgeRow(ratings: number[], others: number[][], otherBias: number[], mu: number, p: Params): { v: number[]; b: number } {
  const d = p.biases ? K + 1 : K;
  const A = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j ? p.lambda : 0)));
  const rhs = new Array(d).fill(0);
  ratings.forEach((r, j) => {
    if (r <= 0) return;
    const z = p.biases ? [1, ...others[j]] : others[j];
    const t = r - (p.biases ? mu + otherBias[j] : 0);
    for (let a = 0; a < d; a++) {
      rhs[a] += z[a] * t;
      for (let b = 0; b < d; b++) A[a][b] += z[a] * z[b];
    }
  });
  const theta = solve(A, rhs);
  return p.biases ? { b: theta[0], v: theta.slice(1) } : { b: 0, v: theta };
}

const transpose = (R: number[][]): number[][] => (R.length ? R[0].map((_, j) => R.map((row) => row[j])) : []);

/** Updates every user vector (and bias) with the items fixed. */
export function userStep(R: number[][], F: Factors, p: Params): Factors {
  const rows = R.map((row) => ridgeRow(row, F.Y, F.bi, F.mu, p));
  return { ...F, X: rows.map((r) => r.v), bu: rows.map((r) => r.b) };
}

/** Updates every item vector (and bias) with the users fixed. */
export function itemStep(R: number[][], F: Factors, p: Params): Factors {
  const rows = transpose(R).map((col) => ridgeRow(col, F.X, F.bu, F.mu, p));
  return { ...F, Y: rows.map((r) => r.v), bi: rows.map((r) => r.b) };
}

const dot = (a: number[], b: number[]): number => a.reduce((s, x, i) => s + x * b[i], 0);

export function predict(F: Factors, p: Params, u: number, i: number): number {
  return (p.biases ? F.mu + F.bu[u] + F.bi[i] : 0) + dot(F.X[u], F.Y[i]);
}

export function predictions(F: Factors, p: Params): number[][] {
  return F.X.map((_, u) => F.Y.map((_, i) => predict(F, p, u, i)));
}

export function objective(R: number[][], F: Factors, p: Params): number {
  let s = 0;
  R.forEach((row, u) =>
    row.forEach((r, i) => {
      if (r > 0) s += (r - predict(F, p, u, i)) ** 2;
    }),
  );
  const sq = (v: number[]) => dot(v, v);
  let reg = F.X.reduce((a, v) => a + sq(v), 0) + F.Y.reduce((a, v) => a + sq(v), 0);
  if (p.biases) reg += sq(F.bu) + sq(F.bi);
  return s + p.lambda * reg;
}

export function rmse(R: number[][], F: Factors, p: Params): number {
  let s = 0;
  let n = 0;
  R.forEach((row, u) =>
    row.forEach((r, i) => {
      if (r > 0) {
        s += (r - predict(F, p, u, i)) ** 2;
        n += 1;
      }
    }),
  );
  return n ? Math.sqrt(s / n) : 0;
}

export interface FitResult {
  F: Factors;
  sweeps: number;
  objective: number;
}

/**
 * Alternates user and item steps from `start` (the fixed initialization when
 * omitted) until a sweep lowers the objective by less than tol, relatively.
 * The figure refits from the previous solution after each edit, so the
 * vectors move from where they were instead of jumping to another of the
 * rotationally equivalent solutions.
 */
export function fit(R: number[][], p: Params, start?: Factors, maxSweeps = 3000, tol = 1e-13): FitResult {
  let F: Factors = { ...(start ?? init(R.length, R[0]?.length ?? 0)), mu: p.biases ? meanRating(R) : 0 };
  if (!p.biases) F = { ...F, bu: F.bu.map(() => 0), bi: F.bi.map(() => 0) };
  let prev = Infinity;
  for (let s = 1; s <= maxSweeps; s++) {
    F = itemStep(R, userStep(R, F, p), p);
    const obj = objective(R, F, p);
    if (prev - obj <= tol * Math.max(1, obj)) return { F, sweeps: s, objective: obj };
    prev = obj;
  }
  return { F, sweeps: maxSweeps, objective: prev };
}

export const DEFAULT_PARAMS: Params = { lambda: 2, biases: true };
export const MOVED = 0.25;
