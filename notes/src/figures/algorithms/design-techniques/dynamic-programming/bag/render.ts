// Markup: one row of marks for every number of items decided, placed by the
// space left. Lines are the answers; a solid mark is reached by several ways.

import { W, WEIGHTS, count, layers } from "./model.ts";

const [COL, ROW, MARK] = [10, 40, 16];
const x = (space: number): number => (W - space + 0.5) * COL;

export function svgHtml(weights: number[]): string {
  const all = layers(weights);
  let lines = "";
  let one = "";
  let many = "";
  all.forEach((layer, i) => {
    for (const [space, ways] of layer) {
      const mark = `M${x(space) - 3} ${i * ROW}h6v${MARK}h-6z`;
      if (ways > 1) many += mark;
      else one += mark;
      if (i === weights.length) continue;
      const to = (left: number) => `M${x(space)} ${i * ROW + MARK}L${x(left)} ${(i + 1) * ROW}`;
      lines += to(space);
      if (weights[i] <= space) lines += to(space - weights[i]);
    }
  });
  // The colours come from style.css; the attributes are for renderers that don't apply it here.
  return `<path class="bg-line" fill="none" stroke="currentColor" stroke-opacity=".45" d="${lines}"/><path class="bg-one" fill="currentColor" fill-opacity=".25" d="${one}"/><path class="bg-many" fill="currentColor" d="${many}"/>`;
}

export function scoreHtml(weights: number[]): string {
  const { ways, problems } = count(weights);
  return `${ways} sequences of decisions lead to <b>${problems}</b> distinct subproblems.`;
}

export function render(): string {
  const ticks = [W, 50, 40, 30, 20, 10, 0].map((t) => `<span style="left:${((x(t) / COL / (W + 1)) * 100).toFixed(2)}%">${t}</span>`).join("");
  const items = WEIGHTS.map((w, i) => `<label><span>Item ${i + 1}</span><input type="number" name="w${i}" min="1" max="${W}" step="1" value="${w}" inputmode="numeric" autocomplete="off" aria-label="Weight of item ${i + 1} in kilos" disabled></label>`).join("");
  return `<div class="bg-head"><span>Weight, kg</span><span>Space left in the bag, kg</span><span class="bg-ticks" aria-hidden="true">${ticks}</span></div>
<div class="bg-main"><div class="bg-items">${items}</div>
<svg data-part="paths" viewBox="0 0 ${(W + 1) * COL} ${WEIGHTS.length * ROW + MARK}" preserveAspectRatio="none" role="img" aria-label="After each item, every amount of space that can be left, joined by the decisions that lead there">${svgHtml(WEIGHTS)}</svg></div>
<p class="bg-foot" data-part="score" aria-live="polite">${scoreHtml(WEIGHTS)}</p>`;
}
