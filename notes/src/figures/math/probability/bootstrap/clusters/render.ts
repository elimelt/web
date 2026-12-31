// Markup: a panel for each statistic with one histogram per cluster. The button picks the panel that shows.

import { PANELS, START, at, inside, ticks, type Panel, type Row, type Statistic } from "./model.ts";

const NAMES: [Statistic, string, string][] = [
  ["median", "Median", "The first interval contains neither of the other medians, and the median of cluster 1 is outside both other intervals."],
  ["mean", "Mean", "The first interval contains neither of the other means, and the mean of cluster 1 is outside both other intervals."],
  ["p99", "99th percentile", "The 99th percentile of 300 writes is close to the fourth largest, so its resampled values depend on a few slow writes."],
  ["max", "Maximum", "In about 63% of resamples the maximum is the largest recorded write, and in none is it larger."],
];

const ms = (v: number): string => v.toFixed(2);

function bars(p: Panel, r: Row): string {
  const top = Math.max(...r.bins);
  const path = (want: boolean): string => r.bins.map((n, i) => (n && inside(p, r, i) === want ? `M${i + 0.06} 40v${(-40 * n / top).toFixed(2)}h.88V40z` : "")).join("");
  return `<svg viewBox="0 0 ${r.bins.length} 40" preserveAspectRatio="none" aria-hidden="true"><path class="bc-out" d="${path(false)}"/><path class="bc-in" d="${path(true)}"/></svg>`;
}

const row = (p: Panel, r: Row, i: number, name: string): string => `<div class="bc-row" role="img" aria-label="Cluster ${i + 1}: ${name} ${ms(r.value)} ms, interval ${ms(r.low)} to ${ms(r.high)} ms">
<p aria-hidden="true">Cluster ${i + 1} <b>${ms(r.value)} ms</b> <span>95% interval ${ms(r.low)} to ${ms(r.high)}</span></p>
<div class="bc-plot">${ticks(p).map((t) => `<i class="bc-grid" style="left:${at(p, t).toFixed(2)}%"></i>`).join("")}${bars(p, r)}<i class="bc-span" style="left:${at(p, r.low).toFixed(2)}%;width:${(at(p, r.high) - at(p, r.low)).toFixed(2)}%"></i><i class="bc-value" style="left:${at(p, r.value).toFixed(2)}%"></i></div>
</div>`;

export function render(): string {
  const buttons = NAMES.map(([key, name]) => `<button type="button" data-show="${key}" aria-pressed="${key === START}" disabled>${name}</button>`).join("");
  const panels = NAMES.map(([key, name, text]) => {
    const p = PANELS[key];
    const marks = ticks(p);
    const scale = marks.map((t) => `<span style="left:${at(p, t).toFixed(2)}%">${t.toFixed(marks.every((m) => Number.isInteger(m * 10)) ? 1 : 2)}</span>`).join("");
    return `<div data-panel="${key}"${key === START ? "" : " hidden"}>${p.rows.map((r, i) => row(p, r, i, name.toLowerCase())).join("")}<div class="bc-scale" aria-hidden="true">${scale}</div><p class="bc-text">${text}</p></div>`;
  }).join("");
  return `<p class="bc-title"><b>10,000 resamples of the 300 writes to each cluster</b>, latency in ms</p>
<div class="bc-buttons" role="group" aria-label="Statistic">${buttons}</div>
<div aria-live="polite">${panels}</div>
<p class="bc-key"><span><i class="bc-line"></i>value of the recorded writes</span> <span><i class="bc-box"></i>resamples inside the interval</span> <span><i class="bc-box bc-pale"></i>outside</span></p>`;
}
