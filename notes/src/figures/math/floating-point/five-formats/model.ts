// A decimal number rounded to five binary formats, in exact arithmetic. No DOM.

export interface Format {
  name: string;
  exponent: number;
  fraction: number;
}
export const FORMATS: Format[] = [
  { name: "FP64", exponent: 11, fraction: 52 },
  { name: "FP32", exponent: 8, fraction: 23 },
  { name: "BF16", exponent: 8, fraction: 7 },
  { name: "FP16", exponent: 5, fraction: 10 },
  { name: "FP8", exponent: 4, fraction: 3 },
];

export interface Ratio {
  negative: boolean;
  n: bigint;
  d: bigint;
}
const abs = (x: bigint): bigint => (x < 0n ? -x : x);

export const LONGEST = 24;

/** A decimal such as -0.1 or 6e-8 as a fraction, or null. */
export function read(text: string): Ratio | null {
  const m = /^([-+\u2212]?)(\d*)\.?(\d*)(?:e([-+\u2212]?\d{1,3}))?$/i.exec(text.trim());
  if (!m || !(m[2] + m[3])) return null;
  const shift = Number((m[4] ?? "0").replace("\u2212", "-")) - m[3].length;
  const digits = BigInt(m[2] + m[3]);
  const ten = 10n ** BigInt(Math.abs(shift));
  return { negative: m[1] === "-" || m[1] === "\u2212", n: shift < 0 ? digits : digits * ten, d: shift < 0 ? ten : 1n };
}

const pow2 = (e: number): [bigint, bigint] => (e >= 0 ? [1n << BigInt(e), 1n] : [1n, 1n << BigInt(-e)]);

/** The largest e with 2 ** e <= n / d. */
function log2(n: bigint, d: bigint): number {
  let e = n.toString(2).length - d.toString(2).length;
  const [a, b] = pow2(e);
  if (n * b < d * a) e--;
  return e;
}

export interface Stored {
  /** Sign, exponent and fraction, one character a bit. */
  bits: [string, string, string];
  value: number;
  kind: "exact" | "rounded" | "subnormal" | "zero" | "infinity" | "limit";
  /** |stored - x| / |x|, if x isn't 0 and the result is finite. */
  error: number;
}

/** x in the format, rounded to nearest with ties to even. FP8 is E4M3, which has no infinity: it stops at 448. */
export function store(x: Ratio, f: Format): Stored {
  const bias = 2 ** (f.exponent - 1) - 1;
  const lowest = 1 - bias;
  const small = f.name === "FP8";
  const top = (1n << BigInt(f.exponent)) - 1n;
  const done = (code: bigint, value: number, kind: Stored["kind"], error: number): Stored => {
    const all = code.toString(2).padStart(f.exponent + f.fraction, "0");
    return { bits: [x.negative ? "1" : "0", all.slice(0, f.exponent), all.slice(f.exponent)], value: x.negative ? -value : value, kind, error };
  };
  if (x.n === 0n) return done(0n, 0, "exact", 0);
  const e = Math.max(log2(x.n, x.d), lowest);
  const unit = e - f.fraction;
  // How many units x holds, to the nearest whole number.
  const [a, b] = pow2(-unit);
  const num = x.n * a;
  const den = x.d * b;
  let q = num / den;
  const rest = 2n * (num % den);
  if (rest > den || (rest === den && q % 2n === 1n)) q++;
  // Field and fraction together count up through every number of the format.
  const code = q + (BigInt(e - lowest) << BigInt(f.fraction));
  const limit = small ? (top << BigInt(f.fraction)) + 6n : (top << BigInt(f.fraction)) - 1n;
  if (code > limit) return small ? done(limit, 448, "limit", rel(448n * x.d - x.n, x.n)) : done(limit + 1n, Infinity, "infinity", NaN);
  const value = Number(q) * 2 ** Math.max(unit, -1074);
  const error = rel(q * den - num, num);
  const kind = q === 0n ? "zero" : error === 0 ? "exact" : code < 1n << BigInt(f.fraction) ? "subnormal" : "rounded";
  return done(code, value, kind, error);
}

/** |a / b| as a double, for whole numbers of any length. */
function rel(a: bigint, b: bigint): number {
  if (a === 0n) return 0;
  const n = abs(a);
  const d = abs(b);
  const shift = 60 - (n.toString(2).length - d.toString(2).length);
  const [s, t] = pow2(shift);
  return Number((n * s) / (d * t)) * 2 ** -shift;
}
