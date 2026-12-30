import { LONG, MAX, RANGES, VARIANTS, downtimes, long, median } from "./model.ts";
import type { Range } from "./model.ts";

const at = (ms: number) => `${((100 * ms) / MAX).toFixed(2)}`;

export function rowsHtml(r: Range): string {
  return VARIANTS.map(([v, words]) => {
    const xs = downtimes(v, r);
    return `<div class="dt-row"><p><b>${words}</b><span>half within ${median(xs)} ms, ${long(xs) || "none"} over half a second</span></p>
<div class="dt-strip" aria-hidden="true">${xs.map((x) => `<i style="left:${at(x)}%"></i>`).join("")}</div></div>`;
  }).join("");
}

export function render(r: Range): string {
  const radios = RANGES.map((x) => `<label><input type="radio" name="range" value="${x}"${x === r ? " checked" : ""} disabled>${x}</label>`).join("");
  const axis = [0, LONG, 1000, 1500, 2000, 2500, 3000].map((ms) => `<span style="left:${at(ms)}%"${ms % 1000 ? ' class="dt-minor"' : ""}>${ms ? (ms % 1000 ? ms / 1000 : `${ms / 1000}`) : "0"}</span>`).join("");
  return `<fieldset><legend>Each server waits 150 ms plus a random part of up to (ms)</legend><div>${radios}</div></fieldset>
<div data-part="rows">${rowsHtml(r)}</div>
<div class="dt-axis" aria-hidden="true">${axis}</div><p class="dt-unit">seconds without a leader, one line for each of 100 crashes</p>`;
}
