// One row a format: its bits at one size, so that BF16 lines up with the start of FP32.

import { FORMATS, LONGEST, read, store, type Format, type Stored } from "./model.ts";

export const START = "0.1";

const minus = (s: string): string => s.replace(/-/g, "\u2212");

/** A number in at most `digits` digits, with a power of ten when it is very large or small. */
export function show(v: number, digits: number): string {
  if (v === 0) return "0";
  if (!Number.isFinite(v)) return v > 0 ? "\u221e" : "\u2212\u221e";
  const size = Math.abs(v);
  if (size >= 1e-4 && size < 1e9) return minus(String(Number(v.toPrecision(digits))));
  const [m, e] = v.toExponential(digits - 1).split("e");
  return `${minus(String(Number(m)))} × 10<sup>${minus(String(Number(e)))}</sup>`;
}

export function off(s: Stored): string {
  if (s.kind === "exact") return "exact";
  if (s.kind === "infinity") return "too large";
  if (s.kind === "zero") return "too small";
  const e = s.error * 100;
  const text = e >= 0.001 ? `${Number(e.toPrecision(2))}%` : `${show(e, 2)}%`;
  return s.kind === "limit" ? `the largest, ${text} off` : `${text} off`;
}

const DIGITS: Record<string, number> = { FP64: 17, FP32: 9, BF16: 5, FP16: 6, FP8: 4 };

export function rowHtml(f: Format, text: string): string {
  const s = store(read(text)!, f);
  const cells = s.bits.map((bits, i) => `<span class="ff-${["sign", "exponent", "fraction"][i]}" style="--n:${bits.length}">${[...bits].map((b) => (b === "1" ? "<i></i>" : "<i class=\"ff-0\"></i>")).join("")}</span>`).join("");
  return `<p class="ff-head"><b>${f.name}</b> <span class="ff-value">${show(s.value, DIGITS[f.name])}</span> <span class="ff-off">${off(s)}</span></p><div class="ff-bits" role="img" aria-label="Sign ${s.bits[0]}, exponent ${s.bits[1]}, fraction ${s.bits[2]}">${cells}</div>`;
}

export const rowsHtml = (text: string): string => FORMATS.map((f) => rowHtml(f, text)).join("");

export function render(): string {
  return `<label class="ff-number"><span>Number</span><input type="text" name="number" value="${START}" maxlength="${LONGEST}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="Number to store, a decimal such as 0.1 or 1e-8" disabled></label>
<div class="ff-rows" data-part="rows">${rowsHtml(START)}</div>
<p class="ff-key"><span class="ff-k-sign">sign</span> <span class="ff-k-exponent">exponent</span> <span class="ff-k-fraction">fraction</span> A filled cell is a 1. <span data-part="problem" role="status"></span></p>`;
}
