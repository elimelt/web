// Still drawing: ten runs at each of five sizes, small pages left of large ones.

import { RUNS } from "./data.ts";

export const TOP = 260;
export const middle = (ns: number[]): number => [...ns].sort((a, b) => a - b)[2];
const up = (ns: number): string => `${((100 * ns) / TOP).toFixed(2)}%`;

export function render(): string {
  const side = (kind: "small" | "big", ns: number[]): string =>
    `<span class="tj-${kind}">${ns.map((v) => `<i style="bottom:${up(v)}"></i>`).join("")}<b style="bottom:${up(middle(ns))}"></b></span>`;
  const columns = RUNS.map((r) => `<div>${side("small", r.small)}${side("big", r.big)}</div>`).join("");
  const grid = [50, 100, 150, 200].map((g) => `<span class="tj-grid" style="bottom:${up(g)}"><em>${g}${g === 200 ? " ns" : ""}</em></span>`).join("");
  const names = RUNS.map((r) => `<span>${r.mib === 1024 ? "1 GiB" : `${r.mib} MiB`}</span>`).join("");
  const apart = RUNS.map((r) => `<span>${Math.round(middle(r.small) - middle(r.big))}</span>`).join("");
  return `<p class="tj-head">Nanoseconds per load, all five runs: <span class="tj-small">4 KiB pages</span> and <span class="tj-big">2 MiB pages</span>, with a bar at each median</p>
<div class="tj-plot">${grid}<div class="tj-columns">${columns}</div></div>
<div class="tj-row">${names}</div>
<p class="tj-head tj-foot">Difference between the medians, in ns</p>
<div class="tj-row tj-apart">${apart}</div>`;
}
