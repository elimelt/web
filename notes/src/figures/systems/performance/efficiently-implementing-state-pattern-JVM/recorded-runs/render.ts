// One band per run, all on one scale from zero. The upper lane of a band is the
// inline version and the lower lane the AtomicReference one.

import { RUNS, mean, perCall, type Design, type Run } from "./model.ts";

const MAX = 0.21;
const TICKS = [0, 0.05, 0.1, 0.15, 0.2];
const DESIGNS: Design[] = ["inline", "atomic"];
const left = (t: number): string => `${((100 * t) / MAX).toFixed(2)}%`;

const LINES = TICKS.map((t) => `<span style="left:${left(t)}"></span>`).join("");

function lane(run: Run, design: Design): string {
  const times = perCall(run, design);
  const dots = times.map((t) => `<i class="${design}" style="left:${left(t)}"></i>`).join("");
  const average = times.length > 1 ? `<b class="${design}" style="left:${left(mean(times))}"></b>` : "";
  return `<div class="rr-lane">${average}${dots}</div>`;
}

const band = (run: Run): string =>
  `<li><p><strong>${run.name}</strong> ${run.detail}</p><div class="rr-band">${LINES}${DESIGNS.map((d) => lane(run, d)).join("")}</div></li>`;

export function render(): string {
  const grid = TICKS.map((t) => `<span style="left:${left(t)}">${t === 0 ? "0" : t.toFixed(2)}</span>`).join("");
  return `<p class="rr-key"><span><i class="inline"></i> inline, plain field</span> <span><i class="atomic"></i> polymorphic, AtomicReference</span> <span><b></b> average</span></p>
<ol>${RUNS.map(band).join("")}</ol>
<div class="rr-axis" aria-hidden="true">${grid}</div>
<p class="rr-unit">µs for one call; each mark is one thread's loop</p>`;
}
