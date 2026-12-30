// Markup for the two cures. The built page shows both; the script hides them
// until the reader has said what each will do.

import { CUT, ORDER, START, X, Y, place, type Point } from "./model.ts";

const css = (p: Point): string => {
  const [x, y] = place(p);
  return `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%`;
};
const line = (points: Point[]): string => points.map((p) => place(p).map((v) => v.toFixed(2)).join(",")).join(" ");
const dot = (p: Point, cls: string, side: string, text = p.label): string => `<span class="lc-dot ${cls}" style="${css(p)}"><small class="lc-${side}">${text}</small></span>`;

export const LEADS = [
  `Serve the shortest answer first, and the typical wait falls. Do the unluckiest 1% then wait <button type="button" data-part="show">less</button> or <button type="button" data-part="show">longer</button>?`,
  `Longer: over ${Math.floor(ORDER[0].worst / 60)} min instead of ${Math.round(START.worst)} s. Now go back to arrival order and cut every prompt into 512-token pieces. Click where that lands, or <button type="button" data-part="show">show me</button>.`,
  `Shortest answer first, with and without a limit on waiting, and arrival order with prompts cut into pieces.`,
];

export function render(): string {
  const yt = Y.ticks.map((v) => `<span style="top:${place({ median: 1, worst: v })[1].toFixed(2)}%">${v < 300 ? `${v} s` : `${v / 60} min`}</span>`).join("");
  const xt = X.ticks.map((v) => `<span style="left:${place({ median: v, worst: 10 })[0].toFixed(2)}%">${v} s</span>`).join("");
  const grid = Y.ticks.map((v) => `<line x1="0" x2="100" y1="${place({ median: 1, worst: v })[1].toFixed(2)}" y2="${place({ median: 1, worst: v })[1].toFixed(2)}"/>`).join("") + X.ticks.map((v) => { const at = place({ median: v, worst: 10 })[0].toFixed(2); return `<line x1="${at}" x2="${at}" y1="0" y2="100"/>`; }).join("");
  return `<p class="lc-lead" data-part="lead" aria-live="polite">${LEADS[2]}</p>
<p class="lc-y">One in 100 waits longer than this for its first token. Each line is about 3 times the next.</p>
<div class="lc-frame"><div class="lc-yt" aria-hidden="true">${yt}</div>
<div class="lc-plot" data-part="plot">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><g class="lc-grid">${grid}</g><polyline class="lc-order" data-stage="1" points="${line([START, ...ORDER.toReversed()])}"/><polyline class="lc-cut" data-stage="2" points="${line([START, ...CUT])}"/></svg>
${dot(START, "lc-start", "above")}
<div data-stage="1">${dot(ORDER[0], "lc-order lc-big", "right", "shortest first")}${ORDER.slice(1).map((p, i) => dot(p, "lc-order", i ? "above" : "below", i ? p.label : `limit ${p.label}`)).join("")}</div>
<div data-stage="2">${CUT.map((p, i) => dot(p, `lc-cut${i === CUT.length - 1 ? " lc-big" : ""}`, i === CUT.length - 1 ? "right" : "corner", `pieces of ${p.label}`)).join("")}</div>
<span class="lc-guess" data-part="guess" hidden><small>your guess</small></span>
</div>
<div class="lc-xt" aria-hidden="true">${xt}</div></div>
<p class="lc-x">Typical time to first token</p>`;
}
