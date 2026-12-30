// Markup for the faster computer: one row for each cost, a tick where the
// first computer gets in a second and a dot where the faster one does.

import { count } from "#lib/format.ts";
import { COSTS, MOST, START, items, place, reach } from "./model.ts";

export const speed = (k: number): string => `×${count(10 ** k)}`;
export const spoken = (k: number): string => (k ? `${count(10 ** k)} times as fast` : "the first computer");

const TICKS: [number, string][] = [[1e3, "1,000"], [1e6, "1 million"], [1e9, "1 billion"], [1e12, "1 trillion"]];

export function render(): string {
  const rows = COSTS.map((c, i) => {
    const from = place(reach(c, 0));
    const to = place(reach(c, START));
    return `<li data-row="${i}"><span class="fc-cost">${c.html}</span> <span class="fc-was">${items(reach(c, 0))}</span> <b class="fc-now">${items(reach(c, START))}</b> <span class="fc-track" aria-hidden="true"><i class="fc-way" style="left:${from.toFixed(2)}%;width:${(to - from).toFixed(2)}%"></i><i class="fc-from" style="left:${from.toFixed(2)}%"></i><i class="fc-to" style="left:${to.toFixed(2)}%"></i></span></li>`;
  }).join("\n");
  const ticks = TICKS.map(([n, label]) => `<span style="left:${place(n).toFixed(2)}%">${label}</span>`).join("");
  return `<label class="fc-slider"><span>Speed of the computer <output name="speed">${speed(START)}</output></span><input type="range" name="power" min="0" max="${MOST}" step="1" value="${START}" aria-label="Speed of the computer" aria-valuetext="${spoken(START)}" disabled></label>
<p class="fc-head"><span>Steps</span> <span>Items in a second</span> <span>On the faster one</span></p>
<ul class="fc-rows">${rows}</ul>
<div class="fc-axis" aria-hidden="true"><div>${ticks}</div></div>
<p class="fc-foot">The thin mark is a computer of 10<sup>9</sup> steps a second, a round number for one core. The dot is the faster one. From one label to the next, the items multiply by 1,000.</p>`;
}
