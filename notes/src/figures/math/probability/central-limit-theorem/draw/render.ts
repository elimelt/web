// Markup: the distribution of one draw, which the reader can redraw, over the
// sums of 2, 4, 16 and 64 draws with the normal curve.

import { COUNTS, SHAPES, TOP, VALUES, bars, density, gap, sumOf } from "./model.ts";

const SPAN = 3.6;
const HIGH = 0.52;
const W = 200;
const H = 120;
const x = (v: number): string => (((v + SPAN) / (2 * SPAN)) * W).toFixed(1);
const y = (v: number): string => (H - (Math.min(v, HIGH * 1.1) / HIGH) * H).toFixed(1);

/** Outline of the bars, cut off at the edges of the drawing. */
export function outline(columns: readonly [number, number, number][]): string {
  let d = `M${x(-SPAN)} ${H}`;
  for (const [a, b, height] of columns) {
    if (b < -SPAN || a > SPAN) continue;
    d += `H${x(Math.max(a, -SPAN))}V${y(height)}H${x(Math.min(b, SPAN))}`;
  }
  return `${d}V${H}Z`;
}

export const CURVE = Array.from({ length: 73 }, (_, i) => -SPAN + i * 0.1).map((v, i) => `${i ? "L" : "M"}${x(v)} ${y(density(v))}`).join("");

const points = (g: number): string => `${(g * 100).toFixed(1)} points`;

export interface Panel {
  path: string;
  gap: string;
  label: string;
}

export function panels(weights: readonly number[]): Panel[] {
  return COUNTS.map((n) => {
    const sum = sumOf(weights, n);
    if (!sum) return { path: "", gap: "no spread", label: `Sum of ${n} draws: every draw is the same, so there is no spread` };
    const g = points(gap(sum));
    return { path: outline(bars(sum)), gap: g, label: `Sum of ${n} draws against the normal curve: a probability read off the curve is wrong by at most ${g}` };
  });
}

export const spoken = (w: number, i: number, weights: readonly number[]): string => {
  const total = weights.reduce((a, b) => a + b, 0);
  return `value ${i}, ${total ? Math.round((w / total) * 100) : 0}% of draws`;
};

const NAMES: [string, string][] = [["humps", "Two humps"], ["coin", "A fair coin"], ["rare", "11 once in 21 draws"]];

export function render(): string {
  const start = SHAPES.humps;
  const columns = start.map((w, i) => `<div class="cd-column" data-part="column-${i}" role="slider" aria-orientation="vertical" aria-label="How often a draw is ${i}" aria-valuemin="0" aria-valuemax="${TOP}" aria-valuenow="${w}" aria-valuetext="${spoken(w, i, start)}"><i data-part="bar-${i}" style="height:${(w / TOP) * 100}%"></i></div>`).join("");
  const labels = Array.from({ length: VALUES }, (_, i) => `<span>${i}</span>`).join("");
  const buttons = NAMES.map(([key, name]) => `<button type="button" data-shape="${key}" disabled>${name}</button>`).join("");
  const plots = panels(start).map((p, i) => `<div class="cd-panel"><p>Sum of ${COUNTS[i]}</p><svg viewBox="0 -2 ${W} ${H + 12}" role="img" aria-label="${p.label}" data-part="plot-${i}"><path class="cd-bars" data-part="sum-${i}" d="${p.path}"/><path class="cd-curve" d="${CURVE}"/><path class="cd-axis" d="M0 ${H}H${W}M${x(0)} ${H}v6M${x(-2)} ${H}v6M${x(2)} ${H}v6"/></svg><p class="cd-off">max error <output data-part="gap-${i}">${p.gap}</output></p></div>`).join("");
  return `<div class="cd-top"><p class="cd-title" id="cd-title">One draw <span class="cd-hint">(drag across the columns to change the shape)</span></p>
<div class="cd-strip" data-part="strip" role="group" aria-labelledby="cd-title">${columns}</div>
<div class="cd-values" aria-hidden="true">${labels}</div>
<p class="cd-buttons">${buttons}</p></div>
<div class="cd-panels">${plots}</div>
<p class="cd-key"><span><i class="cd-line"></i>the normal curve</span> <span>ticks at the mean and 2 standard deviations either side</span> <span><b>max error</b>: the largest difference over all <i>x</i>, in percentage points, between the probability that the sum is at most <i>x</i> and the area under the curve left of <i>x</i></span></p>`;
}
