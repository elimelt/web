// Off-policy evaluation on a bandit made from real data. Contexts are 899
// held-out images from scikit-learn's digits set, actions are the 10 labels,
// and an action earns reward 1 when it is the image's label. The logging
// policy is epsilon-greedy around a 4-feature "production" classifier; the
// target policy is a 16-feature "candidate" classifier, greedy. The
// classifiers' decisions and the reward model's features were recorded by
// bias-and-marketplace-effects-experiments/prep.py; everything else (the
// logs, the reward model and the five estimators) is computed here, and
// ope.py in the same directory is the independent numpy implementation the
// tests compare against. No DOM access.

export const K = 10;
export const LAMBDA = 1;
export const EPS_STEPS = [0, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
export const N_STEPS = [100, 200, 500, 1000, 2000, 5000];
export const REPS = 200;
export const DEFAULTS = { epsIndex: 3, nIndex: 3, seed: 1 };
/** The exploration rates the figure draws side by side, all at N_STEPS[DEFAULTS.nIndex] rows. */
export const SHOWN_EPS = [0, 3, 7];

export const NAMES = ["naive", "ips", "snips", "dm", "dr"] as const;
export type Name = (typeof NAMES)[number];

export interface Data {
  K: number;
  N: number;
  D: number;
  scale: number;
  label: string;
  prod: string;
  cand: string;
  feat: string;
}

export interface Problem {
  N: number;
  /** features per context, intercept last */
  D1: number;
  y: Uint8Array;
  prod: Uint8Array;
  cand: Uint8Array;
  phi: Float64Array;
  /** true value of the target policy: the candidate's accuracy */
  V: number;
  /** accuracy of the production model */
  accProd: number;
}

const digits = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) - 48);

function decodeBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function loadProblem(d: Data): Problem {
  const y = digits(d.label);
  const prod = digits(d.prod);
  const cand = digits(d.cand);
  const raw = new Int8Array(decodeBase64(d.feat).buffer);
  const D1 = d.D + 1;
  const phi = new Float64Array(d.N * D1);
  for (let i = 0; i < d.N; i++) {
    for (let j = 0; j < d.D; j++) phi[i * D1 + j] = raw[i * d.D + j] / d.scale;
    phi[i * D1 + d.D] = 1;
  }
  let hitC = 0;
  let hitP = 0;
  for (let i = 0; i < d.N; i++) {
    if (cand[i] === y[i]) hitC++;
    if (prod[i] === y[i]) hitP++;
  }
  return { N: d.N, D1, y, prod, cand, phi, V: hitC / d.N, accProd: hitP / d.N };
}

/** Value of the epsilon-greedy logging policy: (1 - eps) acc + eps / K. */
export const loggingValue = (P: Problem, eps: number): number => (1 - eps) * P.accProd + eps / K;

/** Logging propensity of action a in context i. */
export const propensity = (P: Problem, eps: number, i: number, a: number): number =>
  (1 - eps) * (a === P.prod[i] ? 1 : 0) + eps / K;

export interface Log {
  ctx: Int32Array;
  act: Uint8Array;
}

export function drawLog(P: Problem, eps: number, n: number, rand: () => number): Log {
  const ctx = new Int32Array(n);
  const act = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const i = Math.floor(rand() * P.N);
    ctx[t] = i;
    act[t] = rand() < eps ? Math.floor(rand() * K) : P.prod[i];
  }
  return { ctx, act };
}

/** Solves (G) x = b in place for a symmetric positive definite G (Cholesky). */
export function solveSpd(G: Float64Array, b: Float64Array, d: number): Float64Array {
  const L = new Float64Array(d * d);
  for (let i = 0; i < d; i++) {
    for (let j = 0; j <= i; j++) {
      let s = G[i * d + j];
      for (let k = 0; k < j; k++) s -= L[i * d + k] * L[j * d + k];
      L[i * d + j] = i === j ? Math.sqrt(s) : s / L[j * d + j];
    }
  }
  const z = new Float64Array(d);
  for (let i = 0; i < d; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= L[i * d + k] * z[k];
    z[i] = s / L[i * d + i];
  }
  const x = new Float64Array(d);
  for (let i = d - 1; i >= 0; i--) {
    let s = z[i];
    for (let k = i + 1; k < d; k++) s -= L[k * d + i] * x[k];
    x[i] = s / L[i * d + i];
  }
  return x;
}

export interface Estimates {
  naive: number;
  ips: number;
  /** NaN when no logged action matches the target (the weights sum to 0) */
  snips: number;
  dm: number;
  dr: number;
  neff: number;
  maxw: number;
}

/**
 * All five estimates of the target policy's value from one log. The reward
 * model is one ridge regression per action (intercept penalized too),
 * cross-fitted: row t is in fold t mod 2 and is predicted by the model
 * fitted on the other fold.
 */
