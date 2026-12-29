// A still: the layer's numbers by size, and under them the sizes four formats
// can store when one scale has to cover the largest.

import { CODES, LOUDEST, histogram, lost, place, reach } from "./model.ts";

const W = 1000;
const BINS = 70;
const x = (v: number): string => (place(v) * W).toFixed(1);
const NOTE: Record<string, string> = { INT8: "127 even steps", "FP8 E4M3": "8 steps in every doubling", INT4: "7 even steps", "FP4 E2M1": "2 steps in every doubling" };

export function share(s: number): string {
  return s > 0.99 ? `${(s * 100).toFixed(1)}%` : `${Math.round(s * 100)}%`;
}

export function render(X: ArrayLike<number>): string {
  const bins = histogram(X, BINS);
  const top = Math.max(...bins);
  const hist = bins.map((n, i) => (n ? `<rect x="${((i * W) / 72 + 1).toFixed(1)}" width="${(W / BINS - 2).toFixed(1)}" y="${(100 - (n / top) * 100).toFixed(1)}" height="${((n / top) * 100).toFixed(1)}"/>` : "")).join("");
  const loud = [2164, LOUDEST].map((v) => `<rect class="cr-loud" x="${(place(v) * W - 4).toFixed(1)}" y="78" width="8" height="22"/>`).join("");
  const rows = Object.keys(CODES)
    .map((name) => {
      const codes = reach(name);
      const zero = x(codes[0] / 2);
      const d = codes.map((c) => `M${x(c)} 0V20`).join("");
      return `<p class="cr-label"><b>${name}</b> ${NOTE[name]} <span>${share(lost(X, name))} lost</span></p><svg class="cr-codes" viewBox="0 0 ${W} 20" preserveAspectRatio="none" aria-hidden="true"><rect class="cr-zero" width="${zero}" height="20"/><path d="${d}"/></svg>`;
    })
    .join("");
  const ticks = [0.001, 0.01, 0.1, 1, 10, 100, 1000, 10000].map((v) => `<span style="left:${(place(v) * 100).toFixed(1)}%">${v.toLocaleString("en-US")}</span>`).join("");
  return `<p class="cr-label"><b>The 49,152 numbers</b> by size <span class="cr-two">2,164 and 7,784</span></p>
<svg class="cr-hist" viewBox="0 0 ${W} 100" preserveAspectRatio="none" role="img" aria-label="Most of the numbers lie between 0.01 and 5; two lie above 2,000.">${hist}${loud}</svg>
${rows}
<div class="cr-axis" aria-hidden="true">${ticks}</div>
<p class="cr-key">Every line is a size the format can store. In the shaded part, a number becomes zero.</p>`;
}
