// The lost matrix: exact row reduction, the recipe of each column in terms of
// the pivot columns, and the reading of a column typed by the reader. No DOM.

export interface Q {
  n: bigint;
  d: bigint;
}

const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a < 0n ? -a : a);
export function q(n: bigint | number, d: bigint | number = 1): Q {
  let [N, D] = [BigInt(n), BigInt(d)];
  if (D < 0n) [N, D] = [-N, -D];
  const g = gcd(N, D) || 1n;
  return { n: N / g, d: D / g };
}
export const eq = (a: Q, b: Q): boolean => a.n === b.n && a.d === b.d;
const zero = (a: Q): boolean => a.n === 0n;
const div = (a: Q, b: Q): Q => q(a.n * b.d, a.d * b.n);
/** a − f·b */
const minus = (a: Q, f: Q, b: Q): Q => q(a.n * f.d * b.d - f.n * b.n * a.d, a.d * f.d * b.d);

/** "3", "−2", "1/3", "0.5"; null for anything else. */
export function parse(text: string): Q | null {
  const t = text.trim().replace(/[−–]/g, "-");
  const m = /^([+-]?)(\d{1,4})(?:\.(\d{1,3})|\/(\d{1,4}))?$/.exec(t);
  if (!m || (m[4] && Number(m[4]) === 0)) return null;
  const v = m[4] ? q(BigInt(m[2]), BigInt(m[4])) : q(BigInt(m[2] + (m[3] ?? "")), 10n ** BigInt(m[3]?.length ?? 0));
  return m[1] === "-" ? { n: -v.n, d: v.d } : v;
}

export const show = (a: Q): string => `${a.n < 0n ? "−" : ""}${a.n < 0n ? -a.n : a.n}${a.d === 1n ? "" : `/${a.d}`}`;

export function rref(M: Q[][]): { R: Q[][]; pivots: number[] } {
  const R = M.map((row) => row.slice());
  const pivots: number[] = [];
  for (let c = 0; c < R[0].length && pivots.length < R.length; c++) {
    const r = pivots.length;
    const from = R.findIndex((row, i) => i >= r && !zero(row[c]));
    if (from < 0) continue;
    [R[r], R[from]] = [R[from], R[r]];
    const lead = R[r][c];
    R[r] = R[r].map((x) => div(x, lead));
    for (let i = 0; i < R.length; i++) {
      const f = R[i][c];
      if (i !== r && !zero(f)) R[i] = R[i].map((x, j) => minus(x, f, R[r][j]));
    }
    pivots.push(c);
  }
  return { R, pivots };
}

/** How one column is made: a pivot column, or so much of each pivot column. */
export type Recipe = "pivot" | { of: number; times: Q }[];

export function recipes(R: Q[][], pivots: number[]): Recipe[] {
  return R[0].map((_, c) => (pivots.includes(c) ? "pivot" : pivots.map((of, i) => ({ of, times: R[i][c] })).filter((t) => !zero(t.times))));
}

export const sameRecipe = (a: Recipe, b: Recipe): boolean =>
  a === "pivot" || b === "pivot" ? a === b : a.length === b.length && a.every((t, i) => t.of === b[i].of && eq(t.times, b[i].times));

// ---------- the puzzle ----------

const ints = (rows: number[][]): Q[][] => rows.map((r) => r.map((x) => q(x)));

export const LOST = ints([
  [1, 2, -1, 4, 3],
  [2, 4, 1, 5, 9],
  [1, 2, 2, 1, 6],
]);
export const KEPT = [0, 2];
export const MISSING = [1, 3, 4];
export const REDUCED = rref(LOST);
export const RECIPES = recipes(REDUCED.R, REDUCED.pivots);

export const column = (M: Q[][], c: number): Q[] => M.map((row) => row[c]);

/** What a typed column is, seen from the kept columns to its left. */
export function read(c: number, typed: Q[]): { right: boolean; recipe: Recipe } {
  const left = KEPT.filter((k) => k < c);
  const { R, pivots } = rref(typed.map((x, i) => [...left.map((k) => LOST[i][k]), x]));
  const made = recipes(R, pivots)[left.length];
  const recipe = made === "pivot" ? made : made.map((t) => ({ of: left[t.of], times: t.times }));
  return { right: typed.every((x, i) => eq(x, LOST[i][c])), recipe };
}

/** What differs between a whole matrix and the lost one. */
export function compare(M: Q[][]) {
  const { R, pivots } = rref(M);
  const made = recipes(R, pivots);
  const differs = (A: Q[][], B: Q[][]) => A.map((row, i) => row.map((x, j) => !eq(x, B[i][j])));
  return { R, pivots, made, inM: differs(M, LOST), inR: differs(R, REDUCED.R), inRecipes: made.map((r, c) => !sameRecipe(r, RECIPES[c])) };
}
