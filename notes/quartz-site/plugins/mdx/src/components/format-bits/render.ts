// Markup for the format bits figure: the bit cells of one code, split into
// sign, exponent and mantissa, the value they encode, a box that rounds a
// typed real number to the nearest code, a shared power-of-two block scale,
// and two number lines (linear and log) of every positive value the format
// can represent. The build renders the starting state; the client redraws
// the same parts from these functions.

import { esc, num } from "../../shared/format";
import {
  FORMATS,
  FORMAT_IDS,
  SCALE_MAX,
  SCALE_MIN,
  decode,
  encode,
  maxFinite,
  minPositive,
  positiveGrid,
  type Format,
  type FormatId,
} from "./model";

export interface State {
  fmt: FormatId;
  code: number;
  /** Exponent k of the shared block scale 2^k. */
  scale: number;
  /** The reader's typed number, or "" when none. */
  typed: string;
}

export function initialState(props: { format?: string; value?: string | number } = {}): State {
  const fmt = (FORMAT_IDS as string[]).includes(String(props.format)) ? (props.format as FormatId) : "e4m3";
  const typed = props.value === undefined ? "0.3" : String(props.value);
  const x = parseReal(typed);
  return { fmt, code: x === null ? 0x38 : encode(FORMATS[fmt], x).code, scale: 0, typed };
}

