// Markup for mean wait against load. Three rules stand still and the fourth,
// match minus price times queue, moves with the slider. From figure_data.py.

import data from "./data.json" with { type: "json" };

export const PRICES = data.prices;
export const START = PRICES.findIndex((p) => p.price === 0.3);

const W = 620;
const H = 360;
const BOX = { left: 44, right: 12, top: 14, bottom: 44 };
const [LOW, HIGH] = [1, 600];
const X0 = data.loads[0];
const X1 = data.loads.at(-1)!;

export const x = (load: number): number => BOX.left + ((load - X0) / (X1 - X0)) * (W - BOX.left - BOX.right);
export const y = (wait: number): number => H - BOX.bottom - (Math.log(wait / LOW) / Math.log(HIGH / LOW)) * (H - BOX.top - BOX.bottom);
const line = (waits: number[]): string => waits.map((w, i) => `${x(data.loads[i]).toFixed(1)},${y(w).toFixed(1)}`).join(" ");
const still = (waits: number[], kind: string): string => `<polyline class="${kind}" fill="none" points="${line(waits)}"/>`;
const name = (load: number, wait: number, text: string, anchor = "start"): string => `<text class="rp-name" x="${x(load).toFixed(1)}" y="${y(wait).toFixed(1)}" text-anchor="${anchor}">${text}</text>`;

export const price = (k: number): string => (PRICES[k].price === null ? "only the queue counts" : String(PRICES[k].price));
export const state = (k: number): string => `reuses <b>${(PRICES[k].reuse * 100).toFixed(0)}%</b>, mean wait <b>${PRICES[k].mean.toFixed(1)} s</b>`;
export const moving = (k: number): string =>
  `<polyline class="rp-priced" fill="none" points="${line(PRICES[k].waits)}"/><circle class="rp-dot" cx="${x(data.load).toFixed(1)}" cy="${y(PRICES[k].mean).toFixed(1)}" r="5"/>`;

export function render(): string {
  const rows = [1, 2, 5, 10, 20, 50, 100, 200, 500].map((w) => `<line class="rp-grid" x1="${BOX.left}" x2="${W - BOX.right}" y1="${y(w).toFixed(1)}" y2="${y(w).toFixed(1)}"/><text x="${BOX.left - 7}" y="${(y(w) + 4).toFixed(1)}" text-anchor="end">${w}${w === 500 ? " s" : ""}</text>`).join("");
  const columns = [0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6].map((l) => `<text x="${x(l).toFixed(1)}" y="${H - BOX.bottom + 17}" text-anchor="middle">${Math.round(l * 100)}%</text>`).join("");
  return `<label class="rp-slider"><span>Price of a queued block <output name="price">${price(START)}</output></span><input type="range" name="step" min="0" max="${PRICES.length - 1}" step="1" value="${START}" aria-label="Price of a queued block, in matched blocks" aria-valuetext="${price(START)}" disabled></label>
<p class="rp-state" data-part="state">${state(START)}</p>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mean wait against load, on a logarithmic scale. Turns and the shortest queue pass a minute at 120% load, a home at 160%. At price 0.3 the wait is lowest of the four up to 150%.">
${rows}${columns}<line class="rp-here" x1="${x(data.load).toFixed(1)}" x2="${x(data.load).toFixed(1)}" y1="${BOX.top}" y2="${H - BOX.bottom}"/>
${still(data.turns, "rp-turns")}${still(PRICES.at(-1)!.waits, "rp-queue")}${still(data.home, "rp-home")}
<g data-part="moving">${moving(START)}</g>
${name(0.985, 24, "in turn", "end")}${name(1.2, 62, "shortest queue")}${name(1.37, 28, "home", "end")}<text class="rp-name rp-mine" x="${x(0.42).toFixed(1)}" y="${y(1.18).toFixed(1)}">match minus price × queue</text>
<text x="${(x(data.load) + 5).toFixed(1)}" y="${BOX.top + 8}">the recorded hour</text>
<text x="${((BOX.left + W - BOX.right) / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">Tokens arriving, as a share of what eight servers can read</text></svg>
<p class="rp-foot">Mean wait until a prompt has been read, with the same hour played slower and faster. Simulated.</p>`;
}
