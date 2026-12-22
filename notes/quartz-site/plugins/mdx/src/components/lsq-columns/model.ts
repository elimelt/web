// The least-squares columns figure's model. The reader shapes a 3 x 2
// least-squares problem: two columns a1, a2 in a plane (the column space) and
// a right-hand side b = (a1 + a2)/2 + h n, where n is the plane's normal, so
// the exact projection is p = (a1 + a2)/2 and tan(theta) = |h| / |p|. The
// plane is turned by a fixed rotation before the numbers are stored, so no
// entry is zero and rounding reaches every coordinate.
//
// The stored doubles are then solved three ways in double precision (normal
// equations with Cholesky, Householder QR, one-sided Jacobi SVD with numpy's
// cutoff) and compared with the exact solution of the same stored problem,
// computed in rational arithmetic with BigInt. Nothing here touches the DOM.

export const EPS = 2 ** -52;
/** Unit roundoff: a relative error this small counts as no digits lost. */
export const UNIT = 2 ** -53;

export type Vec3 = [number, number, number];

export interface Shape {
  /** Directions (radians) of the two columns within the plane. */
  t1: number;
  t2: number;
  /** Lengths of the two columns. */
  l1: number;
  l2: number;
  /** Height of b above the plane. */
  h: number;
}

export const DEFAULT: Shape = { t1: 0.1, t2: 0.1 + (40 * Math.PI) / 180, l1: 1.2, l2: 0.9, h: 0 };
export const LEN = { min: 0.3, max: 1.3 };

/** A fixed rotation taking plane coordinates (u, v, w) to the stored coordinates. */
const ROT: number[] = (() => {
  // Rotation by Euler angles chosen so every entry is far from 0 and 1.
  const [a, b, c] = [0.7, 1.1, -0.4];
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [
    ca * cb, ca * sb * sc - sa * cc, ca * sb * cc + sa * sc,
    sa * cb, sa * sb * sc + ca * cc, sa * sb * cc - ca * sc,
    -sb, cb * sc, cb * cc,
  ];
})();

const rot = (v: Vec3): Vec3 => [
  ROT[0] * v[0] + ROT[1] * v[1] + ROT[2] * v[2],
  ROT[3] * v[0] + ROT[4] * v[1] + ROT[5] * v[2],
  ROT[6] * v[0] + ROT[7] * v[1] + ROT[8] * v[2],
];

