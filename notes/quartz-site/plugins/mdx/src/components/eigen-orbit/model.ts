// The eigenvalue orbit's model: a real 2 x 2 matrix A = P D P^-1 built from
// two eigenvalues and two eigenvector directions, and power iteration on it in
// double precision. The eigenvalues are either two reals, D = diag(l1, l2),
// or a conjugate pair a +- bi, in which case D is the real block
// [[a, -b], [b, a]] and the columns of P span the plane the iterate turns in.
// Nothing here touches the DOM, so the build, the browser and the tests run
// the same arithmetic.

export type Mat = [number, number, number, number]; // row-major [a b; c d]
export type Vec = [number, number];

export interface Spectrum {
  /** "real": eigenvalues l1, l2. "complex": a +- bi with b > 0. */
  kind: "real" | "complex";
  l1: number;
  l2: number;
  a: number;
  b: number;
  /** Directions of the two columns of P, in radians. */
  t1: number;
  t2: number;
}

export const STEPS = 40;
/** Errors are clipped here; double precision stops near 1e-16. */
export const FLOOR = 1e-16;
/** Columns of P closer than this (radians, as lines) are pushed apart, so P stays invertible. */
export const MIN_SEP = (2 * Math.PI) / 180;

export const mul = (x: Mat, y: Mat): Mat => [
  x[0] * y[0] + x[1] * y[2],
  x[0] * y[1] + x[1] * y[3],
  x[2] * y[0] + x[3] * y[2],
  x[2] * y[1] + x[3] * y[3],
];
export const apply = (m: Mat, v: Vec): Vec => [m[0] * v[0] + m[1] * v[1], m[2] * v[0] + m[3] * v[1]];
export const inv = (m: Mat): Mat => {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
};

export const pOf = (s: Spectrum): Mat => [Math.cos(s.t1), Math.cos(s.t2), Math.sin(s.t1), Math.sin(s.t2)];
export const dOf = (s: Spectrum): Mat => (s.kind === "real" ? [s.l1, 0, 0, s.l2] : [s.a, -s.b, s.b, s.a]);

export function matrix(s: Spectrum): Mat {
  const p = pOf(s);
  return mul(mul(p, dOf(s)), inv(p));
}

/** D^k in closed form: powers of the diagonal, or modulus^k times a rotation by k arg. */
export function dPow(s: Spectrum, k: number): Mat {
  if (s.kind === "real") return [s.l1 ** k, 0, 0, s.l2 ** k];
  const r = Math.hypot(s.a, s.b) ** k;
  const t = k * Math.atan2(s.b, s.a);
  return [r * Math.cos(t), -r * Math.sin(t), r * Math.sin(t), r * Math.cos(t)];
}

/** A^k = P D^k P^-1. */
export function power(s: Spectrum, k: number): Mat {
  const p = pOf(s);
  return mul(mul(p, dPow(s, k)), inv(p));
}

/** Angle between two lines through the origin, in [0, pi/2]. */
export function lineAngle(u: Vec, v: Vec): number {
  const c = Math.abs(u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]));
  const sn = Math.abs(u[0] * v[1] - u[1] * v[0]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]));
  return Math.atan2(sn, c);
}

export interface Run {
  /** Normalized iterates x_k, k = 0 .. STEPS. */
  xs: Vec[];
  /** Unnormalized iterates A^k x0, as long as they stay finite. */
  raw: Vec[];
  /** Rayleigh quotients x_k^T A x_k. */
  rho: number[];
  /** Index (0 or 1) of the dominant eigenvalue, or null for a complex pair. */
  dom: number | null;
  /** True when |l1| = |l2| to rounding: no gap. */
  tie: boolean;
  /** r = |lambda_small / lambda_big|. */
  r: number;
  /** sin of the angle from x_k to the dominant eigenvector (real spectra only). */
  angleErr: number[] | null;
  /** |rho_k - lambda_dom| (real spectra only). */
  rhoErr: number[] | null;
}

