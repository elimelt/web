import { count } from "#lib/format.ts";
import { SHAPES, TABLES, TICKS, across, met, piles, type Shape } from "./model.ts";

const pc = (x: number) => `${x.toFixed(2)}%`;
const name = (s: Shape) => `${s.rows} row${s.rows > 1 ? "s" : ""} of ${count(s.width)}`;
const HIGH = 10; // dots in a column of a pile
const STEP = 5.5; // pixels from dot to dot

export const describe = (s: Shape): string => {
  const low = s.worst.filter((w) => w < 200_000);
  const range = (w: number[]) => `${count(w[0])} to ${count(w.at(-1)!)}`;
  const parts = [low, s.worst.slice(low.length)].filter((w) => w.length).map((w) => `${range(w)} in ${w.length}`);
  return `${name(s)}: the typical page is ${count(s.typical)} views too high. Of ${TABLES} tables, the worst page is too high by ${parts.join(" and by ")}.`;
};

/** The table itself, drawn so that every one has the same area. */
const drawing = (s: Shape): string => `<span class="ts-table" style="width:${pc((s.width / 4096) * 100)};height:${s.rows * 4}px"></span>`;

/** A pile of rings, one for each table, in columns of at most ten. */
function pile({ at, size }: { at: number; size: number }): string {
  const columns = Math.ceil(size / HIGH);
  return Array.from({ length: size }, (_, i) => {
    const column = i % columns;
    const inColumn = Math.ceil((size - column) / columns);
    const x = (column - (columns - 1) / 2) * STEP;
    const y = (Math.floor(i / columns) - (inColumn - 1) / 2) * STEP;
    return `<i class="ts-worst" style="left:calc(${pc(at)} + ${x}px);top:calc(50% + ${y}px)"></i>`;
  }).join("");
}

function row(s: Shape, first: boolean): string {
  const high = met(s);
  const mid = (w: number[]) => w.reduce((sum, x) => sum + across(x), 0) / w.length;
  const label = (at: number, text: string) => `<em style="left:${pc(at)}">${text}</em>`;
  const said = first
    ? label(across(s.typical), "typical page") + label(mid(s.worst), "worst page")
    : high
      ? label(mid(s.worst.slice(0, -high)), `${TABLES - high} tables`) + label(mid(s.worst.slice(-high)), `${high} tables`)
      : "";
  return `<div class="ts-row"><div class="ts-shape"><b>${name(s)}</b>${drawing(s)}</div>
<div class="ts-plot">${TICKS.map((t) => `<i class="ts-grid" style="left:${pc(across(t))}"></i>`).join("")}${piles(s.worst).map(pile).join("")}<i class="ts-typical" style="left:${pc(across(s.typical))}"></i>${said}
<span class="ts-low" style="right:${pc(100 - across(s.typical))}">${count(s.typical)}</span></div></div>`;
}

export function render(): string {
  return `${SHAPES.map((s, i) => row(s, i === 0)).join("\n")}
<div class="ts-row ts-axis"><div class="ts-shape"></div><div class="ts-plot">${TICKS.map((t) => `<span style="left:${pc(across(t))}">${count(t)}</span>`).join("")}</div></div>
<p class="ts-key">How many views too high, on a logarithmic scale. A dot is the median page. Each ring is the worst page of one table, 20 for every shape.</p>`;
}