/** The columns and b in plane coordinates (w = 0 is the column space). */
export function planeVectors(s: Shape): { a1: Vec3; a2: Vec3; p: Vec3; b: Vec3 } {
  const a1: Vec3 = [s.l1 * Math.cos(s.t1), s.l1 * Math.sin(s.t1), 0];
  const a2: Vec3 = [s.l2 * Math.cos(s.t2), s.l2 * Math.sin(s.t2), 0];
  const p: Vec3 = [(a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2, 0];
  return { a1, a2, p, b: [p[0], p[1], s.h] };
}

export interface Problem {
  /** Row-major m x n. */
  a: Float64Array;
  b: Float64Array;
  m: number;
  n: number;
}

/** The stored problem: rotated columns and right-hand side, rounded to doubles. */
export function problem(s: Shape): Problem {
  const { a1, a2, b } = planeVectors(s);
  const c1 = rot(a1);
  const c2 = rot(a2);
  const bb = rot(b);
  return { a: Float64Array.from([c1[0], c2[0], c1[1], c2[1], c1[2], c2[2]]), b: Float64Array.from(bb), m: 3, n: 2 };
}

/** Angle between the columns, in radians, in [0, pi/2] as lines... kept as the signed gap t2 - t1 folded to [0, pi]. */
export const gap = (s: Shape): number => Math.abs(Math.atan2(Math.sin(s.t2 - s.t1), Math.cos(s.t2 - s.t1)));

/** kappa of [a1 a2] from the 2 x 2 Gram matrix, in closed form. */
export function kappaOf(s: Shape): number {
  const T = s.l1 ** 2 + s.l2 ** 2;
  const D = (s.l1 * s.l2 * Math.sin(gap(s))) ** 2;
  // sigma_max^2 / sigma_min^2 = (T + sqrt(T^2 - 4D)) / (T - sqrt(T^2 - 4D)); the second form avoids cancellation.
  const root = Math.sqrt(Math.max(0, T * T - 4 * D));
  const big = (T + root) / 2;
  const small = D / big;
  return Math.sqrt(big / small);
}

/** The gap angle that gives a target kappa with the current lengths (smallest kappa at 90 degrees). */
export function gapFor(s: Shape, kappa: number): number {
  const T = s.l1 ** 2 + s.l2 ** 2;
  const sinv = (T * kappa) / ((1 + kappa * kappa) * s.l1 * s.l2);
  return Math.asin(Math.min(1, sinv));
}

/** tan(theta) = |r| / |A x_hat| for the exact geometry. */
export function tanOf(s: Shape): number {
  const { p } = planeVectors(s);
  return Math.abs(s.h) / Math.hypot(p[0], p[1]);
}

/** eta = |A| |x| / |A x| at x = (1/2, 1/2). */
export function etaOf(s: Shape): number {
  const T = s.l1 ** 2 + s.l2 ** 2;
  const D = (s.l1 * s.l2 * Math.sin(gap(s))) ** 2;
  const sigma1 = Math.sqrt((T + Math.sqrt(Math.max(0, T * T - 4 * D))) / 2);
  const { p } = planeVectors(s);
  return (sigma1 * Math.SQRT1_2) / Math.hypot(p[0], p[1]);
}

// ---------------------------------------------------------------------------
// Solvers in double precision (the same algorithms LAPACK's drivers use, in
// their textbook form).

/** Normal equations by Cholesky; null when A^T A is not numerically positive definite. */
export function solveNormal({ a, b, m, n }: Problem): Float64Array | null {
  const g = new Float64Array(n * n);
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = 0;
      for (let k = 0; k < m; k++) s += a[k * n + i] * a[k * n + j];
      g[i * n + j] = s;
    }
    let s = 0;
    for (let k = 0; k < m; k++) s += a[k * n + i] * b[k];
    d[i] = s;
  }
  for (let j = 0; j < n; j++) {
    let s = g[j * n + j];
    for (let k = 0; k < j; k++) s -= g[j * n + k] ** 2;
    if (!(s > 0)) return null;
    const ljj = Math.sqrt(s);
    g[j * n + j] = ljj;
    for (let i = j + 1; i < n; i++) {
      let t = g[i * n + j];
      for (let k = 0; k < j; k++) t -= g[i * n + k] * g[j * n + k];
      g[i * n + j] = t / ljj;
    }
  }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = d[i];
    for (let k = 0; k < i; k++) s -= g[i * n + k] * y[k];
    y[i] = s / g[i * n + i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= g[k * n + i] * x[k];
    x[i] = s / g[i * n + i];
  }
  return x;
}

/** Householder QR applied to [A b], then back substitution. */
export function solveQR({ a: a0, b: b0, m, n }: Problem): Float64Array {
  const a = Float64Array.from(a0);
  const b = Float64Array.from(b0);
  const v = new Float64Array(m);
  for (let k = 0; k < n; k++) {
    let norm = 0;
    for (let i = k; i < m; i++) norm += a[i * n + k] ** 2;
    norm = Math.sqrt(norm);
    if (norm === 0) continue;
    const alpha = a[k * n + k] >= 0 ? -norm : norm;
    let vv = 0;
    for (let i = k; i < m; i++) {
      v[i] = a[i * n + k] - (i === k ? alpha : 0);
      vv += v[i] * v[i];
    }
    for (let j = k; j < n; j++) {
      let s = 0;
      for (let i = k; i < m; i++) s += v[i] * a[i * n + j];
      const f = (2 * s) / vv;
      for (let i = k; i < m; i++) a[i * n + j] -= f * v[i];
    }
    let s = 0;
    for (let i = k; i < m; i++) s += v[i] * b[i];
    const f = (2 * s) / vv;
    for (let i = k; i < m; i++) b[i] -= f * v[i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < n; k++) s -= a[i * n + k] * x[k];
    x[i] = s / a[i * n + i];
  }
  return x;
}

