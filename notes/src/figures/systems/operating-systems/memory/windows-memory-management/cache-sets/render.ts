// Markup: recorded times for strides 700 to 777 as bars, and under them the
// 2,048 sets of the cache with those one pass touches.

import { count } from "#lib/format.ts";
import { COLOURS, LINES_PER_PAGE, WAYS, pass, type Pages, type Pass } from "./model.ts";
import times from "./times.json" with { type: "json" };

export const FIRST = 700;
export const ms = (stride: number, pages: Pages): number | undefined => times[pages][stride - FIRST];
const TOP = Math.max(...times["4k"], ...times["2m"]);
const N = times["4k"].length;

export function bars(stride: number, pages: Pages): string {
  return times[pages]
    .map((t, i) => {
      const h = (t / TOP) * 100;
      const s = FIRST + i;
      return `<rect class="${s === stride ? "cs-now" : ""}" x="${i + 0.12}" y="${(100 - h).toFixed(1)}" width="0.76" height="${h.toFixed(1)}"/>`;
    })
    .join("");
}

/** Two paths, one for the sets that hold all their lines and one for those that can't. */
export function cells(p: Pass): string {
  const d = { fits: "", crowded: "" };
  p.sets.forEach((n, s) => {
    if (n) d[n > WAYS ? "crowded" : "fits"] += `M${s % LINES_PER_PAGE} ${Math.floor(s / LINES_PER_PAGE)}h.86v.86h-.86z`;
  });
  return `<path class="cs-fits" d="${d.fits}"/><path class="cs-crowded" d="${d.crowded}"/>`;
}

export function reading(stride: number, pages: Pages, p: Pass): string {
  const time = ms(stride, pages);
  const share = p.crowded === p.lines ? `All are in sets with more than ${WAYS}.` : p.crowded === 0 ? `No set holds more than ${WAYS}.` : `${Math.round((p.crowded / p.lines) * 100)}% are in sets with more than ${WAYS}.`;
  return `Stride <b>${count(stride)}</b>: ${count(p.lines)} lines in ${count(p.reached)} of 2,048 sets, up to ${count(p.fullest)} in one. ${share}${time ? ` Measured: <b>${Math.round(time)} ms</b>.` : ""}`;
}

export function render(): string {
  const stride = 704;
  const p = pass(stride, "4k");
  return `<div class="cs-controls"><label>Stride <input type="number" name="stride" min="1" max="8388607" value="${stride}" inputmode="numeric" disabled></label>
<fieldset><legend>Pages of</legend><label><input type="radio" name="cs-pages" value="4k" checked disabled> 4 KiB</label><label><input type="radio" name="cs-pages" value="2m" disabled> 2 MiB</label></fieldset></div>
<p class="cs-cap">Time for one pass, strides 700 to ${FIRST + N - 1}</p>
<svg class="cs-bars" data-part="bars" viewBox="0 0 ${N} 100" preserveAspectRatio="none" aria-hidden="true">${bars(stride, "4k")}</svg>
<div class="cs-ticks" aria-hidden="true">${[704, 720, 736, 752, 768].map((s) => `<span style="left:${(((s - FIRST + 0.5) / N) * 100).toFixed(2)}%">${s}</span>`).join("")}</div>
<p class="cs-reading" data-part="reading" aria-live="polite">${reading(stride, "4k", p)}</p>
<svg class="cs-map" data-part="cells" viewBox="0 0 ${LINES_PER_PAGE} ${COLOURS}" aria-hidden="true">${cells(p)}</svg>
<p class="cs-below">Across: a line’s place in its page. Down: the frame the page is in.</p>
<p class="cs-key"><i class="cs-fits"></i>${WAYS} lines or fewer, all fit <i class="cs-crowded"></i>more than ${WAYS}, they evict each other</p>`;
}