/** Parses the reader's number: decimals, exponents, a leading minus or the Unicode minus. */
export function parseReal(s: string): number | null {
  const t = s.trim().replace(/\u2212/g, "-").replace(/,/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** A compact number: exact for small binary fractions, else 4 significant digits. */
export function fmtValue(v: number): string {
  if (Number.isNaN(v)) return "NaN";
  if (v === Infinity) return "∞";
  if (v === -Infinity) return "−∞";
  if (v === 0) return Object.is(v, -0) ? "−0" : "0";
  const a = Math.abs(v);
  let s: string;
  if (a >= 1e7 || a < 1e-3) s = v.toExponential(3).replace(/\.?0+e/, "e").replace("e+", "e");
  else {
    const exact = String(v);
    s = exact.length <= 11 ? exact : String(Number(v.toPrecision(5)));
  }
  return s.replace("-", "−");
}

const pow2Label = (e: number): string => (e === 0 ? "1" : `2<tspan dy="-4" font-size="0.75em">${e < 0 ? "−" : ""}${Math.abs(e)}</tspan>`);
const sup = (e: number): string => `<sup>${e < 0 ? "−" : ""}${Math.abs(e)}</sup>`;

// ---- Bits.

function fieldOf(f: Format, bit: number): "sign" | "exp" | "man" {
  if (bit === f.bits - 1) return "sign";
  if (f.kind === "float" && bit >= f.man) return "exp";
  return "man";
}

export function bitsHtml(s: State, disabled: boolean): string {
  const f = FORMATS[s.fmt];
  const cells: string[] = [];
  const groups: { field: string; label: string; n: number }[] = [];
  for (let b = f.bits - 1; b >= 0; b--) {
    const field = fieldOf(f, b);
    const last = groups[groups.length - 1];
    if (last && last.field === field) last.n++;
    else
      groups.push({
        field,
        label: field === "sign" ? "sign" : field === "exp" ? "exponent" : f.kind === "int" ? "magnitude (two's complement)" : "mantissa",
        n: 1,
      });
    const on = (s.code >> b) & 1;
    cells.push(
      `<button type="button" class="format-bits-bit format-bits-${field}" name="bit" data-bit="${b}" aria-pressed="${on ? "true" : "false"}" aria-label="Bit ${b} (${field === "exp" ? "exponent" : field === "man" ? (f.kind === "int" ? "value" : "mantissa") : "sign"}), ${on}"${disabled ? " disabled" : ""}>${on}</button>`,
    );
  }
  const labels = groups
    .map((g) => `<span class="format-bits-field format-bits-${g.field}" style="grid-column: span ${g.n}">${g.n === 1 && g.field !== "sign" ? g.label.slice(0, 3) : g.label}</span>`)
    .join("");
  return `<div class="format-bits-cells" style="--format-bits-n: ${f.bits}">${labels}${cells.join("")}</div>`;
}

/** The value written out from its fields, as HTML. */
export function formulaHtml(s: State): string {
  const f = FORMATS[s.fmt];
  const d = decode(f, s.code);
  const hex = `0x${d.code.toString(16).toUpperCase().padStart(f.bits / 4, "0")}`;
  const scaled = d.value * 2 ** s.scale;
  const scalePart = s.scale === 0 ? "" : ` × 2${sup(s.scale)}`;
  const signPart = d.sign ? "−" : "";
  let body: string;
  if (f.kind === "int") {
    body = d.sign ? `−2${sup(7)} + ${d.code & 0x7f}` : `${d.code}`;
    body = `${body}${scalePart}`;
  } else if (d.kind === "nan") {
    body = f.special === "ieee" ? "exponent all ones, mantissa nonzero: NaN" : "S.1111.111 is the only NaN pattern";
  } else if (d.kind === "inf") {
    body = "exponent all ones, mantissa zero: infinity";
  } else if (d.kind === "zero") {
    body = `${signPart}0`;
  } else {
    const manBits = d.manField.toString(2).padStart(f.man, "0");
    const lead = d.kind === "subnormal" ? "0" : "1";
    const e = d.kind === "subnormal" ? 1 - f.bias : d.expField - f.bias;
    body = `${signPart}2${sup(e)} × ${lead}.${manBits}<sub>2</sub>${scalePart}`;
  }
  const kind = d.kind === "int" ? "integer" : d.kind;
  return `<code class="format-bits-hex">${hex}</code> <span class="format-bits-kind">${kind}</span> <span class="format-bits-eq">${body} = <strong>${fmtValue(scaled)}</strong></span>`;
}

/** The typed number's rounding, as HTML. */
export function roundingHtml(s: State): string {
  const f = FORMATS[s.fmt];
  const x = parseReal(s.typed);
  if (s.typed.trim() === "") return "Type a number to round it to the nearest code.";
  if (x === null) return "Not a number this box reads (try 0.3, −12 or 1e-3).";
  const k = 2 ** s.scale;
  const enc = encode(f, x / k);
  const v = decode(f, enc.code).value * k;
  if (!Number.isFinite(v)) return `${fmtValue(x)} is beyond the largest finite value and rounds to ${fmtValue(v)}.`;
  const err = v - x;
  const rel = x === 0 ? 0 : Math.abs(err / x);
  const over = enc.overflow ? ` It is beyond the largest finite value, ${fmtValue(maxFinite(f).value * k)}, and saturates.` : "";
  const under = v === 0 && x !== 0 ? " It is below half the smallest subnormal and flushes to zero." : "";
  const relText = x === 0 ? "" : ` (${rel < 1e-4 && rel > 0 ? rel.toExponential(1) : num(rel * 100, rel < 0.1 ? 2 : 1) + "%"})`;
  return `${fmtValue(x)} rounds to <strong>${fmtValue(v)}</strong>, error ${err >= 0 ? "+" : "−"}${fmtValue(Math.abs(err))}${relText}.${over}${under}`;
}

// ---- Number lines.

/** Desktop and phone widths of the number lines; both are rendered and CSS shows one. */
export const WIDTHS = [640, 340] as const;
const ML = 14;
const MR = 14;
export const ROW1 = 40;
export const ROW2 = 112;
export const H = 150;

export interface Lines {
  grid: { code: number; value: number }[];
  max: number;
  lo: number;
  hi: number;
  xLin: (v: number) => number;
  xLog: (v: number) => number;
}

export function lines(s: State, W: number = WIDTHS[0]): Lines {
  const f = FORMATS[s.fmt];
  const k = 2 ** s.scale;
  const grid = positiveGrid(f).map((g) => ({ code: g.code, value: g.value * k }));
  const max = grid[grid.length - 1].value;
  const lo = Math.log2(minPositive(f) * k);
  const hi = Math.log2(max);
  const span = W - ML - MR;
  return {
    grid,
    max,
    lo,
    hi,
    xLin: (v: number) => ML + (Math.min(Math.abs(v), max) / max) * span,
    xLog: (v: number) => ML + ((Math.log2(Math.abs(v)) - lo) / (hi - lo)) * span,
  };
}

export function svg(s: State, W: number = WIDTHS[0]): string {
  const f = FORMATS[s.fmt];
  const L = lines(s, W);
  const narrow = W < 500;
  const d = decode(f, s.code);
  const cur = d.value * 2 ** s.scale;
  const out: string[] = [];
  out.push(`<text class="format-bits-axis-title" x="${ML}" y="${ROW1 - 22}">linear scale</text>`);
  out.push(`<text class="format-bits-axis-title" x="${ML}" y="${ROW2 - 22}">log scale</text>`);
  for (const y of [ROW1, ROW2]) out.push(`<line class="format-bits-base" x1="${ML}" x2="${W - MR}" y1="${y}" y2="${y}"/>`);
  const lin: string[] = [];
  const log: string[] = [];
  for (const g of L.grid) {
    const x = L.xLin(g.value);
    lin.push(`M${x.toFixed(2)} ${ROW1 - 7}v14`);
    if (g.value > 0) {
      const xl = L.xLog(g.value);
      log.push(`M${xl.toFixed(2)} ${ROW2 - 7}v14`);
    }
  }
  out.push(`<path class="format-bits-tick" d="${lin.join("")}"/>`, `<path class="format-bits-tick" d="${log.join("")}"/>`);
  // Linear labels at 0, max/2, max; log labels at whole powers of two, thinned to at most 9.
  for (const [v, anchor] of [[0, "start"], [L.max / 2, "middle"], [L.max, "end"]] as const) {
    out.push(`<text class="format-bits-lab" x="${L.xLin(v)}" y="${ROW1 + 22}" text-anchor="${anchor}">${fmtValue(v)}</text>`);
  }
  const e0 = Math.ceil(L.lo);
  const e1 = Math.floor(L.hi);
  const every = Math.max(1, Math.ceil((e1 - e0 + 1) / (narrow ? 5 : 8)));
  for (let e = e0; e <= e1; e++) {
    if ((e - e0) % every) continue;
    const x = L.xLog(2 ** e);
    out.push(`<text class="format-bits-lab" x="${x}" y="${ROW2 + 22}" text-anchor="middle">${pow2Label(e)}</text>`);
  }
  // The typed number, if it parses.
  const x = parseReal(s.typed);
  if (x !== null && x !== 0) {
    const xl = L.xLin(x);
    out.push(`<path class="format-bits-typed" d="M${xl} ${ROW1 + 9}l-4 6h8z"/>`);
    if (Math.abs(x) >= 2 ** L.lo && Math.abs(x) <= L.max) out.push(`<path class="format-bits-typed" d="M${L.xLog(x)} ${ROW2 + 9}l-4 6h8z"/>`);
  }
  // The current code.
  if (Number.isFinite(cur)) {
    const xl = L.xLin(cur);
    out.push(`<path class="format-bits-cur" d="M${xl} ${ROW1 - 9}l-5 -8h10z"/><line class="format-bits-curline" x1="${xl}" x2="${xl}" y1="${ROW1 - 9}" y2="${ROW1 + 9}"/>`);
    if (cur !== 0) {
      const xg = L.xLog(cur);
      out.push(`<path class="format-bits-cur" d="M${xg} ${ROW2 - 9}l-5 -8h10z"/><line class="format-bits-curline" x1="${xg}" x2="${xg}" y1="${ROW2 - 9}" y2="${ROW2 + 9}"/>`);
    }
  }
  // Hit areas: each row is one slider over the codes.
  const label = `Representable values; the current code is ${fmtValue(cur)}`;
  for (const [row, y] of [["lin", ROW1], ["log", ROW2]] as const) {
    out.push(
      `<rect class="format-bits-hit" data-row="${row}" x="${ML - 6}" y="${y - 20}" width="${W - ML - MR + 12}" height="40" tabindex="0" role="slider" aria-label="${esc(label)} (${row === "lin" ? "linear" : "log"} axis)" aria-valuemin="${-L.max}" aria-valuemax="${L.max}" aria-valuenow="${Number.isFinite(cur) ? cur : 0}" aria-valuetext="${esc(fmtValue(cur))}"/>`,
    );
  }
  return `<svg class="format-bits-svg format-bits-w${W}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Every positive value of ${esc(f.label)}">${out.join("")}</svg>`;
}

export const plots = (s: State): string => WIDTHS.map((w) => svg(s, w)).join("");

/** How the codes are spread: the share of positive finite values below 1/16 of the largest, and the top gap. */
export function spreadText(s: State): string {
  const L = lines(s);
  const pos = L.grid.filter((g) => g.value > 0);
  const low = pos.filter((g) => g.value < L.max / 16).length;
  const topGap = L.max - pos[pos.length - 2].value;
  const bottomGap = pos[0].value;
  return `${pos.length} positive finite values; ${low} of them (${Math.round((100 * low) / pos.length)}%) lie below 1/16 of the largest. Spacing runs from ${fmtValue(bottomGap)} at the bottom to ${fmtValue(topGap)} at the top.`;
}

export function scaleHtml(s: State): string {
  return `2<sup>${s.scale < 0 ? "−" : ""}${Math.abs(s.scale)}</sup> = ${fmtValue(2 ** s.scale)}`;
}

const CAPTION =
  "Computed in your browser from bit-exact decoders. Click a bit to flip it, click or use the arrow keys on a number line to move to a neighbouring code, or type a number to round it to the nearest code (ties to even). E4M3 and E2M1 have no infinities and saturate at their largest value; E5M2 follows IEEE 754. The shared scale multiplies every code by the same power of two, as the E8M0 scale of an MX block does. The lines show positive values; negative codes mirror them.";

export function render(props: { format?: string; value?: string | number } = {}): string {
  const s = initialState(props);
  const fmtButtons = FORMAT_IDS.map(
    (id) => `<button type="button" name="fmt" value="${id}" aria-pressed="${id === s.fmt}" disabled>${esc(FORMATS[id].label)}</button>`,
  ).join("");
  return [
    `<figure class="format-bits" data-format="${s.fmt}">`,
    `<div class="format-bits-formats" role="group" aria-label="Format">${fmtButtons}</div>`,
    `<div class="format-bits-code" data-part="bits">${bitsHtml(s, true)}</div>`,
    `<p class="format-bits-formula" data-part="formula" aria-live="polite">${formulaHtml(s)}</p>`,
    `<div class="format-bits-row">`,
    `<label class="format-bits-type"><span>Round</span><input type="text" name="typed" value="${esc(s.typed)}" inputmode="decimal" spellcheck="false" autocomplete="off" size="9" disabled></label>`,
    `<span class="format-bits-scale" role="group" aria-label="Shared block scale"><span>shared scale</span><button type="button" name="scale-down" aria-label="Halve the shared scale" disabled>−</button><output name="scale" data-part="scale">${scaleHtml(s)}</output><button type="button" name="scale-up" aria-label="Double the shared scale" disabled>+</button></span>`,
    `</div>`,
    `<p class="format-bits-round" data-part="round">${roundingHtml(s)}</p>`,
    `<div class="format-bits-plot" data-part="plot">${plots(s)}</div>`,
    `<p class="format-bits-spread" data-part="spread">${spreadText(s)}</p>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}

export { SCALE_MAX, SCALE_MIN };
