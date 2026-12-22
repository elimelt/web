// Bit-exact decoders and round-to-nearest-even encoders for the low-precision
// formats in the quantization note: FP8 E4M3 and E5M2 (Micikevicius et al.
// 2022, and the OCP 8-bit floating point spec), FP4 E2M1 (OCP Microscaling
// spec), and two's-complement INT8. A shared power-of-two block scale, as in
// the MX formats' E8M0 scale, multiplies every value of a format.
//
// Conventions:
// - E4M3 has no infinities; S.1111.111 is NaN, so its largest finite value is
//   448. E5M2 follows IEEE 754: S.11111.00 is infinity, S.11111.xx is NaN.
// - E2M1 has neither; all 16 codes are finite.
// - Encoding rounds to nearest, ties to even. A value past the largest finite
//   one saturates in E4M3, E2M1 and INT8 (the "satfinite" conversion the MX
//   spec and most kernels use) and overflows to infinity in E5M2 (IEEE).

export type FormatId = "e4m3" | "e5m2" | "int8" | "e2m1";

export interface Format {
  id: FormatId;
  label: string;
  bits: number;
  /** Exponent and mantissa widths; 0 and bits−1 for INT8. */
  exp: number;
  man: number;
  bias: number;
  kind: "float" | "int";
  /** E5M2 has IEEE infinities and NaNs; E4M3 has one NaN pattern per sign; E2M1 none. */
  special: "ieee" | "nan-only" | "none";
}

export const FORMATS: Record<FormatId, Format> = {
  e4m3: { id: "e4m3", label: "FP8 E4M3", bits: 8, exp: 4, man: 3, bias: 7, kind: "float", special: "nan-only" },
  e5m2: { id: "e5m2", label: "FP8 E5M2", bits: 8, exp: 5, man: 2, bias: 15, kind: "float", special: "ieee" },
  int8: { id: "int8", label: "INT8", bits: 8, exp: 0, man: 7, bias: 0, kind: "int", special: "none" },
  e2m1: { id: "e2m1", label: "FP4 E2M1", bits: 4, exp: 2, man: 1, bias: 1, kind: "float", special: "none" },
};
export const FORMAT_IDS: FormatId[] = ["e4m3", "e5m2", "int8", "e2m1"];

export type CodeKind = "zero" | "subnormal" | "normal" | "inf" | "nan" | "int";

export interface Decoded {
  code: number;
  sign: number;
  /** The raw exponent and mantissa fields (for INT8, mantissa holds the low seven bits). */
  expField: number;
  manField: number;
  kind: CodeKind;
  /** The value before the block scale. */
  value: number;
}

const pow2 = (e: number): number => 2 ** e;

export function decode(f: Format, code: number): Decoded {
  const n = f.bits;
  code &= (1 << n) - 1;
  const sign = code >> (n - 1);
  if (f.kind === "int") {
    const value = sign ? code - (1 << n) : code;
    return { code, sign, expField: 0, manField: code & ((1 << (n - 1)) - 1), kind: value === 0 ? "zero" : "int", value };
  }
  const expField = (code >> f.man) & ((1 << f.exp) - 1);
  const manField = code & ((1 << f.man) - 1);
  const s = sign ? -1 : 1;
  const expMax = (1 << f.exp) - 1;
  if (f.special === "ieee" && expField === expMax) {
    return { code, sign, expField, manField, kind: manField === 0 ? "inf" : "nan", value: manField === 0 ? s * Infinity : NaN };
  }
  if (f.special === "nan-only" && expField === expMax && manField === (1 << f.man) - 1) {
    return { code, sign, expField, manField, kind: "nan", value: NaN };
  }
  if (expField === 0) {
    const value = s * manField * pow2(1 - f.bias - f.man);
    return { code, sign, expField, manField, kind: manField === 0 ? "zero" : "subnormal", value };
  }
  const value = s * (pow2(f.man) + manField) * pow2(expField - f.bias - f.man);
  return { code, sign, expField, manField, kind: "normal", value };
}

