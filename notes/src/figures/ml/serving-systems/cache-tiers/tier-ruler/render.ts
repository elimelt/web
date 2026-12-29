// Markup for the ruler: one scale of GB/s, a row of measurements per model,
// and a line across all of them at the speed of the chosen tier.

import { ROWS, TIERS, loadWins, place, show, tierAt, wins } from "./model.ts";

export const START = 6;
export const STEPS = 600;
const pct = (x: number): string => `${(x * 100).toFixed(2)}%`;
const LANE = 14;

export const say = (rate: number): string => {
  const t = tierAt(rate);
  const [n, all] = wins(rate);
  return `${t ? `${t.name[0].toUpperCase()}${t.name.slice(1)}` : "A tier"}, ${show(rate)} GB/s: loading is faster in ${n} of ${all}`;
};

export function render(): string {
  const chips = TIERS.map((t) => `<button type="button" data-rate="${t.rate}" aria-pressed="${t.rate === START}" disabled>${t.name}</button>`).join("");
  const rows = ROWS.map((r) => {
    const h = r.points.length * LANE;
    const line = r.points.map((p, i) => `${(place(p.rate) * 1000).toFixed(1)},${(i + 0.5) * LANE}`).join(" ");
    const dots = r.points
      .map((p, i) => {
        // The label goes on the side the connecting line doesn't.
        const near = [r.points[i - 1], r.points[i + 1]].filter(Boolean);
        const left = near.every((q) => q.rate > p.rate);
        return `<span class="tr-dot${left ? " tr-left" : ""}" data-gpu="${p.rate}" data-wins="${loadWins(START, p.rate) ? "load" : "compute"}" style="left:${pct(place(p.rate))};top:${(i + 0.5) * LANE}px"><i></i><b>${p.tokens}</b></span>`;
      })
      .join("");
    return `<li><p><b>${r.model}</b> <small>${r.on}</small></p><div class="tr-lanes" style="height:${h}px"><svg viewBox="0 0 1000 ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke"/></svg>${dots}</div></li>`;
  }).join("");
  const ticks = [0.1, 1, 10].map((t) => `<span style="left:${pct(place(t))}">${t}</span>`).join("");
  return `<div class="tr-tiers" role="group" aria-label="Where the K,V are loaded from">${chips}</div>
<input type="range" name="tier" min="0" max="${STEPS}" step="1" value="${Math.round(place(START) * STEPS)}" aria-label="Speed of the tier" aria-valuetext="${show(START)} GB/s" disabled>
<p class="tr-say"><output name="say">${say(START)}</output></p>
<div class="tr-plot" style="--at:${pct(place(START))}"><ul>${rows}</ul><p class="tr-axis" aria-hidden="true">${ticks}<em>GB/s</em></p></div>
<p class="tr-key"><span data-wins="load"><i></i> loading is faster</span> <span data-wins="compute"><i></i> computing is faster</span> <span>Each point is a prompt of that many tokens.</span></p>`;
}
