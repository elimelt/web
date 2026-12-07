// Model for the tail-bound figure: the exact upper tail of the mean of n iid
// copies of a small discrete variable, and the Markov, Chebyshev, Chernoff and
// Hoeffding bounds on it, plus the normal approximation (not a bound).
//
// Every quantity is a natural logarithm so that tails far below the smallest
// double (about 1e-308) still compare correctly. The binomial tail is a
// log-space sum of the probability mass function; the tail of a sum of dice
// comes from convolving the probability mass function n times.

export type DistName = "coin" | "rare" | "die";

export interface Dist {
  name: DistName;
  label: string;
  /** Integer support values and their probabilities. */
  values: number[];
  probs: number[];
  a: number;
  b: number;
  mean: number;
  variance: number;
  /** Bernoulli parameter, if the variable is a Bernoulli. */
  p?: number;
}

function make(name: DistName, label: string, values: number[], probs: number[], p?: number): Dist {
  const mean = values.reduce((s, v, i) => s + v * probs[i], 0);
  const variance = values.reduce((s, v, i) => s + (v - mean) ** 2 * probs[i], 0);
  return { name, label, values, probs, a: Math.min(...values), b: Math.max(...values), mean, variance, p };
}

export const DISTS: Record<DistName, Dist> = {
  coin: make("coin", "fair coin", [0, 1], [0.5, 0.5], 0.5),
  rare: make("rare", "rare event, p = 0.05", [0, 1], [0.95, 0.05], 0.05),
  die: make("die", "die, 1 to 6", [1, 2, 3, 4, 5, 6], [1, 1, 1, 1, 1, 1].map((x) => x / 6)),
};

export const NS = [10, 20, 50, 100, 200, 500, 1000];

/** log(e^x + e^y) without overflow. */
export function logAdd(x: number, y: number): number {
  if (x === -Infinity) return y;
  if (y === -Infinity) return x;
  const m = Math.max(x, y);
  return m + Math.log1p(Math.exp(-Math.abs(x - y)));
}

let logFactCache: Float64Array = new Float64Array([0]);
/** ln(k!) for k = 0..n, by summing logarithms. */
export function logFactorials(n: number): Float64Array {
  if (logFactCache.length <= n) {
    const f = new Float64Array(n + 1);
    for (let k = 1; k <= n; k++) f[k] = f[k - 1] + Math.log(k);
    logFactCache = f;
  }
  return logFactCache;
}

/**
 * The exact distribution of S = X_1 + ... + X_n as natural-log upper tails:
 * logSf[j] = ln P(S >= lo + j) for j = 0..hi - lo.
 */
export interface SumTail {
  lo: number;
  hi: number;
  logSf: Float64Array;
}

export function exactTail(d: Dist, n: number): SumTail {
  const lo = n * d.a;
  const hi = n * d.b;
  const logSf = new Float64Array(hi - lo + 1);
  if (d.p !== undefined) {
    // Binomial(n, p): log pmf from log factorials, summed from the top down.
    const lf = logFactorials(n);
    const lp = Math.log(d.p);
    const lq = Math.log1p(-d.p);
    let acc = -Infinity;
    for (let k = n; k >= 0; k--) {
      acc = logAdd(acc, lf[n] - lf[k] - lf[n - k] + k * lp + (n - k) * lq);
      logSf[k] = acc;
    }
    logSf[0] = 0;
    return { lo, hi, logSf };
  }
  // General integer support: convolve the pmf n times in doubles, then sum
  // from the top. Entries below about 1e-308 underflow to zero and give -Infinity.
  const span = d.b - d.a;
  let pmf = new Float64Array([1]);
  for (let step = 0; step < n; step++) {
    const next = new Float64Array(pmf.length + span);
    for (let i = 0; i < pmf.length; i++) {
      const w = pmf[i];
      if (w === 0) continue;
      for (let v = 0; v < d.values.length; v++) next[i + d.values[v] - d.a] += w * d.probs[v];
    }
    pmf = next;
  }
  let acc = 0;
  for (let j = pmf.length - 1; j >= 0; j--) {
    acc += pmf[j];
    logSf[j] = Math.log(acc);
  }
  logSf[0] = 0;
  return { lo, hi, logSf };
}

/** ln P(mean - mu >= eps) from an exact SumTail. */
export function exactAt(d: Dist, n: number, t: SumTail, eps: number): number {
  const c = Math.ceil(n * (d.mean + eps) - 1e-9);
  if (c <= t.lo) return 0;
  if (c > t.hi) return -Infinity;
  return t.logSf[c - t.lo];
}

