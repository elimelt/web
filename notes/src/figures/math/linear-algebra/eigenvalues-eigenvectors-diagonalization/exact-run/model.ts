// "Add the last two", from 1 and a typed decimal, in exact arithmetic: every
// number is a whole multiple of 10^-d, so BigInts hold them without error.

export const LAST = 120; // steps drawn
export const GOAL = 100;
export const START = "-0.6180339887498949"; // what Python prints for (1 - 5**0.5) / 2
export const MAX_CHARS = 130;

export interface Run {
  /** Decimals typed. */
  digits: number;
  terms: { log: number; negative: boolean }[]; // log10 of the size, -Infinity for 0
  /** The step with the smallest number. */
  turn: number;
  /** log10 of the two pieces' sizes at step 0. */
  growing: number;
  shrinking: number;
}

const abs = (x: bigint): bigint => (x < 0n ? -x : x);

/** log10 of |x| / 10^d. */
function log10(x: bigint, d: number): number {
  const s = abs(x).toString();
  return x === 0n ? -Infinity : Math.log10(Number(s.slice(0, 16)) / 10 ** (Math.min(16, s.length) - 1)) + s.length - 1 - d;
}

/** The root of 5 as an integer: floor(sqrt(5) * 10^n). */
export function root5(n: number): bigint {
  const x = 5n * 10n ** BigInt(2 * n);
  let r = 10n ** BigInt(n + 1);
  for (let next = (r + x / r) / 2n; next < r; next = (r + x / r) / 2n) r = next;
  return r;
}

const P = 200; // decimals carried for the size of the pieces
const TEN = 10n ** BigInt(P);
const ROOT = root5(P);
const PSI = (TEN - ROOT) / 2n;
export const LOG_PHI = Math.log10((1 + Math.sqrt(5)) / 2);

/** (1 - sqrt 5) / 2 rounded to n decimals. */
export function psi(n: number): string {
  if (n === 0) return "-1";
  const unit = 10n ** BigInt(P - n);
  const q = (-PSI + unit / 2n) / unit;
  return `-0.${q.toString().padStart(n, "0")}`;
}

/** Splits a typed decimal into a whole number over 10^digits, or null if it isn't one. */
export function parse(text: string): { whole: bigint; digits: number } | null {
  const m = /^([-+\u2212]?)(\d*)(?:\.(\d*))?$/.exec(text.trim());
  if (!m || text.length > MAX_CHARS || !(m[2] || m[3])) return null;
  const size = BigInt((m[2] || "0") + (m[3] ?? ""));
  return { whole: m[1] && m[1] !== "+" ? -size : size, digits: (m[3] ?? "").length };
}

export function run(text: string): Run | null {
  const start = parse(text);
  if (!start) return null;
  const { whole, digits } = start;
  const s = [10n ** BigInt(digits), whole];
  // Each digit buys fewer than 3 steps before the numbers grow for good.
  while (s.length <= LAST + 3 * digits) s.push(s[s.length - 1] + s[s.length - 2]);
  let turn = 0;
  s.forEach((x, k) => {
    if (abs(x) < abs(s[turn])) turn = k;
  });
  // 1 = c + d and b = c phi + d psi, so c = (b - psi) / sqrt 5.
  const c = ((whole * 10n ** BigInt(P - digits) - PSI) * TEN) / ROOT;
  return { digits, terms: s.slice(0, Math.max(LAST, turn) + 1).map((x) => ({ log: log10(x, digits), negative: x < 0n })), turn, growing: log10(c, P), shrinking: log10(TEN - c, P) };
}
