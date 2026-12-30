// Markup for the plot of median against p99 TTFT. It is static.

import { CUT, ORDER, START, X, Y, place, type Point } from "./model.ts";

const css = (p: Point): string => {
  const [x, y] = place(p);
  return `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%`;
};
const line = (points: Point[]): string => points.map((p) => place(p).map((v) => v.toFixed(2)).join(",")).join(" ");
const dot = (p: Point, cls: string, side: string, text = p.label): string => `<span class="lc-dot ${cls}" style="${css(p)}"><small class="lc-${side}">${text}</small></span>`;

export function render(): string {
  const yt = Y.ticks.map((v) => `<span style="top:${place({ median: 1, worst: v })[1].toFixed(2)}%">${v < 300 ? `${v} s` : `${v / 60} min`}</span>`).join("");
  const xt = X.ticks.map((v) => `<span style="left:${place({ median: v, worst: 10 })[0].toFixed(2)}%">${v} s</span>`).join("");
  const grid = Y.ticks.map((v) => `<line x1="0" x2="100" y1="${place({ median: 1, worst: v })[1].toFixed(2)}" y2="${place({ median: 1, worst: v })[1].toFixed(2)}"/>`).join("") + X.ticks.map((v) => { const at = place({ median: v, worst: 10 })[0].toFixed(2); return `<line x1="${at}" x2="${at}" y1="0" y2="100"/>`; }).join("");
  return `<p class="lc-lead">Shortest answer first lowers the median TTFT and raises the p99, unless waiting is limited. Chunks of 512 tokens in arrival order lower both.</p>
<p class="lc-y">p99 time to first token. Both axes are logarithmic, and each line is about 3 times the next.</p>
<div class="lc-frame"><div class="lc-yt" aria-hidden="true">${yt}</div>
<div class="lc-plot">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><g class="lc-grid">${grid}</g><polyline class="lc-order" points="${line([START, ...ORDER.toReversed()])}"/><polyline class="lc-cut" points="${line([START, ...CUT])}"/></svg>
${dot(START, "lc-start", "above")}
<div>${dot(ORDER[0], "lc-order lc-big", "right", "shortest first")}${ORDER.slice(1).map((p, i) => dot(p, "lc-order", i ? "above" : "below", i ? p.label : `limit ${p.label}`)).join("")}</div>
<div>${CUT.map((p, i) => dot(p, `lc-cut${i === CUT.length - 1 ? " lc-big" : ""}`, i === CUT.length - 1 ? "right" : "corner", `chunks of ${p.label}`)).join("")}</div>
</div>
<div class="lc-xt" aria-hidden="true">${xt}</div></div>
<p class="lc-x">Median time to first token</p>`;
}
