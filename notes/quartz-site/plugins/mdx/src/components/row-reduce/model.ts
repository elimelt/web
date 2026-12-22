// Row reduction of an augmented matrix [A | b] to reduced row echelon form,
// one elementary row operation per step, in exact rational arithmetic or in
// simulated decimal floating point with a few significant digits.
//
// The order of operations is that of the row reduction algorithm in Lay,
// Linear Algebra and Its Applications, section 1.2: a forward phase that moves left to
// right, choosing a pivot in each column, swapping it into place and clearing
// the entries below it, which ends in row echelon form; then a backward phase
// that scales each pivot to 1 and clears the entries above it, from the last
// pivot to the first. Every column, the augmented one included, may hold a
// pivot; a pivot in the last column means the system is inconsistent.
//
// In decimal mode every input entry and every arithmetic result is rounded to
// `digits` significant decimal digits, half to even, as Python's decimal module
// does with Context(prec=digits). An elimination computes the multiplier
// f = fl(a_ic / a_rc), then a_ij ← fl(a_ij − fl(f · a_rj)) for j ≠ c and sets
// a_ic to 0; a scaling sets a_rj ← fl(a_rj / a_rc) and a_rc to 1.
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
export const ONE = q(1);
export const add = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
export const div = (a: Q, b: Q): Q => q(a.n * b.d, a.d * b.n);
export const neg = (a: Q): Q => ({ n: -a.n, d: a.d });
export const abs = (a: Q): Q => ({ n: babs(a.n), d: a.d });
export const sign = (a: Q): number => (a.n > 0n ? 1 : a.n < 0n ? -1 : 0);
export const cmp = (a: Q, b: Q): number => sign(sub(a, b));
export const isZero = (a: Q): boolean => a.n === 0n;
export const isOne = (a: Q): boolean => a.n === 1n && a.d === 1n;
export const eq = (a: Q, b: Q): boolean => a.n === b.n && a.d === b.d;
export const toNumber = (a: Q): number => Number(a.n) / Number(a.d);

const pow10 = (k: number): bigint => 10n ** BigInt(k);

/** The exponent e with 10^e ≤ |a| < 10^(e+1); a must be nonzero. */
function decimalExponent(a: Q): number {
  const n = babs(a.n);
  let e = n.toString().length - a.d.toString().length;
  // |a| ≥ 10^e  ⇔  n ≥ d·10^e (e ≥ 0)  or  n·10^(−e) ≥ d (e < 0)
  const atLeast = (k: number): boolean => (k >= 0 ? n >= a.d * pow10(k) : n * pow10(-k) >= a.d);
  while (!atLeast(e)) e--;
  while (atLeast(e + 1)) e++;
  return e;
}

/** a rounded to `p` significant decimal digits, ties to even. */
export function roundSig(a: Q, p: number): Q {
  if (isZero(a)) return a;
  const s = a.n < 0n ? -1n : 1n;
  const n = babs(a.n);
  let shift = p - 1 - decimalExponent(a);
  // |a|·10^shift = num / den, to be rounded to an integer with p digits
  const num = shift >= 0 ? n * pow10(shift) : n;
  const den = shift >= 0 ? a.d : a.d * pow10(-shift);
  let m = num / den;
  const r2 = 2n * (num % den);
  if (r2 > den || (r2 === den && m % 2n === 1n)) m += 1n;
  if (m === pow10(p)) {
    m = pow10(p - 1);
    shift -= 1;
  }
  return shift >= 0 ? q(s * m, pow10(shift)) : q(s * m * pow10(-shift));
}

// ---------- formatting ----------

/** "3", "−3/2": a true minus sign, no spaces. */
export function fmtQ(a: Q): string {
  const s = a.d === 1n ? babs(a.n).toString() : `${babs(a.n)}/${a.d}`;
  return a.n < 0n ? `−${s}` : s;
}

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

/**
 * A decimal with at most `p` significant digits (the value is rounded first),
 * trailing zeros dropped: "0.001", "−1000", "0.333". Values below 10^−3 or
 * from 10^5 up use a power of ten: "1.23×10⁻⁴".
 */
export function fmtDec(a: Q, p: number): string {
  if (isZero(a)) return "0";
  const r = roundSig(a, p);
  const e = decimalExponent(r);
  const neg = r.n < 0n;
  // the p significant digits as an integer, then trailing zeros dropped
  const shift = p - 1 - e;
  const n = babs(r.n);
  let digits = (shift >= 0 ? (n * pow10(shift)) / r.d : n / (r.d * pow10(-shift))).toString();
  digits = digits.replace(/0+$/, "") || "0";
  let body: string;
  if (e < -3 || e >= 5) {
    const mant = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    body = `${mant}×10${String(e).split("").map((c) => SUP[c]).join("")}`;
  } else if (e >= digits.length - 1) {
    body = digits + "0".repeat(e - digits.length + 1);
  } else if (e >= 0) {
    body = `${digits.slice(0, e + 1)}.${digits.slice(e + 1)}`;
  } else {
    body = `0.${"0".repeat(-e - 1)}${digits}`;
  }
  return neg ? `−${body}` : body;
}

