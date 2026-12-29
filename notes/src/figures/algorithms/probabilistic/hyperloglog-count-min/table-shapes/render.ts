import { count } from "#lib/format.ts";
import { SHAPES, TICKS, across, type Shape } from "./model.ts";

const pc = (x: number) => `${x.toFixed(2)}%`;
const name = (s: Shape) => `${s.rows} row${s.rows > 1 ? "s" : ""} of ${count(s.width)}`;

export const describe = (s: Shape): string => `${name(s)}: half the pages are ${count(s.median)} views or more too high, one in a hundred ${count(s.p99)}, the worst ${count(s.worst)}.`;

/** The table itself, drawn so that every one has the same area. */
const drawing = (s: Shape): string => `<span class="ts-table" style="width:${pc((s.width / 4096) * 100)};height:${s.rows * 4}px"></span>`;

function row(s: Shape, first: boolean): string {
  const [median, p99, worst] = [s.median, s.p99, s.worst].map(across);
  const word = (at: number, text: string) => (first ? `<em style="left:${pc(at)}">${text}</em>` : "");
  return `<div class="ts-row"><div class="ts-shape"><b>${name(s)}</b>${drawing(s)}</div>
<div class="ts-plot">${TICKS.map((t) => `<i class="ts-grid" style="left:${pc(across(t))}"></i>`).join("")}<i class="ts-span" style="left:${pc(median)};right:${pc(100 - worst)}"></i><i class="ts-median" style="left:${pc(median)}"></i><i class="ts-p99" style="left:${pc(p99)}"></i><i class="ts-worst" style="left:${pc(worst)}"></i>${word(median, "typical")}${word(worst, "worst")}
<span class="ts-low" style="right:${pc(100 - median)}">${count(s.median)}</span><span class="ts-high" style="left:${pc(worst)}">${count(s.worst)}</span></div></div>`;
}

export function render(): string {
  return `${SHAPES.map((s, i) => row(s, i === 0)).join("\n")}
<div class="ts-row ts-axis"><div class="ts-shape"></div><div class="ts-plot">${TICKS.map((t) => `<span style="left:${pc(across(t))}">${count(t)}</span>`).join("")}</div></div>
<p class="ts-key">Views too many, on a logarithmic scale. The dot is the median page, the tick the 99th percentile, the ring the worst page.</p>`;
}
