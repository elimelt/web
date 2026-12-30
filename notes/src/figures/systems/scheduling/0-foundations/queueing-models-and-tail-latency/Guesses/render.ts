// Markup for the comparison: a row for each change on one logarithmic scale.

import { BUDGET, ROWS, label, place, result } from "./model.ts";

const f = (x: number): string => x.toFixed(2);
const at = (ms: number): string => `left:${f(place(ms))}%`;
const TICKS = [1, 5, 100];
const kindOf = (ms: number): string => (ms <= BUDGET ? "gu-in" : "gu-over");

/** The plain figure: every change with its median, p99 and p99.9. */
function rows(): string {
  return ROWS.map(([c, name, what]) => {
    const r = result("rare", c);
    return `<div class="gu-row"><p><strong>${name}</strong> <small>${what}</small></p><div class="gu-track"><i class="gu-budget-line" style="${at(BUDGET)}"></i><div class="gu-result"><i class="gu-tail" style="${at(r.p99)};width:${f(place(r.p999) - place(r.p99))}%"></i><i class="gu-body" style="${at(r.p50)};width:${f(place(r.p99) - place(r.p50))}%"></i><b class="gu-dot ${kindOf(r.p99)}" style="${at(r.p99)}"></b><b class="${kindOf(r.p99)}" style="${at(r.p99)}">${label(r.p99)} ms</b></div></div></div>`;
  }).join("");
}

const scale = (): string =>
  `<div class="gu-scale" aria-hidden="true"><div>${TICKS.map((t) => `<span style="${at(t)}">${t} ms</span>`).join("")}<span class="gu-budget" style="${at(BUDGET)}">${BUDGET} ms budget</span></div></div>`;

export function render(): string {
  return `<p class="gu-how">Dot: <strong>p99</strong>. Bar: from the median to p99. Thin line: from p99 to p99.9, which one request in 1,000 exceeds.</p>
<div class="gu-plot">${scale()}${rows()}</div>`;
}

/** The same rows without the 40 ms requests, each with the p99 it had before. */
export function renderSmooth(): string {
  const drawn = ROWS.map(([c, name]) => {
    const was = result("rare", c).p99;
    const now = result("smooth", c).p99;
    const from = Math.min(was, now);
    const wide = place(Math.max(was, now)) - place(from);
    return `<div class="gu-row"><p><strong>${name}</strong></p><div class="gu-track"><i class="gu-budget-line" style="${at(BUDGET)}"></i><div class="gu-result"><i class="gu-tail" style="${at(from)};width:${f(wide)}%"></i><b class="gu-dot gu-was" style="${at(was)}"></b><b class="gu-dot ${kindOf(now)}" style="${at(now)}"></b><b class="${kindOf(now)}" style="${at(now)}">${label(now)} ms</b></div></div></div>`;
  }).join("");
  return `<p class="gu-how">Grey ring: p99 <strong>with</strong> the 40 ms requests. Coloured dot: <strong>without</strong> them, at the same load.</p>
<div class="gu-plot">${scale()}${drawn}</div>`;
}