/** Parses "3", "−2", "0.001", "1/3"; null if malformed or out of range. */
export function parseEntry(text: string): Q | null {
  const t = text.trim().replace(/[−–]/g, "-");
  let m = /^(-?)(\d{1,3})(?:\.(\d{1,3}))?$/.exec(t);
  if (m) {
    const frac = m[3] ?? "";
    const v = q(BigInt(m[2] + frac), pow10(frac.length));
    return m[1] ? neg(v) : v;
  }
  m = /^(-?)(\d{1,3})\s*\/\s*(\d{1,3})$/.exec(t);
  if (m && BigInt(m[3]) !== 0n) {
    const v = q(BigInt(m[2]), BigInt(m[3]));
    return m[1] ? neg(v) : v;
  }
  return null;
}

// ---------- row reduction ----------

export type Rule = "first" | "partial";
export type Arith = "exact" | "sig3";
export const RULES: Rule[] = ["first", "partial"];
export const ARITHS: Arith[] = ["exact", "sig3"];
export const RULE_LABEL: Record<Rule, string> = { first: "First nonzero pivot", partial: "Partial pivoting" };
export const ARITH_LABEL: Record<Arith, string> = { exact: "Exact fractions", sig3: "3 significant digits" };
export const DIGITS = 3;

export type Op =
  | { kind: "swap"; i: number; j: number }
  | { kind: "add"; target: number; source: number; factor: Q }
  | { kind: "scale"; row: number; by: Q };

export type Phase = "start" | "forward" | "backward";

export interface Step {
  M: Q[][];
  op: Op | null;
  phase: Phase;
  /** Pivot positions [row, column] known after this step. */
  pivots: [number, number][];
  /** The pivot the operation works on, if any. */
  at: [number, number] | null;
  /** True on the last forward step: the matrix is in row echelon form. */
  echelon: boolean;
  note: string;
}

export type Solution =
  | { kind: "unique"; x: Q[] }
  | { kind: "infinite"; particular: Q[]; free: number[]; dirs: Q[][] }
  | { kind: "none"; row: number };

/** One pivot of the forward phase: the matrix it was chosen in, the rows that could hold it, and the steps it took. */
export interface Choice {
  /** Row and column the pivot ends up in. */
  r: number;
  c: number;
  /** The matrix before this pivot's swap and eliminations. */
  M: Q[][];
  /** Rows at or below r with a nonzero entry in column c, in that matrix. */
  cand: number[];
  /** The candidate of largest magnitude, the one partial pivoting takes (the first on a tie). */
  largest: number;
  /** The row chosen, or null while the reader has not chosen one. */
  chosen: number | null;
  /** Indices into steps of this pivot's operations (first..last, empty if from > to). */
  from: number;
  to: number;
}

export interface Run {
  steps: Step[];
  arith: Arith;
  rule: Rule;
  /** Every pivot of the forward phase, in order; the last has chosen = null if the run waits for a choice. */
  choices: Choice[];
  /** False when the forward phase stopped at a pivot with no choice made; then there is no backward phase. */
  complete: boolean;
  solution: Solution | null;
}

const SUB = "₀₁₂₃₄₅₆₇₈₉";
export const sub1 = (i: number): string => String(i + 1).split("").map((c) => SUB[Number(c)]).join("");
export const rowName = (i: number): string => `R${sub1(i)}`;
export const varName = (j: number): string => `x${sub1(j)}`;

export function fmt(a: Q, arith: Arith): string {
  return arith === "exact" ? fmtQ(a) : fmtDec(a, DIGITS);
}

/** A coefficient before a row name: "", "2", "(3/2)", "0.001·". */
function coef(a: Q, arith: Arith): string {
  if (isOne(a)) return "";
  const s = fmt(a, arith);
  if (arith === "exact") return a.d === 1n ? s : `(${s})`;
  return /[.×]/.test(s) ? `${s}·` : s;
}

export function opLabel(op: Op | null, arith: Arith): string {
  if (!op) return "Start";
  if (op.kind === "swap") return `${rowName(op.i)} ↔ ${rowName(op.j)}`;
  if (op.kind === "scale") {
    const s = fmt(op.by, arith);
    return `${rowName(op.row)} ← ${rowName(op.row)} ÷ ${sign(op.by) < 0 || s.includes("/") ? `(${s})` : s}`;
  }
  const f = op.factor;
  const sgn = sign(f) < 0 ? "+" : "−";
  return `${rowName(op.target)} ← ${rowName(op.target)} ${sgn} ${coef(abs(f), arith)}${rowName(op.source)}`;
}

