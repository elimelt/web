// 100 books and how many of 200 readers are shown each, under a promised
// minimum. The assignments were solved by floor.py.

import { count } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

export const plans = data;
const W = 640;
const H = 190;
/** The axis ends here for every plan; the few books above it are cut off at the top. */
const TOP = 80;
const EVEN = 20;

const y = (readers: number): number => H - (Math.min(TOP, readers) / TOP) * H;

export function chartSvg(k: number): string {
  const { exposure } = plans[k];
  const w = W / exposure.length;
  const area = `M0 ${H}${exposure.map((e, i) => `V${y(e).toFixed(1)}H${((i + 1) * w).toFixed(1)}`).join("")}V${H}Z`;
  return `<path fill="var(--ink-3)" opacity="0.6" d="${area}"/><path stroke="var(--ink)" stroke-dasharray="5 4" fill="none" d="M0 ${y(EVEN)}H${W}"/><path stroke="var(--ink-3)" fill="none" d="M0 ${H}H${W}"/>`;
}

export function costHtml(k: number): string {
  const [a, b] = [plans[0], plans[k]];
  if (!k) return `No promise. The ten best books for each reader hold <b>${count(a.hits)}</b> they really did like.`;
  const lost = (100 * (a.hits - b.hits)) / a.hits;
  return `Every book gets at least ${b.floor} readers. The lists hold <b>${count(b.hits)}</b> liked books, ${lost <= 0 ? "no fewer" : `${lost.toFixed(1)}% fewer`} than with no promise.`;
}

export function render(): string {
  const start = 0;
  const few = plans[0].exposure.filter((e) => e < EVEN).length;
  return `<label class="ef-slider"><span>Promise each book at least <output name="promise">${plans[start].floor}</output> readers</span><input type="range" name="floor" min="0" max="${plans.length - 1}" value="${start}" step="1" aria-valuetext="${plans[start].floor} readers" disabled></label>
<div class="ef-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Readers per book, most to least; with no promise ${few} of ${plans[0].exposure.length} books get fewer than ${EVEN}" data-part="chart">${chartSvg(start)}</svg><span class="ef-even">an even split, ${EVEN} readers each</span><span class="ef-top">${TOP} readers</span></div>
<p class="ef-axis" aria-hidden="true"><span>most shown</span><span>${plans[0].exposure.length} books</span><span>least shown</span></p>
<p class="ef-cost" data-part="cost" aria-live="polite">${costHtml(start)}</p>`;
}
