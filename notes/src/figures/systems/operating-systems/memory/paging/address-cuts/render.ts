// Markup of the cuts: the 36 page bits with movable cuts, the bill for the
// tables, and that bill beside the cheapest one for every number of reads.

import { BITS, MOST, PAGES, best, cost, levels, places, size, sizes, type Level } from "./model.ts";

/** Two levels, the plainest tree. */
export const START = [18];
const REAL = [9, 9, 9, 9];
const BEST = best();

const pct = (n: number): string => `${n.toFixed(2)}%`;
const LOW = 13; // 8 KiB
const HIGH = 40; // 1 TiB
const x = (reads: number): number => ((reads - 0.5) / MOST) * 100;
const y = (bytes: number): number => ((HIGH - Math.log2(bytes)) / (HIGH - LOW)) * 100;
const at = (reads: number, bytes: number): string => `left:${pct(x(reads))};top:${pct(y(bytes))}`;

export function rulerHtml(cuts: number[], live: boolean): string {
  const s = sizes(cuts);
  const groups = s.map((b) => `<span class="ac-group" style="flex-grow:${b}">${b}</span>`).join("");
  const handles = cuts
    .map((c, i) => `<i class="ac-cut" role="slider"${live ? ' tabindex="0"' : ""} data-cut="${i}" style="left:${pct((c / BITS) * 100)}" aria-label="Cut ${i + 1} of ${cuts.length}" aria-valuemin="1" aria-valuemax="${BITS - 1}" aria-valuenow="${c}" aria-valuetext="after ${c} bits, groups of ${s.join(", ")}"></i>`)
    .join("");
  return `${groups}${handles}`;
}

const term = (l: Level): string => `<span class="ac-term">${l.tables} × ${size(l.bytes)}</span>`;

export function billHtml(cuts: number[]): string {
  const cut = sizes(cuts);
  const l = levels(cut);
  const n = cut.length;
  const least = BEST[n].cost;
  const mine = cost(cut);
  const run = Math.max(...l.map((v) => v.bytes)) / 4096;
  const note = mine === least ? `Nothing with ${n === 1 ? "1 read" : `${n} reads`} is smaller.` : `The least possible with ${n} reads is ${size(least)}.`;
  return `<b>${n} ${n === 1 ? "read" : "reads"}, ${size(mine)}</b> of tables <span class="ac-sum">= ${l.map(term).join(" + ")}</span><br>${note}${run > 1 ? ` The largest table needs ${Math.round(run).toLocaleString("en-US")} frames in a row.` : " Every table fits in one frame."}`;
}

export function dotHtml(cuts: number[]): string {
  const cut = sizes(cuts);
  const right = cut.length > 9;
  return `<i class="ac-dot ac-mine" style="${at(cut.length, cost(cut))}"></i><span class="ac-label ac-mine-label${right ? " ac-left" : ""}" style="${at(cut.length, cost(cut))}">your cut</span>`;
}

function plot(): string {
  const line = BEST.slice(1).map((b, i) => `${x(i + 1).toFixed(2)},${y(b.cost).toFixed(2)}`).join(" ");
  const ticks = [
    [2 ** 14, "16 KiB"],
    [2 ** 20, "1 MiB"],
    [2 ** 26, "64 MiB"],
    [2 ** 32, "4 GiB"],
    [2 ** 38, "256 GiB"],
  ] as const;
  const data = PAGES.length * 4096;
  return `<div class="ac-plot" role="img" aria-label="Bytes of page tables against reads for one address. The least possible falls from 512 GiB with one read to 50 KiB with four, then barely falls.">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${ticks.map(([b]) => `<path class="ac-grid" d="M0 ${y(b).toFixed(2)}H100"/>`).join("")}<path class="ac-data" d="M0 ${y(data).toFixed(2)}H100"/><polyline class="ac-best" points="${line}"/></svg>
${ticks.map(([b, t]) => `<span class="ac-tick" style="top:${pct(y(b))}">${t}</span>`).join("")}
${Array.from({ length: MOST }, (_, i) => `<span class="ac-read" style="left:${pct(x(i + 1))}">${i + 1}</span>`).join("")}
<span class="ac-label ac-data-label" style="top:${pct(y(data))}">the pages themselves, ${size(data)}</span>
<span class="ac-label ac-best-label" style="${at(1, BEST[1].cost)}">least possible</span>
${BEST.slice(1).map((b, i) => `<i class="ac-dot" style="${at(i + 1, b.cost)}"></i>`).join("")}
<i class="ac-dot ac-real" style="${at(4, cost(REAL))}"></i><span class="ac-label ac-real-label" style="${at(4, cost(REAL))}">x86-64: 9 9 9 9</span>
<div data-part="dot">${dotHtml(START)}</div></div>
<p class="ac-axis">reads to translate one address</p>`;
}

export function render(): string {
  return `<p class="ac-title"><span>36 page bits, cut into groups</span><span class="ac-buttons"><button type="button" data-part="fewer" disabled>one cut fewer</button> <button type="button" data-part="more" disabled>one cut more</button></span></p>
<div class="ac-ruler" data-part="ruler">${rulerHtml(START, false)}</div>
<p class="ac-bill" data-part="bill" aria-live="polite">${billHtml(START)}</p>
<p class="ac-y">bytes of page tables</p>
${plot()}`;
}

export { places };
