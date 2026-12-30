// The drawing both figures share: wait against the moment the timer fired.
// Times are stretched to the width of the page; strokes and dots are not.

import { count } from "#lib/format.ts";
import { lines, type Run } from "./model.ts";

const W = 960;
const SPAN = 10000;
export const x = (t: number): number => (t / SPAN) * W;
export const pct = (t: number): string => `${((t / SPAN) * 100).toFixed(2)}%`;

export interface Series { cls: string; run: Run }

export function plot(series: Series[], top: number, height: number, ticks: number[] = []): string {
  const y = (w: number) => height - (w / top) * height;
  const p = ([t, w]: [number, number]) => `${x(t).toFixed(1)} ${y(w).toFixed(1)}`;
  const grid = [0, 0.5, 1].map((k) => `<path class="pw-grid" d="M0 ${y(k * top)}H${W}"/>`).join("");
  const marks = ticks.map((t) => `<path class="pw-tick" d="M${x(t).toFixed(1)} 0V${height}"/>`).join("");
  const drawn = series
    .map(({ cls, run }) => {
      const line = lines(run.rows).map((l) => `M${l.map(p).join("L")}`).join("");
      const dots = run.rows.map((r) => `M${p([r[0], r[1]])}h0`).join("");
      return `<g class="${cls}"><path class="pw-line" d="${line}"/><path class="pw-dots" d="${dots}"/></g>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" aria-hidden="true">${grid}${marks}${drawn}</svg>`;
}

/** The chart with its axes in HTML, so that their text keeps its size on a phone. */
export function frame(svg: string, top: number, under: string, name: string): string {
  const levels = [top, top / 2, 0].map((w) => `<span>${count(w)}</span>`).join("");
  const hours = [0, 2000, 4000, 6000, 8000].map((t) => `<span style="left:${pct(t)}">${t / 1000}</span>`).join("");
  return `<p class="pw-axis">wait, µs of emulated time</p>
<div class="pw-frame"><div class="pw-levels" aria-hidden="true">${levels}</div><div class="pw-plot" data-part="plot" role="img" aria-label="${name}">${svg}</div>
<div class="pw-under">${under}<div class="pw-times" aria-hidden="true">${hours}</div></div></div>
<p class="pw-axis pw-foot">the timer fires this long after the call begins, ms of emulated time</p>`;
}

/** Names above the chart for the ticks and the end of the call. */
export function marks(run: Run, end = true): string {
  const at: [number, string][] = run.ticks.map((t) => [t, "tick"]);
  if (end) at.push([run.ends, "returns"]);
  return `<div class="pw-marks" aria-hidden="true">${at.map(([t, name]) => `<span style="left:${pct(t)}">${name}</span>`).join("")}</div>`;
}