const clone = (M: Q[][]): Q[][] => M.map((r) => r.slice());

/**
 * Row reduces [A | b]. The pivot of each column is the first nonzero entry
 * at or below the current row, or under "partial" the one of largest
 * magnitude. With `picks`, picks[k] names the row (in the matrix of that
 * moment) that holds the k-th pivot instead: a column with one candidate
 * needs no pick, and the forward phase stops at the first pivot whose pick
 * is missing or not a candidate, leaving the run incomplete.
 */
export function reduce(input: Q[][], rule: Rule, arith: Arith, picks?: readonly number[]): Run {
  const R = arith === "exact" ? (a: Q) => a : (a: Q) => roundSig(a, DIGITS);
  const m = input.length;
  const N = input[0].length;
  let M = input.map((row) => row.map(R));
  const pivots: [number, number][] = [];
  const steps: Step[] = [
    { M: clone(M), op: null, phase: "start", pivots: [], at: null, echelon: false, note: startNote(M, arith, input) },
  ];
  const push = (op: Op, phase: Phase, at: [number, number] | null, note: string) => {
    steps.push({ M: clone(M), op, phase, pivots: pivots.map((p) => [p[0], p[1]] as [number, number]), at, echelon: false, note });
  };
  const ord = ["first", "second", "third", "fourth", "fifth", "sixth"];
  const colWord = (c: number): string => (c === N - 1 ? "the last column" : `column ${c + 1}`);

  // forward phase
  const choices: Choice[] = [];
  let r = 0;
  for (let c = 0; c < N && r < m; c++) {
    const cand: number[] = [];
    for (let i = r; i < m; i++) if (!isZero(M[i][c])) cand.push(i);
    if (cand.length === 0) continue;
    let largest = cand[0];
    for (const i of cand) if (cmp(abs(M[i][c]), abs(M[largest][c])) > 0) largest = i;
    let p: number | null = rule === "partial" ? largest : cand[0];
    if (picks) {
      const k = choices.length;
      p = cand.length === 1 ? cand[0] : picks[k] !== undefined && cand.includes(picks[k]) ? picks[k] : null;
    }
    const choice: Choice = { r, c, M: clone(M), cand, largest, chosen: p, from: steps.length, to: steps.length - 1 };
    choices.push(choice);
    if (p === null) break;
    pivots.push([r, c]);
    if (p !== r) {
      [M[r], M[p]] = [M[p], M[r]];
      const why =
        rule === "partial"
          ? `Partial pivoting: in ${colWord(c)}, the entry of largest magnitude at or below row ${r + 1} is ${fmt(M[r][c], arith)}, in row ${p + 1}, so rows ${r + 1} and ${p + 1} swap.`
          : `${colWord(c)[0].toUpperCase()}${colWord(c).slice(1)} has 0 in row ${r + 1}; row ${p + 1} is the first row below it with a nonzero entry, so the two swap.`;
      push({ kind: "swap", i: r, j: p }, "forward", [r, c], why);
    }
    for (let i = r + 1; i < m; i++) {
      if (isZero(M[i][c])) continue;
      const f = R(div(M[i][c], M[r][c]));
      M[i] = M[i].map((a, j) => (j === c ? ZERO : R(sub(a, R(mul(f, M[r][j]))))));
      push(
        { kind: "add", target: i, source: r, factor: f },
        "forward",
        [r, c],
        `Clear the entry below the pivot ${fmt(M[r][c], arith)}: ${combine(f, r, i, arith)}.`,
      );
    }
    choice.to = steps.length - 1;
    r++;
  }
  const complete = choices.every((ch) => ch.chosen !== null);
  if (!complete) return { steps, arith, rule, choices, complete, solution: null };
  // The last forward step (or the start, if nothing happened) is in echelon form.
  steps[steps.length - 1].echelon = true;
  if (steps.length === 1) steps[0].pivots = pivots.map((p) => [p[0], p[1]] as [number, number]);

  // backward phase
  for (let k = pivots.length - 1; k >= 0; k--) {
    const [pr, pc] = pivots[k];
    if (!isOne(M[pr][pc])) {
      const by = M[pr][pc];
      M[pr] = M[pr].map((a, j) => (j === pc ? ONE : R(div(a, by))));
      push({ kind: "scale", row: pr, by }, "backward", [pr, pc], `Scale the ${ord[k] ?? `${k + 1}th`} pivot to 1 by dividing row ${pr + 1} by ${fmt(by, arith)}.`);
    }
    for (let i = 0; i < pr; i++) {
      if (isZero(M[i][pc])) continue;
      const f = M[i][pc];
      M[i] = M[i].map((a, j) => (j === pc ? ZERO : R(sub(a, R(mul(f, M[pr][j]))))));
      push(
        { kind: "add", target: i, source: pr, factor: f },
        "backward",
        [pr, pc],
        `Clear the entry above the pivot in row ${pr + 1}: ${combine(f, pr, i, arith)}.`,
      );
    }
  }
  return { steps, arith, rule, choices, complete, solution: solve(M, pivots) };
}

