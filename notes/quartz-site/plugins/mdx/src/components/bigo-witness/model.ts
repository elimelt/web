// The big-O witness figure's model. A witness for f(n) = O(g(n)) is a pair of
// positive constants (c, n0) with 0 <= f(n) <= c g(n) for every n >= n0. For
// polynomials f and g with integer coefficients and c on a grid of tenths,
// everything here is exact: the inequality is compared as 10 f(n) against
// (10c) g(n) in integers that stay below 2^53, and past a Cauchy root bound
// the sign of c g(n) - f(n) can no longer change, so a finite scan settles
// "for every n >= n0".

/** Highest power of n the reader may type, and the largest coefficient. */
export const MAX_DEGREE = 3;
export const MAX_COEF = 100;
/** c runs over tenths from C_STEP to C_MAX. */
export const C_STEP = 0.1;
export const C_MAX = 20;
export const N0_MAX = 1000;

/** Coefficients by power: [a0, a1, a2, a3]. */
export type Poly = number[];

export type Parsed = { ok: true; poly: Poly; text: string } | { ok: false; why: string };

const SUPERSCRIPT: Record<string, string> = { "²": "^2", "³": "^3", "¹": "^1", "⁰": "^0" };

/** Parses sums like "3n^2 + 10n + 5", "n^2", "2*n - 1". Integers only. */
export function parse(input: string): Parsed {
  const src = input.replace(/[²³¹⁰]/g, (s) => SUPERSCRIPT[s]).replace(/\s+/g, "").replace(/−/g, "-").replace(/\*\*/g, "^");
  if (!src) return { ok: false, why: "Type a polynomial in n, such as 3n^2 + 10n + 5." };
  const poly = new Array(MAX_DEGREE + 1).fill(0);
  const re = /([+-]?)(\d*)(\*?n(?:\^(\d+))?)?/y;
  let pos = 0;
  let terms = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m || m[0] === "" || (m[2] === "" && !m[3]) || (terms > 0 && !m[1])) {
      return { ok: false, why: `Can't read “${src.slice(pos)}”. Use terms like 3n^2, 10n and 5.` };
    }
    if (m[3]?.startsWith("*") && m[2] === "") return { ok: false, why: `Can't read “${src.slice(pos)}”.` };
    const coef = (m[1] === "-" ? -1 : 1) * (m[2] === "" ? 1 : Number(m[2]));
    const power = m[3] ? (m[4] === undefined ? 1 : Number(m[4])) : 0;
    if (power > MAX_DEGREE) return { ok: false, why: `Powers up to n^${MAX_DEGREE} only.` };
    poly[power] += coef;
    pos = re.lastIndex;
    terms++;
  }
  if (poly.some((a) => Math.abs(a) > MAX_COEF)) return { ok: false, why: `Coefficients between −${MAX_COEF} and ${MAX_COEF} only.` };
  const d = degree(poly);
  if (d < 0) return { ok: false, why: "That is the zero polynomial." };
  if (poly[d] < 0) return { ok: false, why: "The leading coefficient must be positive, or the function is negative for large n." };
  return { ok: true, poly, text: format(poly) };
}

export function degree(p: Poly): number {
  for (let i = p.length - 1; i >= 0; i--) if (p[i] !== 0) return i;
  return -1;
}

export const evaluate = (p: Poly, n: number): number => p.reduceRight((acc, a) => acc * n + a, 0);

/** Pretty form with a true minus sign and superscripts, for the readout. */
export function format(p: Poly): string {
  const parts: string[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const a = p[i];
    if (!a) continue;
    const mag = Math.abs(a);
    const body = i === 0 ? String(mag) : `${mag === 1 ? "" : mag}n${i === 1 ? "" : i === 2 ? "²" : "³"}`;
    parts.push(parts.length ? `${a < 0 ? "−" : "+"} ${body}` : `${a < 0 ? "−" : ""}${body}`);
  }
  return parts.join(" ") || "0";
}

/** c as a whole number of tenths, the grid the figure works on. */
export const tenths = (c: number): number => Math.round(c / C_STEP);

/** h(n) = (10c) g(n) - 10 f(n), integer coefficients: h(n) >= 0 iff f(n) <= c g(n). */
export function slack(f: Poly, g: Poly, cTenths: number): Poly {
  return f.map((a, i) => cTenths * (g[i] ?? 0) - 10 * a);
}

/** Every real root of p is below this (Cauchy's bound). Zero for a constant. */
export function rootBound(p: Poly): number {
  const d = degree(p);
  if (d <= 0) return 0;
  let m = 0;
  for (let i = 0; i < d; i++) m = Math.max(m, Math.abs(p[i] / p[d]));
  return 1 + m;
}

/** lim f(n) / g(n): the smallest c that can work is this, and any larger c does. */
export function limit(f: Poly, g: Poly): number {
  const df = degree(f);
  const dg = degree(g);
  if (df > dg) return Infinity;
  if (df < dg) return 0;
  return f[df] / g[dg];
}

/**
 * The exact sign of p(n) for integer coefficients and integer n. Doubles are
 * exact while every partial sum stays below 2^53; past that, a value far from
 * zero relative to the terms still has the right sign, and anything closer is
 * recomputed in BigInt.
 */
export function sign(p: Poly, n: number): number {
  let value = 0;
  let size = 0;
  for (let i = p.length - 1; i >= 0; i--) {
    value = value * n + p[i];
    size = size * n + Math.abs(p[i]);
  }
  if (size < 2 ** 53 || Math.abs(value) > size * 1e-9) return Math.sign(value);
  const N = BigInt(n);
  let exact = 0n;
  for (let i = p.length - 1; i >= 0; i--) exact = exact * N + BigInt(p[i]);
  return exact > 0n ? 1 : exact < 0n ? -1 : 0;
}

const fails = (f: Poly, h: Poly, n: number): boolean => sign(f, n) < 0 || sign(h, n) < 0;

/**
 * The smallest n0 >= 1 such that 0 <= f(n) <= c g(n) for all n >= n0, or
 * Infinity when no n0 works for this c.
 */
export function threshold(f: Poly, g: Poly, cTenths: number): number {
  const h = slack(f, g, cTenths);
  const dh = degree(h);
  if (dh >= 0 && h[dh] < 0) return Infinity;
  // Beyond both bounds neither f nor h changes sign again, and both are positive there (or h is zero).
  const top = Math.floor(Math.max(rootBound(h), rootBound(f))) + 1;
  for (let n = top; n >= 1; n--) if (fails(f, h, n)) return n + 1;
  return 1;
}

/** The first n >= n0 where the inequality fails, or null if (c, n0) is a witness. */
export function firstFailure(f: Poly, g: Poly, cTenths: number, n0: number): number | null {
  const t = threshold(f, g, cTenths);
  if (n0 >= t) return null;
  const h = slack(f, g, cTenths);
  // A failure exists at or after n0; past the root bounds a failing h stays negative.
  const top = Math.floor(Math.max(rootBound(h), rootBound(f), n0)) + 1;
  for (let n = n0; n <= top; n++) if (fails(f, h, n)) return n;
  throw new Error("no failure found below the root bound");
}

export interface Plane {
  /** threshold for c = (i + 1) tenths, i = 0 .. C_MAX/C_STEP - 1. */
  thresholds: number[];
  limit: number;
}

export function plane(f: Poly, g: Poly): Plane {
  const cols = Math.round(C_MAX / C_STEP);
  const thresholds = Array.from({ length: cols }, (_, i) => threshold(f, g, i + 1));
  return { thresholds, limit: limit(f, g) };
}
