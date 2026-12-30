// A still: the layer's numbers by size, and under them the sizes two 8-bit
// formats can store when one scale has to cover the largest.

import { histogram, lost, place, reach } from "./model.ts";

const W = 1000;
export const BINS = 70;
const x = (v: number): string => (place(v) * W).toFixed(1);
const ROWS = [["INT8", "127 even steps"], ["FP8 E4M3", "8 steps in every doubling"]];

export function share(s: number): string {
  return s > 0.99 ? `${(s * 100).toFixed(1)}%` : `${Math.round(s * 100)}%`;
}

export function render(X: ArrayLike<number>): string {
  const bins = histogram(X, BINS);
  const top = Math.max(...bins);
  const hist = bins.map((n, i) => (n ? `<rect x="${((i * W) / BINS + 1).toFixed(1)}" width="${(W / BINS - 2).toFixed(1)}" y="${(100 - (n / top) * 100).toFixed(1)}" height="${((n / top) * 100).toFixed(1)}"/>` : "")).join("");
  const eight = Array.from(X, Math.abs).sort((a, b) => b - a).slice(0, 8);
  const loud = eight.map((v, i) => `<rect class="cr-loud" x="${(place(v) * W - (i < 2 ? 4 : 2)).toFixed(1)}" y="${i < 2 ? 78 : 88}" width="${i < 2 ? 8 : 4}" height="${i < 2 ? 22 : 12}"/>`).join("");
  const rows = ROWS.map(([name, note]) => {
    const codes = reach(name);
    const zero = x(codes[0] / 2);
    const d = codes.map((c) => `M${x(c)} 0V20`).join("");
    return `<p class="cr-label"><b>${name}</b> ${note} <span>${share(lost(X, name))} rounded to zero</span></p><svg class="cr-codes" viewBox="0 0 ${W} 20" preserveAspectRatio="none" aria-hidden="true"><rect class="cr-zero" width="${zero}" height="20"/><path d="${d}"/></svg>`;
  }).join("");
  const ticks = [0.001, 0.01, 0.1, 1, 10, 100, 1000].map((v) => `<span style="left:${(place(v) * 100).toFixed(1)}%">${v.toLocaleString("en-US")}</span>`).join("");
  return `<p class="cr-label"><b>The 49,152 numbers</b> by size <span class="cr-two">the eight largest</span></p>
<svg class="cr-hist" viewBox="0 0 ${W} 100" preserveAspectRatio="none" role="img" aria-label="Most of the numbers lie between 0.01 and 5; six lie from 32 to 169 and two above 2,000.">${hist}${loud}</svg>
${rows}
<div class="cr-axis" aria-hidden="true">${ticks}</div>
<p class="cr-key">Each mark on the axis is ten times the one before. Every blue line is a size the format can store, and a number in the grey part becomes zero.</p>`;
}
