// The deficit round robin figure, drawn at build time: one timeline per
// quantum, each with GPS finish times above, DRR transmissions below, and a
// line from each packet's GPS finish to its DRR departure. The panels share
// one time axis, so the quantum's effect on lag and on the number of visits
// reads straight down the figure. Every number comes from model.ts.

import { esc, num } from "../../shared/format";
import { maxLag, PRESETS, presetKey, simulate, type Sim } from "./model";

export interface Props {
  preset?: unknown;
  quanta?: unknown;
  caption?: unknown;
}

const COLORS = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)"];
export const color = (f: number): string => COLORS[f % COLORS.length];

const int = (x: number): string => Math.round(x).toLocaleString("en-US");

export const Q_MIN = 50;
export const Q_MAX = 3000;

/** Quanta to draw: a space- or comma-separated list in [Q_MIN, Q_MAX], else 100, the preset's, and 3000. */
export function quantaOf(key: string, q: unknown): number[] {
  const given = typeof q === "string" ? q.split(/[\s,]+/).map(Number) : typeof q === "number" ? [q] : [];
  const ok = given.filter((n) => Number.isFinite(n) && n >= Q_MIN && n <= Q_MAX).map(Math.round);
  const list = ok.length ? ok : [100, PRESETS[key].quantum, Q_MAX];
  return [...new Set(list)].sort((a, b) => a - b);
}

export function build(key: string, quantum: number): Sim {
  return simulate(PRESETS[key].flows.map((f) => f.sizes), quantum);
}

/** The panel's summary: visits, and the largest lag of a DRR departure behind GPS. */
export function summary(sim: Sim): string {
  const lag = maxLag(sim, "drr");
  const late = sim.packets.filter((p) => p.drr > p.gps).length;
  const lagText = lag <= 0 ? "no packet leaves later than GPS would finish it" : `${late} of ${sim.packets.length} packets leave after GPS, the latest ${int(lag)} byte-times after (${num(lag / sim.lmax, 2)} × L<sub>max</sub>)`;
  return `${sim.visits.length} visits; ${lagText}.`;
}

const X0 = 34;
const X1 = 434;
export const PANEL_H = 70;
export const AXIS_H = 22;

/** One quantum's timeline: GPS finish ticks above, DRR transmissions below, lag connectors between. */
export function timeline(sim: Sim, total: number, axis: boolean): string {
  const x = (t: number) => X0 + ((X1 - X0) * t) / total;
  const parts: string[] = [];
  parts.push(`<text class="drr-lane" x="0" y="20">GPS</text><text class="drr-lane" x="0" y="60">DRR</text>`);
  const lag = maxLag(sim, "drr");
  sim.packets.forEach((p, i) => {
    const gx = x(p.gps).toFixed(1);
    const dx = x(p.drr).toFixed(1);
    const late = p.drr > p.gps;
    const worst = late && p.drr - p.gps === lag;
    parts.push(`<line class="drr-link${late ? " drr-late" : ""}${worst ? " drr-hot" : ""}" data-packet="${i}" x1="${gx}" y1="26" x2="${dx}" y2="46"/>`);
    parts.push(`<rect class="drr-tx" x="${x(p.drr - p.size).toFixed(1)}" y="46" width="${Math.max(0.8, x(p.drr) - x(p.drr - p.size)).toFixed(1)}" height="20" style="fill:${color(p.flow)}"/>`);
    parts.push(`<line class="drr-gps" x1="${gx}" y1="8" x2="${gx}" y2="26" style="stroke:${color(p.flow)}"/>`);
  });
  if (axis) {
    const y = PANEL_H;
    parts.push(`<line class="drr-axis" x1="${X0}" x2="${X1}" y1="${y}" y2="${y}"/>`);
    for (const t of [0, total / 2, total]) {
      parts.push(`<line class="drr-axis" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${y}" y2="${y + 4}"/><text class="drr-tick" x="${x(t).toFixed(1)}" y="${y + 16}" text-anchor="${t === 0 ? "start" : t === total ? "end" : "middle"}">${int(t)}${t === total ? " byte-times" : ""}</text>`);
    }
  }
  return parts.join("");
}

export function legend(key: string): string {
  const flows = PRESETS[key].flows
    .map((fl, f) => `<span class="drr-chip"><span class="drr-sw" style="background:${color(f)}"></span>${esc(fl.name)}${fl.sizes.every((x) => x === fl.sizes[0]) ? ` (${int(fl.sizes[0])} B)` : ""}</span>`)
    .join("");
  return `${flows}<span class="drr-chip"><span class="drr-sw drr-sw-link"></span>GPS finish to DRR departure</span><span class="drr-chip"><span class="drr-sw drr-sw-late"></span>later than GPS</span>`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const scen = PRESETS[key];
  const quanta = quantaOf(key, props.quanta);
  const sims = quanta.map((q) => build(key, q));
  const total = sims[0].total;
  const caption = typeof props.caption === "string" ? props.caption : "";
  const panels = sims
    .map((sim, i) => {
      const last = i === sims.length - 1;
      const h = PANEL_H + (last ? AXIS_H : 0);
      const label = `Quantum ${int(sim.quantum)} bytes: fluid GPS finish times above, DRR transmissions below; ${summary(sim).replace(/<\/?sub>/g, "")}`;
      return `<section class="drr-panel" data-quantum="${sim.quantum}">
<p class="drr-head"><b>Quantum ${int(sim.quantum)} B</b> <span>${summary(sim)}</span></p>
<svg class="drr-chart" viewBox="0 0 440 ${h}" style="aspect-ratio:440/${h}" role="img" aria-label="${esc(label)}">${timeline(sim, total, last)}</svg>
</section>`;
    })
    .join("");
  return `<figure class="drr" data-preset="${key}" aria-label="${esc(scen.label)}">
<div class="drr-legend">${legend(key)}</div>
${panels}
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}
