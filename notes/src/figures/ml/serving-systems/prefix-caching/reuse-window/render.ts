// Markup for the reuse window: one row for each kind of traffic, a line where
// a block is dropped, blue before it and orange after it.

import { AXIS, SIZES, START, TALLEST, TRACES, WIDTH, place, shapes } from "./model.ts";

const NAMES: Record<string, string> = { "bailian-chat": "Chat", "bailian-coder": "Coding", "bailian-api": "API calls" };
const TICKS: [number, string][] = [[1, "1 s"], [10, "10 s"], [60, "1 min"], [600, "10 min"], [3600, "1 h"]];

const pc = (x: number): string => `${((x / WIDTH) * 100).toFixed(2)}%`;
export const memory = (gib: number): string => (gib < 1024 ? `${gib} GiB` : `${gib / 1024} TiB`);
export const percent = (x: number): string => `${Math.round(x * 100)}%`;
export const wait = (s: number | null): string => (s === null ? "nothing evicted" : `evicted after ${s < 100 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`}`);

/** Everything in a row that changes with the memory. */
export function plot(trace: number, k: number): string {
  const lasts = TRACES[trace].lasts[k];
  const x = lasts === null ? AXIS : place(lasts);
  const bars = shapes(trace, lasts)
    .filter((s) => s.h > 0)
    .map((s) => `<i class="${s.reused ? "rw-reused" : "rw-computed"}" style="left:${pc(s.x)};width:calc(${pc(s.w)} + 0.4px);height:${((s.h / TALLEST) * 100).toFixed(1)}%"></i>`)
    .join("");
  // The label stands on the side of the line that has room for it.
  return `<div class="rw-bars">${bars}</div><div class="rw-line" style="left:${pc(x)}"><span class="${x > WIDTH / 2 ? "rw-before" : ""}">${wait(lasts)}</span></div>`;
}

export const share = (trace: number, k: number): string => percent(TRACES[trace].replayed[k]);

export function render(): string {
  const rows = TRACES.map(
    (t, i) => `<div class="rw-row"><p class="rw-head"><b>${NAMES[t.name]}</b> <span><output name="share-${i}">${share(i, START)}</output> reused</span></p>
<div class="rw-plot" data-part="plot-${i}">${plot(i, START)}</div></div>`,
  ).join("");
  const ticks = `<span class="rw-first">&lt; 0.1 s</span>` + TICKS.map(([s, name]) => `<span style="left:${pc(place(s))}">${name}</span>`).join("");
  return `<label class="rw-slider"><span>Memory for stored K,V <output name="size">${memory(SIZES[START])}</output></span><input type="range" name="step" min="0" max="${SIZES.length - 1}" step="1" value="${START}" aria-label="Memory for stored K,V" aria-valuetext="${memory(SIZES[START])}" disabled><span class="rw-ends" aria-hidden="true"><small>${memory(SIZES[0])}</small><small>${memory(SIZES.at(-1)!)}</small></span></label>
${rows}
<div class="rw-axis" aria-hidden="true">${ticks}<span class="rw-new" style="left:${pc(AXIS + (WIDTH - AXIS) / 2)}">never sent before</span></div>
<p class="rw-foot">Time since the same text was last sent after the same beginning, log scale. Each row’s area is all its prompt tokens: <span class="reused">reused</span> or <span class="computed">computed</span>.</p>`;
}
