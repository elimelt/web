// Markup for mean wait against load. Three rules stand still and the fourth,
// match minus price times queue, moves with the slider. From figure_data.py.

import data from "./data.json" with { type: "json" };

/** The last recorded price is no price: it ignores the caches. It is the still line. */
export const PRICES = data.prices.slice(0, -1);
export const QUEUE = data.prices.at(-1)!;
export const START = PRICES.findIndex((p) => p.price === 1);

const W = 480;
const H = 330;
const BOX = { left: 42, right: 14, top: 18, bottom: 40 };
const [LOW, HIGH] = [1, 600];
const X0 = data.loads[0];
const X1 = data.loads.at(-1)!;

export const x = (load: number): number => BOX.left + ((load - X0) / (X1 - X0)) * (W - BOX.left - BOX.right);
export const y = (wait: number): number => H - BOX.bottom - (Math.log(wait / LOW) / Math.log(HIGH / LOW)) * (H - BOX.top - BOX.bottom);
const line = (waits: number[]): string => waits.map((w, i) => `${x(data.loads[i]).toFixed(1)},${y(w).toFixed(1)}`).join(" ");
const still = (waits: number[], kind: string): string => `<polyline class="rp-line ${kind}" fill="none" points="${line(waits)}"/>`;
const name = (load: number, wait: number, text: string, kind: string, anchor = "start"): string => `<text class="rp-text rp-name ${kind}" x="${x(load).toFixed(1)}" y="${y(wait).toFixed(1)}" text-anchor="${anchor}">${text}</text>`;

export const price = (k: number): string => (String(PRICES[k].price));
export const state = (k: number): string => `In the recorded hour: <b>${(PRICES[k].reuse * 100).toFixed(0)}%</b> reused, mean wait <b>${PRICES[k].mean.toFixed(1)} s</b>`;
export const moving = (k: number): string =>
  `<text class="rp-text rp-name rp-mine" x="${x(0.42).toFixed(1)}" y="${y(1.2).toFixed(1)}">match \u2212 ${price(k)} × queue</text><polyline class="rp-line rp-priced" fill="none" points="${line(PRICES[k].waits)}"/><circle class="rp-dot" cx="${x(data.load).toFixed(1)}" cy="${y(PRICES[k].mean).toFixed(1)}" r="5"/>`;

export function render(): string {
  const rows = [1, 2, 5, 10, 20, 50, 100, 200, 500].map((w) => `<line class="rp-grid" x1="${BOX.left}" x2="${W - BOX.right}" y1="${y(w).toFixed(1)}" y2="${y(w).toFixed(1)}"/><text class="rp-text" x="${BOX.left - 7}" y="${(y(w) + 4).toFixed(1)}" text-anchor="end">${w}${w === 500 ? " s" : ""}</text>`).join("");
  const columns = [0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6].map((l) => `<text class="rp-text" x="${x(l).toFixed(1)}" y="${H - BOX.bottom + 17}" text-anchor="middle">${Math.round(l * 100)}%</text>`).join("");
  return `<label class="rp-slider"><span>Price of a queued block <output name="price">${price(START)}</output></span><input type="range" name="step" min="0" max="${PRICES.length - 1}" step="1" value="${START}" aria-label="Price of a queued block, in matched blocks" aria-valuetext="${price(START)}" disabled></label>
<p class="rp-state" data-part="state">${state(START)}</p>
<svg class="rp-plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mean wait against load, on a logarithmic scale. Round robin and the shortest queue pass a minute before 120% load, hashing before 160%. A price of 1 has the lowest wait of the four up to 140% and passes hashing after that.">
${rows}${columns}<line class="rp-here" x1="${x(data.load).toFixed(1)}" x2="${x(data.load).toFixed(1)}" y1="${BOX.top}" y2="${H - BOX.bottom}"/>
${still(data.turns, "rp-turns")}${still(QUEUE.waits, "rp-queue")}${still(data.home, "rp-home")}
<g data-part="moving">${moving(START)}</g>
${name(0.78, 10, "round robin", "", "end")}${name(1.225, 100, "shortest", "rp-by-queue")}${name(1.225, 68, "queue", "rp-by-queue")}${name(0.905, 3.4, "hash", "rp-by-home", "end")}
<text class="rp-text" x="${(x(data.load) - 5).toFixed(1)}" y="${BOX.top + 26}" text-anchor="end">the recorded hour</text>
<text class="rp-text" x="${((BOX.left + W - BOX.right) / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">Load</text></svg>
<p class="rp-foot">Mean wait until a prompt has been read, on a logarithmic scale. Load is all tokens that arrive, as a share of what the eight servers could read with nothing reused; it is changed by playing the hour slower or faster. Simulated.</p>`;
}
