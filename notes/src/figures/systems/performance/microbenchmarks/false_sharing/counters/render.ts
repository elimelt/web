// Markup: the lines, and a scale from 0 to 150 ns with the recorded time.

import { LINE, STRIDES, layout, timing } from "./model.ts";

export const START = { stride: 8, start: 0 };
export const MAX = 150;
/** The strides named on the scale: four, two and one writer per line. */
const LABELLED = [8, 32, 64];

const ns = (v: number): string => (v < 10 ? v.toFixed(1) : v.toFixed(0));
export const place = (v: number): string => `${((v / MAX) * 100).toFixed(2)}%`;
const words = ["empty", "1 writer", "2 writers", "3 writers", "4 writers"];

export function linesHtml(stride: number, start: number): string {
  return layout(stride, start).map(({ line, at, writers }) => {
    const shared = writers > 1;
    const cells = at.map((t) => (t === null ? "<span></span>" : `<span class="fs-cell${shared ? " fs-waits" : ""}">T${t}</span>`)).join("");
    const what = writers ? `<b class="${shared ? "fs-shared" : "fs-alone"}">${words[writers]}</b>` : "";
    return `<div class="fs-line${writers ? "" : " fs-empty"}"><p class="fs-cap"><span>bytes ${line * LINE} to ${line * LINE + LINE - 1}</span>${what}</p><div class="fs-cells">${cells}</div></div>`;
  }).join("");
}

/** What the scale and the line under it show. */
export function answer(stride: number, start: number) {
  const t = timing(stride, start);
  if (!t) return { mark: null, text: "Only arrays that start at the beginning of a line were timed." };
  return { mark: t.median, text: `Counters ${stride} bytes apart: <b>${ns(t.median)} ns</b> per increment.` };
}

export function render(): string {
  const a = answer(START.stride, START.start);
  const label = (s: number) => `<span class="fc-known" style="left:${place(timing(s, 0)!.median)}">${s} apart</span>`;
  return `<div class="fc-controls"><fieldset><legend>bytes from one counter to the next</legend><div class="fc-strides">${STRIDES.map((s) => `<label><input type="radio" name="stride" value="${s}"${s === START.stride ? " checked" : ""} disabled><span>${s}</span></label>`).join("")}</div></fieldset>
<label class="fc-start"><span>the array starts at byte <output data-part="startAt">0</output></span><input type="range" name="start" min="0" max="56" step="8" value="0" disabled></label></div>
<div data-part="lines">${linesHtml(START.stride, START.start)}</div>
<div class="fc-scale"><p class="fc-head">ns per increment, four threads</p>
<div class="fc-axis">${LABELLED.map(label).join("")}<i class="fc-mark" data-part="mark" style="left:${place(a.mark!)}"></i></div>
<div class="fc-ticks" aria-hidden="true">${[0, 50, 100, 150].map((v) => `<span style="left:${place(v)}">${v}</span>`).join("")}</div></div>
<p class="fc-foot" data-part="say" aria-live="polite">${a.text}</p>`;
}