/** One-sided Jacobi SVD of A (Hestenes); returns sigma, U (m x n) and V (n x n). */
export function jacobiSVD(a0: Float64Array, m: number, n: number) {
  const w = Float64Array.from(a0);
  const v = new Float64Array(n * n);
  for (let i = 0; i < n; i++) v[i * n + i] = 1;
  for (let sweep = 0; sweep < 60; sweep++) {
    let rotated = false;
    for (let p = 0; p < n - 1; p++)
      for (let q = p + 1; q < n; q++) {
        let alpha = 0;
        let beta = 0;
        let gamma = 0;
        for (let i = 0; i < m; i++) {
          const wp = w[i * n + p];
          const wq = w[i * n + q];
          alpha += wp * wp;
          beta += wq * wq;
          gamma += wp * wq;
        }
        if (Math.abs(gamma) <= EPS * Math.sqrt(alpha * beta) || gamma === 0) continue;
        rotated = true;
        const zeta = (beta - alpha) / (2 * gamma);
        const t = Math.sign(zeta || 1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = c * t;
        for (let i = 0; i < m; i++) {
          const wp = w[i * n + p];
          const wq = w[i * n + q];
          w[i * n + p] = c * wp - s * wq;
          w[i * n + q] = s * wp + c * wq;
        }
        for (let i = 0; i < n; i++) {
          const vp = v[i * n + p];
          const vq = v[i * n + q];
          v[i * n + p] = c * vp - s * vq;
          v[i * n + q] = s * vp + c * vq;
        }
      }
    if (!rotated) break;
  }
  const sigma = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = 0; i < m; i++) s += w[i * n + j] ** 2;
    sigma[j] = Math.sqrt(s);
    if (sigma[j] > 0) for (let i = 0; i < m; i++) w[i * n + j] /= sigma[j];
  }
  return { sigma, u: w, v };
}

/** Minimum-norm solution from the SVD, dropping sigma_i <= eps max(m, n) sigma_max like numpy.linalg.lstsq. */
export function solveSVD({ a, b, m, n }: Problem): Float64Array {
  const { sigma, u, v } = jacobiSVD(a, m, n);
  const cutoff = EPS * Math.max(m, n) * Math.max(...sigma);
  const x = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    if (!(sigma[k] > cutoff)) continue;
    let s = 0;
    for (let i = 0; i < m; i++) s += u[i * n + k] * b[i];
    s /= sigma[k];
    for (let j = 0; j < n; j++) x[j] += s * v[j * n + k];
  }
  return x;
}

// ---------------------------------------------------------------------------
// The exact solution of the stored problem, in rational arithmetic.

/** A double as mantissa * 2^exp with an integer mantissa. */
function dyadic(x: number): [bigint, number] {
  if (x === 0) return [0n, 0];
  let e = 0;
  let m = x;
  while (!Number.isInteger(m)) {
    m *= 2;
    e--;
  }
  return [BigInt(m), e];
}

export interface Rational {
  num: bigint;
  den: bigint;
}

