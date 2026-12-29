// Markup for the cuts: a row of layers with four cuts to drag, and over each
// run a column with everything in memory when that run is at its fullest.

import { EVEN, INPUT, LAYER, LAYERS, MiB, fullest, lowest, runs, type Run } from "./model.ts";

const BEST = fullest(lowest(4)).bytes;
/** Layers a column has room for. A higher one is drawn torn off at the top. */
const ROOM = 7;
const pct = (n: number): string => `${((n / LAYERS) * 100).toFixed(3)}%`;
const span = (r: Run): string => (r.layers === 1 ? `layer ${r.from} is` : `layers ${r.from} to ${r.from + r.layers - 1} are`);

export function columnsHtml(cuts: number[]): string {
  const top = fullest(cuts);
  return runs(cuts)
    .map((r) => {
      const max = r.bytes === top.bytes;
      return `<div class="sc-column${r.rebuilt ? " sc-rebuilt" : " sc-kept"}${max ? " sc-max" : ""}${r.layers > ROOM ? " sc-torn" : ""}${r.layers === 1 ? " sc-thin" : ""}" style="left:${pct(r.from - 1)};width:${pct(r.layers)};--inputs:${((r.inputs * INPUT) / LAYER).toFixed(4)}"><b>${(r.bytes / MiB).toFixed(1)}</b><i class="sc-inputs"></i>${"<i></i>".repeat(Math.min(r.layers, ROOM))}</div>`;
    })
    .join("");
}

export function layersHtml(cuts: number[]): string {
  const last = cuts.at(-1)!;
  const starts = [0, ...cuts.slice(0, -1)];
  return Array.from({ length: LAYERS }, (_, l) => `<span class="${l >= last ? "sc-kept" : "sc-rebuilt"}${starts.includes(l) ? " sc-first" : ""}">${l + 1}</span>`).join("");
}

export const place = (c: number): string => (c === LAYERS ? "after the last layer" : `after layer ${c}`);

export function cutsHtml(cuts: number[], live: boolean): string {
  return cuts
    .map((c, i) => `<button type="button" class="sc-cut" role="slider" data-cut="${i}" aria-label="Cut ${i + 1}" aria-valuemin="1" aria-valuemax="${LAYERS}" aria-valuenow="${c}" aria-valuetext="${place(c)}" style="left:${pct(c)}"${live ? "" : " disabled"}></button>`)
    .join("");
}

export function saysHtml(cuts: number[]): string {
  const top = fullest(cuts);
  const again = cuts.at(-1)!;
  const why = top.rebuilt ? `while ${span(top).replace(/ (is|are)$/, "")} ${top.layers === 1 ? "is" : "are"} rebuilt` : `when the forward pass ends`;
  return `At most <b>${(top.bytes / MiB).toFixed(1)} MiB</b>, ${why}. ${again === LAYERS ? "All 16" : `${again} of 16`} layers run a second time.${top.bytes === BEST ? ` <span class="sc-done">No other four cuts do as well.</span>` : ""}`;
}

export function render(): string {
  return `<p class="sc-title">MiB in memory while a run’s layers are needed</p>
<p class="sc-key"><span><i class="sc-rebuilt"></i>a layer, rebuilt</span><span><i class="sc-inputs"></i>saved inputs</span><span data-part="kept" hidden><i class="sc-kept"></i>a layer, kept</span></p>
<div class="sc-box"><div class="sc-columns" data-part="columns">${columnsHtml(EVEN)}</div>
<div class="sc-row" data-part="row"><div class="sc-layers-row" data-part="layers">${layersHtml(EVEN)}</div><div data-part="cuts">${cutsHtml(EVEN, false)}</div></div></div>
<p class="sc-says" data-part="says" aria-live="polite">${saysHtml(EVEN)}</p>`;
}