/**
 * The growth factor of the forward phase: the largest magnitude of any
 * coefficient entry (the augmented column left out) in any matrix up to row
 * echelon form, over the largest magnitude in A.
 */
export function growth(run: Run): number {
  const n = run.steps[0].M[0].length - 1;
  const maxAbs = (M: Q[][]) => Math.max(...M.flatMap((row) => row.slice(0, n).map((a) => Math.abs(toNumber(a)))));
  const end = run.steps.findIndex((s) => s.echelon);
  const upto = end < 0 ? run.steps.length - 1 : end;
  let top = 0;
  for (let k = 0; k <= upto; k++) top = Math.max(top, maxAbs(run.steps[k].M));
  return top / maxAbs(run.steps[0].M);
}

/** "subtract 2 times row 1 from row 3", "add row 2 to row 1". */
function combine(f: Q, source: number, target: number, arith: Arith): string {
  const a = abs(f);
  const times = isOne(a) ? "" : `${fmt(a, arith)} times `;
  return sign(f) > 0 ? `subtract ${times}row ${source + 1} from row ${target + 1}` : `add ${times}row ${source + 1} to row ${target + 1}`;
}

function startNote(M: Q[][], arith: Arith, input: Q[][]): string {
  const changed = arith !== "exact" && input.some((row, i) => row.some((a, j) => !eq(a, M[i][j])));
  return arith === "exact"
    ? `The augmented matrix [A | b] of the system. Row operations do not change its solution set.`
    : changed
      ? `The augmented matrix with its entries rounded to ${DIGITS} significant digits; every later result is rounded the same way.`
      : `The augmented matrix; every entry has at most ${DIGITS} significant digits, and every later result is rounded to ${DIGITS}.`;
}

/** Reads the solution set off a matrix in reduced row echelon form. */
export function solve(M: Q[][], pivots: [number, number][]): Solution {
  const N = M[0].length;
  const n = N - 1;
  const bad = pivots.find((p) => p[1] === n);
  if (bad) return { kind: "none", row: bad[0] };
  const pc = new Map(pivots.map(([r, c]) => [c, r]));
  const particular: Q[] = Array.from({ length: n }, (_, j) => (pc.has(j) ? M[pc.get(j)!][n] : ZERO));
  const free = Array.from({ length: n }, (_, j) => j).filter((j) => !pc.has(j));
  if (free.length === 0) return { kind: "unique", x: particular };
  const dirs = free.map((f) => Array.from({ length: n }, (_, j) => (j === f ? ONE : pc.has(j) ? neg(M[pc.get(j)!][f]) : ZERO)));
  return { kind: "infinite", particular, free, dirs };
}

// ---------- presets ----------

export interface Preset {
  label: string;
  rows: string[][];
  rule: Rule;
  arith: Arith;
}

export const PRESETS: Record<string, Preset> = {
  unique: {
    label: "Unique solution",
    rows: [
      ["2", "1", "-1", "8"],
      ["-3", "-1", "2", "-11"],
      ["-2", "1", "2", "-3"],
    ],
    rule: "first",
    arith: "exact",
  },
  free: {
    label: "Free variable",
    rows: [
      ["1", "2", "-1", "3"],
      ["2", "4", "1", "9"],
      ["1", "2", "2", "6"],
    ],
    rule: "first",
    arith: "exact",
  },
  inconsistent: {
    label: "No solution",
    rows: [
      ["1", "2", "-1", "3"],
      ["2", "4", "1", "9"],
      ["1", "2", "2", "7"],
    ],
    rule: "first",
    arith: "exact",
  },
  "zero-pivot": {
    label: "Zero pivot",
    rows: [
      ["0", "1", "-1", "1"],
      ["2", "1", "1", "5"],
      ["1", "-1", "3", "2"],
    ],
    rule: "first",
    arith: "exact",
  },
  "small-pivot": {
    label: "Small pivot",
    rows: [
      ["0.001", "1", "1", "2"],
      ["1", "1", "1", "3"],
      ["1", "2", "-1", "2"],
    ],
    rule: "first",
    arith: "sig3",
  },
};
export const PRESET_KEYS = Object.keys(PRESETS);

export const startPreset = (v: unknown): string => (typeof v === "string" && v in PRESETS ? v : "free");

export const parseRows = (rows: string[][]): Q[][] => rows.map((r) => r.map((t) => parseEntry(t)!));

/** The display string of an input entry: "−1" with a true minus. */
export const entryText = (t: string): string => t.replace(/^-/, "−");
