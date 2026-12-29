// Six media on one axis of distance. Each bar thins out as its signal does and
// ends where a thousandth of the power is left.

import { MEDIA, ORDER, length, reach } from "./model.ts";

const MIN = 0.1;
const MAX = 1e6;
const x = (m: number): number => (100 * Math.log10(m / MIN)) / Math.log10(MAX / MIN);
const pct = (v: number): string => `${Math.round(v * 100) / 100}%`;
export const DB = 30;

const STEPS = 80;

/** A bar as thick as the share of the 30 dB still to go. */
function bar(loss: (d: number) => number, end: number): string {
  const top: string[] = [];
  const under: string[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const left = Math.min(1, Math.max(0, 1 - loss(MIN * (end / MIN) ** (i / STEPS)) / DB));
    top.push(`${i} ${(10 - 9.6 * left).toFixed(2)}`);
    under.unshift(`${i} ${(10 + 9.6 * left).toFixed(2)}`);
  }
  return `<svg viewBox="0 0 ${STEPS} 20" preserveAspectRatio="none" aria-hidden="true" style="width:${pct(x(end))}"><path d="M${top.join("L")}L${under.join("L")}Z"/></svg>`;
}

const TICKS: [number, string][] = [[1, "1 m"], [10, "10 m"], [100, "100 m"], [1e3, "1 km"], [1e4, "10 km"], [1e5, "100 km"]];

export function render(): string {
  const rows = ORDER.map((k) => {
    const { name, at, loss } = MEDIA[k];
    const end = reach(loss, DB);
    return `<li${k === "radio" ? ' class="mr-air"' : ""}><span class="mr-name">${name} <span>${at}</span></span><span class="mr-track">${bar(loss, end)}<b style="left:${pct(x(end))}">${length(end)}</b></span></li>`;
  }).join("");
  return `<p class="mr-title" id="mr-title">How far a signal gets before 99.9% of its power is gone, a loss of 30 dB</p>
<p class="mr-key">The thickness shows how much of that loss is still to come.</p>
<ul aria-labelledby="mr-title">${rows}</ul>
<div class="mr-axis" aria-hidden="true">${TICKS.map(([m, t]) => `<span style="left:${pct(x(m))}">${t}</span>`).join("")}</div>`;
}
