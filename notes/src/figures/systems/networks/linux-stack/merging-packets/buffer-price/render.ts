// A still plot. Points and words are placed in per cent, so that they keep
// their size on a narrow screen.

import data from "./data.json" with { type: "json" };
import type { Point } from "./model.ts";

const points = (data as Point[]).filter((p) => !p.sum);
const of = (kind: Point["kind"]) => points.filter((p) => p.kind === kind);
const MAX_X = 47, MAX_Y = 34;
const left = (x: number) => ((x / MAX_X) * 100).toFixed(2);
const top = (y: number) => (100 - (y / MAX_Y) * 100).toFixed(2);

export function render(): string {
  const order = of("in order");
  const dots = points
    .map((p) => `<i class="bp-${p.kind.replace(" ", "-")}" style="left:${left(p.buffers)}%;top:${top(p.us)}%" title="${p.buffers} buffers, ${p.kind}: ${p.us.toFixed(1)} µs"></i>`)
    .join("");
  const lines = [10, 20, 30].map((y) => `<span class="bp-y" style="top:${top(y)}%">${y}${y === 30 ? " µs" : ""}</span>`).join("");
  const ticks = [1, 15, 30, 45].map((x) => `<span class="bp-x" style="left:${left(x)}%">${x}</span>`).join("");
  const last = (kind: Point["kind"]) => of(kind).find((p) => p.buffers === 45)!.us;
  return `<p class="bp-title">CPU time to receive the same 45 packets</p>
<div class="bp-plot" role="img" aria-label="CPU time against the number of buffers: ${points.map((p) => `${p.buffers} buffers, ${p.kind}, ${p.us.toFixed(1)} microseconds`).join("; ")}">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${order.map((p) => `${left(p.buffers)},${top(p.us)}`).join(" ")}"/></svg>
${lines}${ticks}${dots}
<span class="bp-label" style="right:${(100 - +left(43.5)).toFixed(2)}%;top:${top(last("swapped"))}%">neighbours swapped</span>
<span class="bp-label" style="right:${(100 - +left(27)).toFixed(2)}%;top:${top(22)}%">in order</span>
<span class="bp-label" style="right:${(100 - +left(43.5)).toFixed(2)}%;top:${top(last("off") - 6)}%">GRO switched off</span>
</div>
<p class="bp-axis">buffers they reach IP in</p>`;
}
