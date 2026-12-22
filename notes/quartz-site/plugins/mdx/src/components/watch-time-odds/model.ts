// The watch-time odds figure's model: YouTube's watch-time-weighted logistic
// regression (Covington, Adams and Sargin 2016, section 4.2) fitted to two
// videos' impression logs. Each impression is a row; a clicked row has label 1
// and weight equal to its watch time, an unclicked row label 0 and weight 1.
// The model has one indicator feature per video, so its learned odds for a
// video are e^(beta_v). The fit runs Newton's method on the weighted
// log-likelihood; the tests check it against the closed form sum(T) / (N - k).

export const IMPRESSIONS = 20;
export const T_MAX = 600;
export const T_STEP = 10;
export const T_DEFAULT = 60;

/** One impression: null when not clicked, else the watch time in seconds (at least 1). */
export type Impression = number | null;

export interface Stats {
  n: number;
  k: number;
  /** Total watch time of the clicked impressions. */
  sumT: number;
  /** Click-through rate P = k / N. */
  ctr: number;
  /** Expected watch time per impression, E[T] = sum(T) / N. */
  et: number;
  /** The note's approximation E[T](1 + P). */
  approx: number;
  /** The exact odds sum(T) / (N - k); Infinity when every impression is clicked. */
  closed: number;
}

export function stats(log: Impression[]): Stats {
  const n = log.length;
  let k = 0;
  let sumT = 0;
  for (const t of log) {
    if (t !== null) {
      k += 1;
      sumT += t;
    }
  }
  const ctr = n ? k / n : 0;
  const et = n ? sumT / n : 0;
  return { n, k, sumT, ctr, et, approx: et * (1 + ctr), closed: k === n ? Infinity : sumT / (n - k) };
}

export interface Fit {
  /** Learned odds e^beta per video: 0 with no clicks, Infinity with no unclicked impressions. */
  odds: number[];
  beta: number[];
  iterations: number;
  converged: boolean;
}

const sigmoid = (z: number): number => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

/** Solves A x = b for a small dense system by Gaussian elimination with partial pivoting. */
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
 * Weighted logistic regression by Newton's method: maximizes
 * sum_i w_i [y_i log s(x_i.b) + (1 - y_i) log(1 - s(x_i.b))].
 * Halves a step that lowers the likelihood, so it converges from b = 0.
 */
export function newton(X: number[][], y: number[], w: number[], tol = 1e-12, maxIter = 100): { beta: number[]; iterations: number; converged: boolean } {
  const p = X[0]?.length ?? 0;
  let beta = new Array(p).fill(0);
  const ll = (b: number[]) => {
    let s = 0;
    for (let i = 0; i < X.length; i++) {
      const z = X[i].reduce((acc, x, j) => acc + x * b[j], 0);
      // log s(z) = -log(1 + e^-z), computed stably
      const logp = -Math.log1p(Math.exp(-Math.abs(z))) + Math.min(0, z);
      const logq = -Math.log1p(Math.exp(-Math.abs(z))) + Math.min(0, -z);
      s += w[i] * (y[i] * logp + (1 - y[i]) * logq);
    }
    return s;
  };
  let current = ll(beta);
  for (let it = 1; it <= maxIter; it++) {
    const g = new Array(p).fill(0);
    const H = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let i = 0; i < X.length; i++) {
      const z = X[i].reduce((acc, x, j) => acc + x * beta[j], 0);
      const mu = sigmoid(z);
      for (let a = 0; a < p; a++) {
        g[a] += w[i] * (y[i] - mu) * X[i][a];
        for (let b = 0; b < p; b++) H[a][b] += w[i] * mu * (1 - mu) * X[i][a] * X[i][b];
      }
    }
    const step = solve(H, g);
    let t = 1;
    let next = beta.map((b, j) => b + step[j]);
    let value = ll(next);
    // Halve only a step that clearly lowers the likelihood; near the optimum
    // the change is below rounding and a full step is taken.
    while (value < current - 1e-12 * Math.abs(current) && t > 1e-8) {
      t /= 2;
      next = beta.map((b, j) => b + t * step[j]);
      value = ll(next);
    }
    beta = next;
    current = value;
    if (t === 1 && Math.max(...step.map(Math.abs)) < tol) return { beta, iterations: it, converged: true };
  }
  return { beta, iterations: maxIter, converged: false };
}

/**
 * Fits the model to several videos' logs at once: one row per impression, one
 * indicator column per video. A video with no clicks, or with every impression
 * clicked, has its maximum-likelihood coefficient at minus or plus infinity;
 * it is left out of Newton's method and given odds 0 or Infinity.
 */
export function fit(logs: Impression[][]): Fit {
  const finite = logs.map((log) => {
    const s = stats(log);
    return s.sumT > 0 && s.k < s.n;
  });
  const cols = logs.map((_, v) => v).filter((v) => finite[v]);
  const X: number[][] = [];
  const y: number[] = [];
  const w: number[] = [];
  logs.forEach((log, v) => {
    if (!finite[v]) return;
    for (const t of log) {
      X.push(cols.map((c) => (c === v ? 1 : 0)));
      y.push(t === null ? 0 : 1);
      w.push(t === null ? 1 : t);
    }
  });
  const run = cols.length ? newton(X, y, w) : { beta: [], iterations: 0, converged: true };
  const beta = logs.map((log, v) => {
    const c = cols.indexOf(v);
    if (c >= 0) return run.beta[c];
    return stats(log).sumT > 0 ? Infinity : -Infinity;
  });
  return { beta, odds: beta.map((b) => Math.exp(b)), iterations: run.iterations, converged: run.converged };
}

/** Videos ordered best first by a score; ties keep the original order. */
export function rank(scores: number[]): number[] {
  return scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s || a.i - b.i).map((e) => e.i);
}

// ---- Editing, shared by the pointer and keyboard handlers.

export const clampT = (t: number): number => Math.min(T_MAX, Math.max(1, Math.round(t)));

export function toggle(log: Impression[], i: number): Impression[] {
  return log.map((t, j) => (j === i ? (t === null ? T_DEFAULT : null) : t));
}

export function setTime(log: Impression[], i: number, t: number): Impression[] {
  return log.map((old, j) => (j === i ? clampT(t) : old));
}

/**
 * The opening logs. Video A is the note's example scaled to 20 impressions:
 * a 5% click-through rate and 200 s per click. Video B is clicked three times
 * as often but watched for 20 s per click.
 */
export function opening(): Impression[][] {
  const a: Impression[] = new Array(IMPRESSIONS).fill(null);
  a[6] = 200;
  const b: Impression[] = new Array(IMPRESSIONS).fill(null);
  b[2] = 20;
  b[9] = 20;
  b[15] = 20;
  return [a, b];
}
