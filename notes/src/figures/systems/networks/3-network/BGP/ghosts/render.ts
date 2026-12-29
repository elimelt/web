// Markup for the withdrawal figure: one row per network, one box per route it
// goes on believing in, all on one time scale.

import { hunt, type Hunt } from "./model.ts";

export const START = { others: 4, rule: false, seed: 1 };
export const [FEWEST, MOST] = [3, 7];
/** End of the time axis in seconds, past the slowest of the runs the button can reach. */
export const END = 0.17;
/** Runs the button steps through. */
export const RUNS = 20;

const pct = (t: number) => `${((Math.min(t, END) / END) * 100).toFixed(2)}%`;

export function rowsHtml(h: Hunt): string {
  return h.lanes.map(({ net, beliefs }) => {
    const boxes = beliefs.filter((b) => b.via && b.to > b.from).map((b) => {
      const text = b.via!.length ? b.via!.join(" ") : "direct";
      return `<span class="bg-box bg-${Math.min(b.via!.length, 6)}" style="left:${pct(b.from)};width:${pct(b.to - b.from)}"><i>${text}</i></span>`;
    }).join("");
    const last = beliefs.at(-1)!;
    const said = beliefs.map((b) => (b.via ? (b.via.length ? `through ${b.via.join(", ")}` : "direct") : "none")).join("; ");
    return `<div class="bg-row"><span class="bg-net">${net}</span><span class="bg-lane" role="img" aria-label="Network ${net}, routes in turn: ${said}">${boxes}<span class="bg-end" style="left:${pct(last.from)}"></span></span></div>`;
  }).join("");
}

export function axisHtml(): string {
  const ticks = [0, 50, 100, 150].map((ms) => `<span style="left:${pct(ms / 1000)}">${ms ? ms : "you withdraw"}${ms === 150 ? " ms" : ""}</span>`).join("");
  return `<div class="bg-axis" aria-hidden="true">${ticks}</div>`;
}

export function scoreHtml(h: Hunt): string {
  return `<b>${h.messages} messages</b>, and ${Math.round(h.settle * 1000)} ms until the last one has arrived.`;
}

export function render(): string {
  const h = hunt(START.others, START.rule, START.seed);
  return `<div class="bg-set"><label>Networks besides you <input type="range" name="others" min="${FEWEST}" max="${MOST}" value="${START.others}" disabled> <output data-part="count">${START.others}</output></label>
<label><input type="checkbox" name="rule" disabled> everyone follows the rule</label></div>
<div class="bg-rows" data-part="rows">${rowsHtml(h)}</div>
${axisHtml()}
<p class="bg-score"><span data-part="score" aria-live="polite">${scoreHtml(h)}</span> <button type="button" name="again" disabled>Other delays</button></p>
<p class="bg-note">A simulation. Each row is a network, each box a route it believes in: 4 3 2 leads through 4, then 3, then 2, to you. At the bar it gives up for good.</p>`;
}