/** ln E[e^{sX}] for one variable. */
export function logMgf(d: Dist, s: number): number {
  let acc = -Infinity;
  for (let i = 0; i < d.values.length; i++) acc = logAdd(acc, Math.log(d.probs[i]) + s * d.values[i]);
  return acc;
}

/** Mean of the exponentially tilted variable, d/ds ln E[e^{sX}]. */
function tiltedMean(d: Dist, s: number): number {
  const l = logMgf(d, s);
  let m = 0;
  for (let i = 0; i < d.values.length; i++) m += d.values[i] * Math.exp(Math.log(d.probs[i]) + s * d.values[i] - l);
  return m;
}

/**
 * Chernoff: ln inf_{s >= 0} e^{-s n x} E[e^{sX}]^n for x = mu + eps, found by
 * solving tiltedMean(s) = x by bisection (the exponent is convex in s).
 */
export function chernoff(d: Dist, n: number, eps: number): number {
  const x = d.mean + eps;
  if (eps <= 0) return 0;
  if (x > d.b + 1e-12) return -Infinity;
  if (x >= d.b - 1e-12) return n * Math.log(d.probs[d.values.indexOf(d.b)]);
  let lo = 0;
  let hi = 1;
  while (tiltedMean(d, hi) < x) hi *= 2;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (tiltedMean(d, mid) < x) lo = mid;
    else hi = mid;
  }
  const s = (lo + hi) / 2;
  return Math.min(0, n * (logMgf(d, s) - s * x));
}

/** Markov on S >= 0: P(S >= n(mu + eps)) <= mu / (mu + eps). */
export function markov(d: Dist, eps: number): number {
  return Math.min(0, Math.log(d.mean / (d.mean + eps)));
}

/** Chebyshev: P(|mean - mu| >= eps) <= sigma^2 / (n eps^2). */
export function chebyshev(d: Dist, n: number, eps: number): number {
  return eps <= 0 ? 0 : Math.min(0, Math.log(d.variance / (n * eps * eps)));
}

/** One-sided Hoeffding: exp(-2 n eps^2 / (b - a)^2). */
export function hoeffding(d: Dist, n: number, eps: number): number {
  return Math.min(0, (-2 * n * eps * eps) / (d.b - d.a) ** 2);
}

/**
 * ln Q(z), the standard normal upper tail, from the Numerical Recipes erfc
 * approximation (fractional error below 1.2e-7 for all z), taken in logs so
 * it does not underflow.
 */
export function logNormalSf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * x);
  const poly =
    -x * x - 1.26551223 +
    t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))));
  const logErfc = Math.log(t) + poly; // ln erfc(x), x >= 0
  if (z >= 0) return logErfc - Math.LN2;
  return Math.log1p(-0.5 * Math.exp(logErfc));
}

/** Normal approximation (central limit theorem), not a bound: Q(eps sqrt(n) / sigma). */
export function normal(d: Dist, n: number, eps: number): number {
  return logNormalSf((eps * Math.sqrt(n)) / Math.sqrt(d.variance));
}

export type Curve = "exact" | "markov" | "chebyshev" | "chernoff" | "hoeffding" | "normal";

export interface Values {
  exact: number;
  markov: number;
  chebyshev: number;
  chernoff: number;
  hoeffding: number;
  normal: number;
}

export function valuesAt(d: Dist, n: number, t: SumTail, eps: number): Values {
  return {
    exact: exactAt(d, n, t, eps),
    markov: markov(d, eps),
    chebyshev: chebyshev(d, n, eps),
    chernoff: chernoff(d, n, eps),
    hoeffding: hoeffding(d, n, eps),
    normal: normal(d, n, eps),
  };
}

export const FLOOR = -30; // log10 of the lowest probability drawn

/**
 * The deviation range to draw: up to the largest possible deviation b - mu,
 * or, if the exact tail falls below 10^FLOOR before that, to the first lattice
 * point where it does. Also returns the lowest decade on the y axis.
 */
export function window(d: Dist, n: number, t: SumTail): { xmax: number; ymin: number } {
  const lastLog10 = t.logSf[t.hi - t.lo] / Math.LN10;
  if (lastLog10 > FLOOR) return { xmax: d.b - d.mean, ymin: Math.max(FLOOR, Math.floor(lastLog10 - 0.5)) };
  for (let j = Math.ceil(n * d.mean) - t.lo; j <= t.hi - t.lo; j++) {
    if (t.logSf[j] / Math.LN10 <= FLOOR) return { xmax: (t.lo + j) / n - d.mean, ymin: FLOOR };
  }
  return { xmax: d.b - d.mean, ymin: FLOOR };
}
