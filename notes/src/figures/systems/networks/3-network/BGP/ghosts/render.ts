// Markup for the withdrawal figure: one row per network, one box per route it
// goes on using, all on one time scale.

import { hunt, type Belief, type Hunt } from "./model.ts";

export const START = { others: 4, rule: false, seed: 1 };
export const [FEWEST, MOST] = [3, 7];
/** End of the time axis in seconds, past the slowest of the runs the button can reach. */
export const END = 0.17;
/** Runs the button steps through. */
export const RUNS = 20;

/** Width in px of a lane on a phone, and in the column of a wide page. */
const [NARROW, WIDE] = [300, 576];

/** Height in rem that the rows share, however many there are, so that nothing below them moves. */
const ROOM = 9.8;
/** A lane is no taller than this, and leaves this much above it. */
const [TALLEST, GAP] = [1.7, 0.2];

/** Room a label needs at 12.8 px, with a little to spare. */
export const need = (text: string): number => 6 + [...text].reduce((w, c) => w + (c === " " ? 3.6 : c === "i" || c === "r" || c === "t" ? 5 : 7.8), 0);

/** A label that would be cut is left out: everywhere, or only on a phone. */
function label(b: Belief, text: string): string {
  const share = (b.to - b.from) / END;
  return share * WIDE < need(text) ? "" : share * NARROW < need(text) ? `<i class="bg-roomy">${text}</i>` : `<i>${text}</i>`;
}

const pct = (t: number) => `${((Math.min(t, END) / END) * 100).toFixed(2)}%`;

export function rowsHtml(h: Hunt): string {
  const row = ROOM / h.lanes.length;
  const lane = Math.min(TALLEST, row - GAP);
  return h.lanes.map(({ net, beliefs }) => {
    const boxes = beliefs.filter((b) => b.to > b.from && b.to < Infinity).map((b) => {
      const text = !b.via ? "none" : b.via.length ? b.via.join(" ") : "direct";
      const shade = b.via ? Math.min(b.via.length, 6) : "none";
      return `<span class="bg-box bg-${shade}" style="left:${pct(b.from)};width:${pct(b.to - b.from)}">${label(b, text)}</span>`;
    }).join("");
    const last = beliefs.at(-1)!;
    const said = beliefs.map((b) => (b.via ? (b.via.length ? `through ${b.via.join(", ")}` : "direct") : "none")).join("; ");
    return `<div class="bg-row" style="height:${row.toFixed(3)}rem;padding-top:${(row - lane).toFixed(3)}rem;line-height:${lane.toFixed(3)}rem"><span class="bg-net">${net}</span><span class="bg-lane" style="height:${lane.toFixed(3)}rem" role="img" aria-label="Network ${net}, routes in turn: ${said}">${boxes}<span class="bg-end" style="left:${pct(last.from)}"></span></span></div>`;
  }).join("");
}

export function axisHtml(): string {
  const ticks = [0, 50, 100, 150].map((ms) => `<span style="left:${pct(ms / 1000)}">${ms ? ms : "withdrawal"}${ms === 50 ? " ms" : ""}</span>`).join("");
  return `<div class="bg-axis" aria-hidden="true">${ticks}</div>`;
}

export function scoreHtml(h: Hunt, seed: number): string {
  return `Run ${seed}: <b>${h.messages} messages</b>, and ${Math.round(h.settle * 1000)} ms until the last one arrives.`;
}

export function render(): string {
  const h = hunt(START.others, START.rule, START.seed);
  return `<div class="bg-set"><label>Networks besides the origin <input type="range" name="others" min="${FEWEST}" max="${MOST}" value="${START.others}" disabled> <output data-part="count">${START.others}</output></label>
<label><input type="checkbox" name="rule" disabled> routes from peers go to customers only</label></div>
<div class="bg-rows" data-part="rows">${rowsHtml(h)}</div>
${axisHtml()}
<p class="bg-score"><span data-part="score" aria-live="polite">${scoreHtml(h, START.seed)}</span> <button type="button" name="again" disabled>Run again with other delays</button></p>
<p class="bg-note">A simulation. Each row is a network, and each box the route it uses: 4 3 2 leads through 4, then 3, then 2, to the origin. Grey is its own link to the origin, and longer routes are stronger orange. A gap means no route, and the bar marks the loss of the last one.</p>`;
}
