// The race as markup: two operands, and under each column the time its sum bit
// settles, all on one scale with 10,000 random additions beside it.

import { hex, race, W, WORST, type Race } from "./model.ts";
import times from "./times.json" with { type: "json" };

export const END = WORST.ripple;
/** Random bits, but for 24 columns in the middle where b is made to differ from a. */
export const START: [bigint, bigint] = [0xe148ccd9d2a8c7f5n, 0x2575f3262d468baen];

/** The carry out stands apart, left of the 64 columns. */
export const GAP = 2.5;
export const WIDE = W + GAP;
const col = (i: number): number => (i === W ? 0 : GAP + W - 1 - i);
const n1 = (v: number): string => String(Math.round(v * 100) / 100);

export const barsPath = (at: number[]): string => at.map((t, i) => `M${n1(col(i) + 0.08)} 0h.84v${n1(t)}h-.84z`).join("");
export const ticksPath = (at: number[]): string => at.map((t, i) => `M${n1(col(i))} ${n1(t - 1)}h1v1.3h-1z`).join("");

/** The cells of a row whose bit is set in n. */
export function cells(n: bigint): string {
  let d = "";
  for (let i = 0; i < W; i++) if ((n >> BigInt(i)) & 1n) d += `M${n1(col(i) + 0.08)} 0h.84v1h-.84z`;
  return d;
}

export const most = (at: number[]): number => Math.max(...at);

export function readout(r: Race): string {
  return `<span class="cr-ripple"><b>${most(r.ripple)}</b> ripple</span><span class="cr-ks"><b>${most(r.ks)}</b> Kogge–Stone</span>`;
}

const row = (name: string, n: bigint, title: string): string =>
  `<span class="cr-name${name === "≠" ? " cr-ne" : ""}" title="${title}">${name}</span><svg class="cr-bits cr-${name === "≠" ? "differ" : name}" data-row="${name}" viewBox="0 0 ${WIDE} 1" preserveAspectRatio="none" aria-hidden="true"><path class="cr-zero" d="${cells((1n << BigInt(W)) - 1n)}"/><path class="cr-one" data-part="${name === "≠" ? "differ" : name}-bits" d="${cells(n)}"/></svg>`;

const field = (name: string, n: bigint): string =>
  `<label>${name} = 0x<input type="text" name="${name}" value="${hex(n)}" size="16" maxlength="24" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="${name}, 64 bits in hexadecimal" disabled></label>`;

export function render(): string {
  const [a, b] = START;
  const r = race(a, b);
  const top = Math.max(...times.map(([, c]) => c));
  const hist = times.map(([t, c]) => `<rect x="0" y="${t - 0.92}" width="${n1((100 * c) / top)}" height=".84"/>`).join("");
  const pct = (t: number): string => `${n1((100 * t) / END)}%`;
  const ks = WORST["kogge-stone"];
  return `<div class="cr-numbers">${field("a", a)}${field("b", b)}<button type="button" name="random" disabled>Random pair</button></div>
<div class="cr-grid">
${row("a", a, "first number, highest bit on the left")}${row("b", b, "second number")}${row("≠", a ^ b, "columns where a and b differ")}
<p class="cr-head">ripple, 10,000 random pairs</p>
<div class="cr-axis" aria-hidden="true"><span class="cr-ks" style="top:${pct(ks)}">${ks}</span><span style="top:100%">${END}</span></div>
<div class="cr-plot"><svg viewBox="0 0 ${WIDE} ${END}" preserveAspectRatio="none" aria-hidden="true"><path class="cr-bars" data-part="bars" d="${barsPath(r.ripple)}"/><path class="cr-ticks" data-part="ticks" d="${ticksPath(r.ks)}"/></svg><i class="cr-line cr-ksline" style="top:${pct(ks)}"></i><p class="cr-now" data-part="now" aria-live="polite">${readout(r)}</p></div>
<div class="cr-hist"><svg viewBox="0 0 100 ${END}" preserveAspectRatio="none" aria-hidden="true">${hist}</svg><i class="cr-line cr-ksline" style="top:${pct(ks)}"></i><i class="cr-line cr-this" data-part="this" style="top:${pct(most(r.ripple))}"></i></div>
</div>
<p class="cr-key">Time runs down, one unit per gate. <span class="cr-ripple">Bars</span>: when each sum bit of the ripple-carry adder settles, with the last carry on the far left. <span class="cr-ks">Dashes</span>: the same for Kogge–Stone. ≠ marks the columns where a and b differ.</p>`;
}
