// Markup for the multiplier figure. Two drawings stretch to the page's width,
// so they hold no text and no strokes that would stretch with them.

import { N, countBy, countQuarter, gaps, multiplied, randomPoints } from "./model.ts";

export const START = 0.618;
export const LOW = 0.5;
export const HIGH = 1;
/** A phone shows the multipliers up to here, so that a step of the slider is wide enough to hit. */
export const HIGH_NARROW = 0.7;
export const POINTS = randomPoints();
/** The tallest wait drawn: eight times the average gap. */
const TALL = 8 / N;
const W = 1000;
const H = 100;

const f = (x: number): string => String(Math.round(x * 100) / 100);

/** One triangle a gap: as high at its left end as the gap is wide. */
export function teeth(points: number[]): string {
  const g = gaps(points);
  let d = "";
  const tooth = (from: number, wait: number, to: number) => {
    // cut at the top of the drawing
    const flat = Math.max(0, wait - TALL);
    d += `M${f(from * W)} ${H}V${f(H * (1 - Math.min(wait, TALL) / TALL))}H${f((from + Math.min(flat, to - from)) * W)}L${f(to * W)} ${f(H * (1 - Math.min(wait - (to - from), TALL) / TALL))}V${H}Z`;
  };
  // the stretch before the first point belongs to the gap that wraps round
  if (points[0] > 0) tooth(0, points[0], points[0]);
  points.forEach((p, i) => {
    const end = Math.min(1, p + g[i]);
    if (g[i] > 0) tooth(p, g[i], end);
  });
  return d;
}

export const cut = (points: number[]): boolean => gaps(points).some((g) => g > TALL + 1e-9);
export const ticks = (points: number[]): string => points.map((p) => `M${f(p * W)} 0V10`).join("");

/** A way of counting, at 1,001 multipliers from LOW to HIGH. */
export const landscape = (count: (points: number[]) => number = countBy): [number, number][] =>
  Array.from({ length: 1001 }, (_, k) => {
    const a = LOW + (k / 1000) * (HIGH - LOW);
    return [a, count(multiplied(a))];
  });
const TOP = 2 * N;
export const x = (a: number): number => (a - LOW) / (HIGH - LOW);
export const y = (count: number): number => 1 - count / TOP;

/** The landscape filled in, cut off at twice the truth. */
const hill = (count?: (points: number[]) => number): string =>
  `<path fill="currentColor" d="M0 ${H}${landscape(count).map(([a, c]) => `L${f(x(a) * W)} ${f(Math.max(0, y(c)) * H)}`).join("")}L${W} ${H}Z"/>`;
/** The scale, in the margin beside the drawing. */
const SCALE = `<span class="hw-truth" aria-hidden="true"></span><span class="hw-scale" aria-hidden="true"><small>${TOP}</small><b>${N}</b><small>0</small></span>`;
/** Under the dips: the simple fractions. */
const FRACTIONS = `<p class="hw-ends" aria-hidden="true">${[[1, 2], [4, 7], [3, 5], [5, 8], [2, 3], [3, 4], [4, 5], [5, 6], [7, 8], [1, 1]]
  .map(([p, q]) => `<small${p / q > HIGH_NARROW ? ' class="hw-all"' : ""} style="--x:${f(x(p / q) * 100)}%">${q === 1 ? p : `${p}/${q}`}</small>`)
  .join("")}</p>`;

/** The same multipliers under two ways of counting. */
export function twoCounts(): string {
  const panel = (name: string, label: string, count: (points: number[]) => number) =>
    `<p class="hw-sub">${name}</p><div class="hw-land"><div class="hw-view"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${label}">${hill(count)}</svg></div>${SCALE}</div>`;
  return `${panel("From the distance to the next key", "The estimate for multipliers from 0.5 to 1: mostly well above 64, with a deep dip at every simple fraction", countBy)}
${panel("From the keys in the first quarter, times four", "The estimate for multipliers from 0.5 to 1: flat at about 64, with a spike or a dip only near simple fractions", countQuarter)}
${FRACTIONS}`;
}

export function render(): string {
  const points = multiplied(START);
  return `<p class="hw-head"><span data-part="what">0 to 63, times <output name="times">${START.toFixed(3)}</output></span><span class="hw-count">Estimate <output name="count">${Math.round(countBy(points))}</output></span></p>
<svg class="hw-teeth" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="The distance from each place to the next key: one triangle for every gap"><path fill="currentColor" data-part="teeth" d="${teeth(points)}"/></svg>
<svg class="hw-keys" viewBox="0 0 ${W} 10" preserveAspectRatio="none" aria-hidden="true"><path stroke="currentColor" data-part="ticks" d="${ticks(points)}"/></svg>
<p class="hw-note">Each mark is a key. The height above a place is the distance from there to the next key.<span data-part="cut" hidden> The tallest are cut off.</span></p>
<p class="hw-sub">The estimate for <span class="hw-all">every multiplier (those below 1/2 mirror these)</span><span class="hw-some">multipliers from 1/2 to ${HIGH_NARROW}</span></p>
<div class="hw-land" data-part="land"><div class="hw-view"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="The estimate for multipliers from 0.5 to 1. Most lie well above 64, with a deep narrow dip at every simple fraction.">${hill()}</svg></div>
${SCALE}
<span class="hw-here" data-part="here" style="--x:${f(x(START) * 100)}%" aria-hidden="true"><i data-part="dot" style="top:${f(y(countBy(points)) * 100)}%"></i></span></div>
<input type="range" name="multiplier" min="${LOW}" max="${HIGH}" step="0.001" value="${START}" aria-label="Multiplier" disabled>
${FRACTIONS}`;
}
