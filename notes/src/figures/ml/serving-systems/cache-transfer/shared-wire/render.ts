// Markup for the shared wire: mean added wait against how busy the wire is.
// data.json is written by shared_wire.py.

import data from "./data.json" with { type: "json" };

const TOP = 7;
const x = (busy: number): number => busy * 1000;
const y = (seconds: number): number => (1 - seconds / TOP) * 400;
const line = (key: "whole" | "layer"): string => data.rows.map((r, i) => `${i ? "L" : "M"}${x(r.busy).toFixed(0)} ${y(r[key]).toFixed(1)}`).join("");
const dots = (key: "whole" | "layer"): string =>
  data.rows.map((r) => `<i class="sw-dot sw-${key}" style="left:${(r.busy * 100).toFixed(1)}%;top:${(y(r[key]) / 4).toFixed(2)}%"></i>`).join("");
const curve = (cls: string, d: string): string =>
  `<svg class="${cls}" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
const at = (busy: number, seconds: number, side: "left" | "right", cls: string, text: string): string =>
  `<span class="${cls}" style="${side}:${side === "left" ? busy * 100 : 100 - busy * 100}%;top:${(y(seconds) / 4).toFixed(1)}%">${text}</span>`;

export function render(): string {
  const { rows } = data;
  const last = rows.at(-1)!;
  const grid = [0, 2, 4, 6].map((s) => `<small class="sw-y" style="top:${(y(s) / 4).toFixed(1)}%">${s ? `${s} s` : "0"}</small>`).join("");
  const axis = [0, 25, 50, 75, 100].map((p) => `<small style="left:${p}%">${p}%${p ? `<br>${Math.round((data.gigabits / p) * 100)}` : ""}</small>`).join("");
  return `<p class="sw-title">Mean wait between the end of prefill and the last byte</p>
<div class="sw-plot" role="img" aria-label="Wait in seconds against how busy the link is. At 50% busy: ${rows.find((r) => r.busy === 0.5)!.whole} sent whole, ${rows.find((r) => r.busy === 0.5)!.layer} by layer. At 95%: ${last.whole} and ${last.layer}.">
${[2, 4, 6].map((s) => `<i class="sw-grid" style="top:${(y(s) / 4).toFixed(1)}%"></i>`).join("")}<i class="sw-full" style="left:${data.full * 100}%"></i>
${curve("sw-line", line("whole"))}${curve("sw-line", line("layer"))}
${dots("whole")}${dots("layer")}${grid}
${at(last.busy, last.whole, "left", "sw-label", `sent whole<br>${last.whole.toFixed(1)} s`)}${at(last.busy, last.layer, "left", "sw-label", `by layer<br>${last.layer.toFixed(1)} s`)}${at(data.full, 6.9, "right", "sw-note", "eight servers together<br>produce K,V as fast as<br>the link carries them")}</div>
<div class="sw-axis" aria-hidden="true">${axis}</div>
<p class="sw-name">Share of time the link is busy, with its speed in Gb/s below</p>
<p class="sw-foot">A simulation: the same ${data.requests.toLocaleString("en-US")} prompts of a conversation trace on links of different speeds.</p>`;
}