export function run(s: Spectrum, x0: Vec, steps = STEPS): Run {
  const a = matrix(s);
  const xs: Vec[] = [];
  const raw: Vec[] = [];
  const rho: number[] = [];
  let x: Vec = [x0[0], x0[1]];
  const n0 = Math.hypot(x[0], x[1]);
  x = [x[0] / n0, x[1] / n0];
  let y: Vec = [x[0], x[1]];
  for (let k = 0; k <= steps; k++) {
    xs.push(x);
    if (Number.isFinite(y[0]) && Number.isFinite(y[1]) && Math.hypot(y[0], y[1]) < 1e150) raw.push(y);
    const ax = apply(a, x);
    rho.push(x[0] * ax[0] + x[1] * ax[1]);
    const n = Math.hypot(ax[0], ax[1]);
    x = n > 0 ? [ax[0] / n, ax[1] / n] : x;
    y = apply(a, y);
  }
  if (s.kind === "complex") return { xs, raw, rho, dom: null, tie: true, r: 1, angleErr: null, rhoErr: null };
  const m1 = Math.abs(s.l1);
  const m2 = Math.abs(s.l2);
  const tie = Math.abs(m1 - m2) <= 1e-12 * Math.max(m1, m2, 1e-300);
  const dom = m2 > m1 && !tie ? 1 : 0;
  const big = dom === 0 ? m1 : m2;
  const small = dom === 0 ? m2 : m1;
  const v: Vec = dom === 0 ? [Math.cos(s.t1), Math.sin(s.t1)] : [Math.cos(s.t2), Math.sin(s.t2)];
  const lam = dom === 0 ? s.l1 : s.l2;
  return {
    xs,
    raw,
    rho,
    dom,
    tie,
    r: big > 0 ? small / big : 1,
    angleErr: xs.map((x) => Math.sin(lineAngle(x, v))),
    rhoErr: rho.map((q) => Math.abs(q - lam)),
  };
}

/**
 * The measured per-step factor of an error sequence: the geometric mean of
 * e_{k+1} / e_k from the first step (after step 2) where the error is below
 * 0.01, so the asymptotic regime has begun, up to where it reaches 1e3 times
 * the rounding floor. Null if fewer than three steps qualify.
 */
export function rate(e: number[] | null): number | null {
  if (!e) return null;
  let first = 2;
  while (first < e.length - 1 && e[first] >= 1e-2) first++;
  let last = first;
  while (last + 1 < e.length && e[last + 1] > 1e3 * FLOOR && e[last] > 1e3 * FLOOR) last++;
  if (last - first < 3 || !(e[first] > 0)) return null;
  return Math.pow(e[last] / e[first], 1 / (last - first));
}

/** Pushes the second eigenvector direction away from the first so P stays invertible. */
export function separate(t1: number, t2: number): number {
  const d = Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)); // (-pi, pi]
  const asLine = Math.abs(d) > Math.PI / 2 ? Math.PI - Math.abs(d) : Math.abs(d);
  if (asLine >= MIN_SEP) return t2;
  // Rotate t2 away from the line of t1 until it is MIN_SEP away.
  const side = Math.sin(2 * (t2 - t1)) >= 0 ? 1 : -1;
  return t2 + side * (MIN_SEP - asLine);
}

/** Angle between the two eigenvector lines, in degrees. */
export const skewDeg = (s: Spectrum): number =>
  (lineAngle([Math.cos(s.t1), Math.sin(s.t1)], [Math.cos(s.t2), Math.sin(s.t2)]) * 180) / Math.PI;

export const DEFAULT: Spectrum = { kind: "real", l1: 1, l2: 0.6, a: 0.8, b: 0.3, t1: Math.PI / 6, t2: (2 * Math.PI) / 3 };
export const DEFAULT_X0: Vec = [Math.cos((105 * Math.PI) / 180), Math.sin((105 * Math.PI) / 180)];