export function estimate(P: Problem, eps: number, log: Log, lambda = LAMBDA): Estimates {
  const { D1, phi, y, cand } = P;
  const n = log.ctx.length;
  const G = [new Float64Array(K * D1 * D1), new Float64Array(K * D1 * D1)];
  const B = [new Float64Array(K * D1), new Float64Array(K * D1)];
  let sumR = 0;
  let sumWR = 0;
  let sumW = 0;
  let sumW2 = 0;
  let maxw = 0;
  const w = new Float64Array(n);
  const r = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    const i = log.ctx[t];
    const a = log.act[t];
    const rt = a === y[i] ? 1 : 0;
    const wt = a === cand[i] ? 1 / propensity(P, eps, i, a) : 0;
    r[t] = rt;
    w[t] = wt;
    sumR += rt;
    sumWR += wt * rt;
    sumW += wt;
    sumW2 += wt * wt;
    if (wt > maxw) maxw = wt;
    const g = G[t & 1];
    const bb = B[t & 1];
    const o = i * D1;
    const ga = a * D1 * D1;
    for (let j = 0; j < D1; j++) {
      const pj = phi[o + j];
      bb[a * D1 + j] += pj * rt;
      for (let k = 0; k <= j; k++) g[ga + j * D1 + k] += pj * phi[o + k];
    }
  }
  // fit beta[fold][action]
  const beta: Float64Array[][] = [[], []];
  for (let f = 0; f < 2; f++) {
    for (let a = 0; a < K; a++) {
      const M = new Float64Array(D1 * D1);
      const ga = a * D1 * D1;
      for (let j = 0; j < D1; j++) {
        for (let k = 0; k <= j; k++) {
          const v = G[f][ga + j * D1 + k];
          M[j * D1 + k] = v;
          M[k * D1 + j] = v;
        }
        M[j * D1 + j] += lambda;
      }
      beta[f][a] = solveSpd(M, B[f].subarray(a * D1, (a + 1) * D1), D1);
    }
  }
  const predict = (b: Float64Array, i: number) => {
    let s = 0;
    const o = i * D1;
    for (let j = 0; j < D1; j++) s += b[j] * phi[o + j];
    return s;
  };
  let dmSum = 0;
  let drSum = 0;
  for (let t = 0; t < n; t++) {
    const i = log.ctx[t];
    const bf = beta[1 - (t & 1)];
    const rPi = predict(bf[cand[i]], i);
    const rA = log.act[t] === cand[i] ? rPi : predict(bf[log.act[t]], i);
    dmSum += rPi;
    drSum += rPi + w[t] * (r[t] - rA);
  }
  return {
    naive: sumR / n,
    ips: sumWR / n,
    snips: sumW > 0 ? sumWR / sumW : NaN,
    dm: dmSum / n,
    dr: drSum / n,
    neff: sumW > 0 ? (sumW * sumW) / sumW2 : 0,
    maxw,
  };
}

export interface Stat {
  mean: number;
  bias: number;
  sd: number;
  rmse: number;
  undefined: number;
}

export interface Sim {
  eps: number;
  n: number;
  reps: number;
  V: number;
  Vlog: number;
  values: Record<Name, Float64Array>;
  stats: Record<Name, Stat>;
  /**
   * Per log, the rows whose logged action is the candidate's choice in a
   * context where the two classifiers disagree. Under epsilon-greedy logging
   * those rows were explored, and each carries weight K / eps.
   */
  support: Int32Array;
  neffMean: number;
  maxw: number;
}

export function stat(x: Float64Array, V: number): Stat {
  let m = 0;
  let c = 0;
  for (const v of x) if (Number.isFinite(v)) (m += v), c++;
  m /= c;
  let ss = 0;
  let se = 0;
  for (const v of x) if (Number.isFinite(v)) (ss += (v - m) ** 2), (se += (v - V) ** 2);
  // Population SD (divide by c), so that rmse^2 = bias^2 + sd^2 holds exactly.
  return { mean: m, bias: m - V, sd: Math.sqrt(ss / c), rmse: Math.sqrt(se / c), undefined: x.length - c };
}

/** Seed for a setting, so every (eps, n, seed) shows the same simulated logs. */
export const seedFor = (epsIndex: number, nIndex: number, seed: number) => (seed * 7919 + epsIndex * 131 + nIndex * 17 + 1) >>> 0;

/** Rows of a log where the logged action is the candidate's and the candidate disagrees with production. */
export function supportRows(P: Problem, log: Log): number {
  let c = 0;
  for (let t = 0; t < log.ctx.length; t++) {
    const i = log.ctx[t];
    if (log.act[t] === P.cand[i] && P.cand[i] !== P.prod[i]) c++;
  }
  return c;
}

/** Draws reps logs of n rows and evaluates every estimator on each. */
export function simulate(P: Problem, eps: number, n: number, reps: number, rand: () => number): Sim {
  const values = Object.fromEntries(NAMES.map((k) => [k, new Float64Array(reps)])) as Record<Name, Float64Array>;
  const support = new Int32Array(reps);
  let neff = 0;
  let maxw = 0;
  for (let r = 0; r < reps; r++) {
    const log = drawLog(P, eps, n, rand);
    const e = estimate(P, eps, log);
    for (const k of NAMES) values[k][r] = e[k];
    support[r] = supportRows(P, log);
    neff += e.neff;
    if (e.maxw > maxw) maxw = e.maxw;
  }
  const stats = Object.fromEntries(NAMES.map((name) => [name, stat(values[name], P.V)])) as Record<Name, Stat>;
  return { eps, n, reps, V: P.V, Vlog: loggingValue(P, eps), values, stats, support, neffMean: neff / Math.max(1, reps), maxw };
}
