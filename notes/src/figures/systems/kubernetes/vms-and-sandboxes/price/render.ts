// Markup for the price figure. Without scripts every answer shows; with them
// a row keeps its answer back until the reader has set the mark.

import { esc } from "#lib/format.ts";
import { HIGH, LOW, OPS, TICKS, added, duration, inWords, place, ratio, time, type Op } from "./model.ts";

const at = (x: number): string => `--at:${place(x).toFixed(4)}`;
const TICK_TEXT: Record<number, string> = { 0.1: "10 times faster", 1: "the same", 10: "10 times as long", 100: "100" };

export function rowHtml(op: Op, shown: boolean, live: boolean): string {
  const r = ratio(op.id);
  const t = time(op.id);
  const from = Math.min(place(1), place(r));
  const span = Math.abs(place(r) - place(1));
  const answer = shown
    ? `<b>${inWords(r)}</b> <span class="sp-time">${duration(t.gvisor)}</span><span class="sp-more">${added(op)}</span>`
    : `<span class="sp-ask">your guess?</span>`;
  const mark = shown ? `<i class="sp-bar" style="--from:${from.toFixed(4)};--span:${span.toFixed(4)}"></i><i class="sp-dot" style="${at(r)}"></i>` : "";
  return `<li data-op="${op.id}"${shown ? ' class="sp-shown"' : ""}>
<span class="sp-what" id="sp-${op.id}">${esc(op.what)} <span class="sp-runc">${duration(t.runc)} under runc</span></span>
<span class="sp-track">${TICKS.map((x) => `<i class="sp-line${x === 1 ? " sp-one" : ""}" style="${at(x)}"></i>`).join("")}${mark}<input type="range" min="${LOW.toFixed(3)}" max="${HIGH.toFixed(3)}" step="any" value="0" aria-labelledby="sp-${op.id}" aria-valuetext="the same"${live ? "" : " disabled"}></span>
<span class="sp-answer" aria-live="polite">${answer}</span></li>`;
}

export function render(): string {
  const axis = TICKS.map((x) => `<span style="${at(x)}">${TICK_TEXT[x]}</span>`).join("");
  return `<div class="sp-axis" aria-hidden="true"><span class="sp-scale">${axis}</span></div>
<ol data-part="rows">${OPS.map((op) => rowHtml(op, true, false)).join("")}</ol>
<p class="sp-foot"><span><i class="sp-dot"></i> gVisor, against runc on the same node</span> <span class="sp-mine"><i class="sp-ring"></i> your guess</span> <button type="button" name="rest" hidden>Show the rest</button></p>`;
}