/** The largest finite value and its code (positive sign). */
export function maxFinite(f: Format): { code: number; value: number } {
  let best = { code: 0, value: 0 };
  for (let c = 0; c < 1 << (f.bits - 1); c++) {
    const v = decode(f, c).value;
    if (Number.isFinite(v) && v > best.value) best = { code: c, value: v };
  }
  return best;
}

/** The smallest positive value (a subnormal for the floats). */
export const minPositive = (f: Format): number => (f.kind === "int" ? 1 : pow2(1 - f.bias - f.man));

/** Round half to even, for a non-negative real. */
function rne(x: number): number {
  const fl = Math.floor(x);
  const d = x - fl;
  if (d > 0.5) return fl + 1;
  if (d < 0.5) return fl;
  return fl % 2 === 0 ? fl : fl + 1;
}

export interface Encoded {
  code: number;
  /** True when the input was beyond the largest finite value (saturated, or infinity in E5M2). */
  overflow: boolean;
}

/** Round-to-nearest-even encoding of a real number (before any block scale). */
export function encode(f: Format, x: number): Encoded {
  const n = f.bits;
  const signBit = 1 << (n - 1);
  if (f.kind === "int") {
    if (Number.isNaN(x)) return { code: 0, overflow: false };
    const lo = -(1 << (n - 1));
    const hi = (1 << (n - 1)) - 1;
    const r = x < 0 ? -rne(-x) : rne(x);
    const v = Math.min(hi, Math.max(lo, r)) || 0;
    return { code: v < 0 ? v + (1 << n) : v, overflow: r > hi || r < lo };
  }
  const max = maxFinite(f);
  if (Number.isNaN(x)) {
    if (f.special === "none") return { code: 0, overflow: false };
    return { code: f.special === "ieee" ? (((1 << f.exp) - 1) << f.man) | 1 : (1 << (n - 1)) - 1, overflow: false };
  }
  const sign = x < 0 || Object.is(x, -0) ? signBit : 0;
  const a = Math.abs(x);
  const emin = 1 - f.bias;
  let mag: number;
  if (a === Infinity) {
    mag = Infinity;
  } else if (a < pow2(emin)) {
    // Subnormal range: a fixed quantum. A result of 2^man is the smallest normal, which the code arithmetic gives for free.
    mag = rne(a / pow2(emin - f.man));
  } else {
    let e = Math.floor(Math.log2(a));
    while (pow2(e) > a) e--;
    while (pow2(e + 1) <= a) e++;
    let m = rne(a / pow2(e - f.man));
    if (m === pow2(f.man + 1)) {
      e += 1;
      m = pow2(f.man);
    }
    mag = ((e + f.bias) << f.man) | (m - pow2(f.man));
  }
  if (mag > max.code) {
    if (f.special === "ieee") return { code: sign | (((1 << f.exp) - 1) << f.man), overflow: true };
    return { code: sign | max.code, overflow: true };
  }
  return { code: sign | mag, overflow: false };
}

/** Every finite non-negative value of a format, ascending, with its code. */
export function positiveGrid(f: Format): { code: number; value: number }[] {
  const out: { code: number; value: number }[] = [];
  for (let c = 0; c < 1 << (f.bits - 1); c++) {
    const v = decode(f, c).value;
    if (Number.isFinite(v)) out.push({ code: c, value: v });
  }
  return out.sort((a, b) => a.value - b.value);
}

/** Counts of codes by kind, over all 2^bits codes. */
export function census(f: Format): Record<CodeKind, number> {
  const out: Record<CodeKind, number> = { zero: 0, subnormal: 0, normal: 0, inf: 0, nan: 0, int: 0 };
  for (let c = 0; c < 1 << f.bits; c++) out[decode(f, c).kind]++;
  return out;
}

/** The gap from a finite value to the next larger representable magnitude, or null at the top. */
export function gapAbove(f: Format, code: number): number | null {
  const d = decode(f, code);
  if (!Number.isFinite(d.value)) return null;
  const grid = positiveGrid(f);
  const a = Math.abs(d.value);
  const i = grid.findIndex((g) => g.value === a);
  return i >= 0 && i + 1 < grid.length ? grid[i + 1].value - a : null;
}

export const SCALE_MIN = -12;
export const SCALE_MAX = 12;
