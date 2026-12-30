import { KIB, RATIO, x, y } from "./model.ts";

const pc = (v: number): string => `${Number(v.toFixed(2))}%`;
const line = (cores: 1 | 4): string => RATIO[cores].map((r, i) => `${i ? "L" : "M"}${(10 * x(KIB[i])).toFixed(1)} ${(1000 - 10 * y(r)).toFixed(1)}`).join("");
const MIB = 1024;

export function render(): string {
  const ys: [number, string][] = [[2, "2×"], [1, "same"], [1 / 2, "½"], [1 / 4, "¼"], [1 / 8, "⅛"], [1 / 16, "1/16"]];
  const xs: [number, string][] = [[16, "16 KiB"], [256, "256 KiB"], [4 * MIB, "4 MiB"], [64 * MIB, "64 MiB"], [1024 * MIB, "1 GiB"]];
  const marks: [number, string][] = [[48, "L1"], [2 * MIB, "one core’s L2"], [260 * MIB, "L3"]];
  return `<div class="sr-plot"><div class="sr-stage" role="img" aria-label="Speed of a streaming copy over a plain copy, by size of the two arrays. On one core about a sixteenth in L1, a third in L2, equal from 4 to 128 MiB and about one and a half beyond 384 MiB. On four cores the same steps come at larger sizes.">
<div class="sr-gain" style="bottom:${pc(y(1))}"></div>
${ys.map(([v, t]) => `<span class="sr-y${v === 1 ? " sr-one" : ""}" style="bottom:${pc(y(v))}"><b>${t}</b></span>`).join("")}
${marks.map(([v, t]) => `<span class="sr-mark" style="left:${pc(x(v))}"><b>${t}</b></span>`).join("")}
<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><path fill="none" class="sr-four" d="${line(4)}"/><path fill="none" class="sr-single" d="${line(1)}"/></svg>
<span class="sr-label sr-l1" style="left:${pc(x(330))};bottom:${pc(y(0.4))}">1 core</span>
<span class="sr-label sr-l4" style="left:${pc(x(2 * MIB) + 2)};bottom:${pc(y(0.24))}">4 cores</span>
<span class="sr-side" style="bottom:${pc(y(1.13))}">streaming faster</span><span class="sr-side" style="bottom:${pc(y(0.59))}">streaming slower</span>
</div><div class="sr-x" aria-hidden="true">${xs.map(([v, t]) => `<span style="left:${pc(x(v))}">${t}</span>`).join("")}</div>
<p class="sr-unit">size of the two arrays together</p></div>`;
}
