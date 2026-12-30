// Markup for the price figure: ten operations, each a dot on one log scale.

import { esc } from "#lib/format.ts";
import { OPS, TICKS, added, duration, inWords, place, ratio, time, type Op } from "./model.ts";

const at = (x: number): string => `--at:${place(x).toFixed(4)}`;
const TICK_TEXT: Record<number, string> = { 0.1: "10 times faster", 1: "the same", 10: "10 times as long", 100: "100" };

function rowHtml(op: Op): string {
  const r = ratio(op.id);
  const t = time(op.id);
  const from = Math.min(place(1), place(r));
  const span = Math.abs(place(r) - place(1));
  return `<li data-op="${op.id}">
<span class="sp-what">${esc(op.what)} <span class="sp-runc">${duration(t.runc)} under runc</span></span>
<span class="sp-track" aria-hidden="true">${TICKS.map((x) => `<i class="sp-line${x === 1 ? " sp-one" : ""}" style="${at(x)}"></i>`).join("")}<i class="sp-bar" style="--from:${from.toFixed(4)};--span:${span.toFixed(4)}"></i><i class="sp-dot" style="${at(r)}"></i></span>
<span class="sp-answer"><b>${inWords(r)}</b> <span class="sp-time">${duration(t.gvisor)}</span><span class="sp-more">${added(op)}</span></span></li>`;
}

export function render(): string {
  const axis = TICKS.map((x) => `<span style="${at(x)}">${TICK_TEXT[x]}</span>`).join("");
  return `<div class="sp-axis" aria-hidden="true"><span class="sp-scale">${axis}</span></div>
<ol data-part="rows">${OPS.map(rowHtml).join("")}</ol>
<p class="sp-foot"><span><i class="sp-dot"></i> time under gVisor, relative to runc on the same node</span></p>`;
}