const babs = (x: bigint) => (x < 0n ? -x : x);
function gcd(a: bigint, b: bigint): bigint {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
const reduce = (num: bigint, den: bigint): Rational => {
  if (den < 0n) [num, den] = [-num, -den];
  const g = gcd(num, den) || 1n;
  return { num: num / g, den: den / g };
};

/** num / den as a double, to full precision however large the integers. */
export function ratioToNumber(num: bigint, den: bigint): number {
  if (num === 0n) return 0;
  const neg = num < 0n !== den < 0n;
  let n = babs(num);
  let d = babs(den);
  const bits = (x: bigint) => x.toString(2).length;
  const shift = bits(n) - bits(d) - 60;
  // Scale so the quotient has about 60 bits, then divide in BigInt.
  if (shift > 0) d <<= BigInt(shift);
  else n <<= BigInt(-shift);
  const q = Number(n / d) * 2 ** shift;
  return neg ? -q : q;
}

/**
 * Exact least-squares solution of the stored 3 x 2 problem: the stored
 * doubles are exact dyadic rationals, so A^T A x = A^T b is solved exactly by
 * Cramer's rule after scaling every entry to an integer. Null if A^T A is
 * exactly singular.
 */
export function exactSolution({ a, b, m, n }: Problem): Rational[] | null {
  if (n !== 2) throw new Error("exactSolution handles two columns");
  const all = [...a, ...b].map(dyadic);
  const minE = Math.min(0, ...all.map(([, e]) => e));
  const scaled = all.map(([mm, e]) => mm << BigInt(e - minE));
  const A = scaled.slice(0, m * n);
  const B = scaled.slice(m * n);
  let g11 = 0n, g12 = 0n, g22 = 0n, d1 = 0n, d2 = 0n;
  for (let k = 0; k < m; k++) {
    const x1 = A[k * n];
    const x2 = A[k * n + 1];
    g11 += x1 * x1;
    g12 += x1 * x2;
    g22 += x2 * x2;
    d1 += x1 * B[k];
    d2 += x2 * B[k];
  }
  const det = g11 * g22 - g12 * g12;
  if (det === 0n) return null;
  return [reduce(g22 * d1 - g12 * d2, det), reduce(g11 * d2 - g12 * d1, det)];
}

/** |x_hat - x*| / |x*| with the difference taken exactly; null for a failed solve. */
export function relativeError(xhat: Float64Array | null, exact: Rational[]): number | null {
  if (!xhat) return null;
  let diff2 = 0;
  let ref2 = 0;
  exact.forEach((r, i) => {
    const [mm, e] = dyadic(xhat[i]);
    // x_hat - num/den = (mm 2^e den - num) / den, kept integral by moving 2^e to the denominator when e < 0.
    const top = e >= 0 ? (mm << BigInt(e)) * r.den - r.num : mm * r.den - (r.num << BigInt(-e));
    const bottom = e >= 0 ? r.den : r.den << BigInt(-e);
    diff2 += ratioToNumber(top, bottom) ** 2;
    ref2 += ratioToNumber(r.num, r.den) ** 2;
  });
  return Math.sqrt(diff2 / ref2);
}

export type Method = "normal" | "qr" | "svd";
export const METHODS: Method[] = ["normal", "qr", "svd"];
export const METHOD_NAMES: Record<Method, string> = { normal: "Normal equations", qr: "Householder QR", svd: "SVD" };

export interface Result {
  kappa: number;
  tan: number;
  eta: number;
  gapDeg: number;
  /** Relative error per method; null when Cholesky failed. */
  err: Record<Method, number | null>;
}

/** Digits lost: log10 of the relative error over the unit roundoff, at least 0. */
export const digitsLost = (e: number): number => Math.max(0, Math.log10(Math.max(e, UNIT) / UNIT));

export function solveAll(s: Shape): Result {
  const p = problem(s);
  const exact = exactSolution(p);
  const err = { normal: null, qr: null, svd: null } as Record<Method, number | null>;
  if (exact) {
    err.normal = relativeError(solveNormal(p), exact);
    err.qr = relativeError(solveQR(p), exact);
    err.svd = relativeError(solveSVD(p), exact);
  }
  return { kappa: kappaOf(s), tan: tanOf(s), eta: etaOf(s), gapDeg: (gap(s) * 180) / Math.PI, err };
}
