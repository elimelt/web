// Fourteen bars: the exact distance inside the bound from the labels.

import { CARDS, RIFFLES, clash, distance } from "./model.ts";

/** Two decimals, without a rounded 1.00 for something below 1. */
const two = (v: number): string => (v >= 1 ? "1" : v >= 0.995 ? ".99+" : v.toFixed(v < 0.005 ? 3 : 2).replace(/^0/, ""));

export function render(): string {
  const columns = Array.from({ length: RIFFLES }, (_, i) => {
    const t = i + 1;
    const d = distance(CARDS, t);
    const c = clash(CARDS, t);
    return `<div class="rf-col"><div class="rf-plot"><span class="rf-bound" style="height:${(c * 100).toFixed(1)}%"></span><span class="rf-true" style="height:${(d * 100).toFixed(1)}%"></span></div><b>${t}</b><span class="rf-d">${two(d)}</span><span class="rf-c">${two(c)}</span></div>`;
  }).join("");
  const words = Array.from({ length: RIFFLES }, (_, i) => `${i + 1}: ${distance(CARDS, i + 1).toFixed(3)}, at most ${clash(CARDS, i + 1).toFixed(3)}`).join("; ");
  return `<p class="rf-legend"><span class="rf-true">exact distance from a uniformly random order</span> <span class="rf-bound">bound: probability that two labels are equal</span></p>
<div class="rf-chart" role="img" aria-label="Distance of a deck of ${CARDS} cards from a uniformly random order after each number of riffles, and the bound from the labels. ${words}"><div class="rf-cols" aria-hidden="true">${columns}</div></div>
<p class="rf-unit" aria-hidden="true">riffles of ${CARDS} cards</p>`;
}
