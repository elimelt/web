// Markup for the ruler: one scale of GB/s, a row of measurements per model,
// and a line across all of them at the speed of the chosen tier.

import { GROUPS, TIERS, loadWins, place, wins } from "./model.ts";
import type { Row, Tier } from "./model.ts";

export const START: Tier = TIERS.find((t) => t.id === "ssd4")!;
const pct = (x: number): string => `${(x * 100).toFixed(2)}%`;
const LANE = 14;

export const say = (t: Tier): string => {
  const [n, all] = wins(t.rate);
  return `${t.name[0].toUpperCase()}${t.name.slice(1)}, ${t.rate} GB/s: loading is faster for ${n === all ? `all ${all}` : `${n} of ${all}`} prompts`;
};

function row(r: Row): string {
  const h = r.points.length * LANE;
  const line = r.points.map((p, i) => `${(place(p.rate) * 1000).toFixed(1)},${(i + 0.5) * LANE}`).join(" ");
  const dots = r.points
    .map((p, i) => {
      // The label goes on the side the connecting line doesn't.
      const near = [r.points[i - 1], r.points[i + 1]].filter(Boolean);
      const left = near.every((q) => q.rate > p.rate);
      return `<span class="tr-dot${left ? " tr-left" : ""}" data-gpu="${p.rate}" data-wins="${loadWins(START.rate, p.rate) ? "load" : "compute"}" style="left:${pct(place(p.rate))};top:${(i + 0.5) * LANE}px"><i></i><b>${p.tokens}</b></span>`;
    })
    .join("");
  return `<li><p><b>${r.model}</b></p><div class="tr-lanes" style="height:${h}px"><svg viewBox="0 0 1000 ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline class="tr-path" points="${line}" vector-effect="non-scaling-stroke"/></svg>${dots}</div></li>`;
}

export function render(): string {
  const chips = TIERS.map((t) => `<button type="button" data-tier="${t.id}" aria-pressed="${t === START}" disabled>${t.name}</button>`).join("");
  const groups = GROUPS.map((g) => `<p class="tr-group"><span>${g.name}</span></p><ul>${g.rows.map(row).join("")}</ul>`).join("");
  const ticks = [0.1, 1, 10].map((t) => `<span style="left:${pct(place(t))}">${t}</span>`).join("");
  return `<div class="tr-tiers" role="group" aria-label="Where the K,V are loaded from">${chips}</div>
<p class="tr-say"><output name="say">${say(START)}</output></p>
<div class="tr-plot" style="--at:${pct(place(START.rate))}">${groups}<p class="tr-axis" aria-hidden="true">${ticks}<em>GB/s</em></p></div>
<p class="tr-key"><span data-wins="load"><i></i> loading is faster</span> <span data-wins="compute"><i></i> computing is faster</span> <span>1K to 128K: tokens in the prompt. Eight H200 GPUs; for Qwen3-8B eight H800.</span></p>`;
}
