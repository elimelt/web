// The counters as bars, largest first, against the line at 1% of the views.

import { count } from "#lib/format.ts";
import { FEWEST, MOST, SHARE, report, type States } from "./model.ts";

/** Top of the scale at every size; the few taller bars are cut and carry their number. */
export const TOP = 3000;
export const START = 68;

export function barsHtml(s: States, m: number): string {
  const line = SHARE * s.views;
  return s.sizes[m]
    .map(([n, own, heavy]) => {
      const drawn = Math.min(n, TOP);
      const cls = [heavy ? "fl-heavy" : "", n < line ? "fl-under" : "", n > TOP ? "fl-cut" : ""].filter(Boolean).join(" ");
      return `<i${cls ? ` class="${cls}"` : ""} style="height:${((drawn / TOP) * 100).toFixed(1)}%"><b style="height:${(Math.min(own / drawn, 1) * 100).toFixed(1)}%"></b></i>`;
    })
    .join("");
}

export function tallHtml(s: States, m: number): string {
  return s.sizes[m]
    .filter(([n]) => n > TOP)
    .map(([n]) => count(n))
    .join(" and ");
}

/** The bars are sorted, so the listed ones are the first: a strip under them. */
export function listedHtml(s: States, m: number): string {
  const { listed } = report(s.sizes[m], SHARE * s.views);
  return `<b style="width:${(listed / MOST) * 100}%"></b><span>${listed} listed</span>`;
}

export function sayHtml(s: States, m: number): string {
  const r = report(s.sizes[m], SHARE * s.views);
  return `<b>${m} counters list ${r.listed} pages.</b> Of the ${s.heavy} pages with at least 1% of the views, ${r.found === s.heavy ? "all" : r.found} are listed and ${r.certain} are certain. The shortest bar stands at ${count(r.floor)}, ${r.floor < SHARE * s.views ? "below" : "above"} the line.`;
}

export function render(s: States): string {
  const line = SHARE * s.views;
  return `<div class="fl-plot"><div class="fl-bars" data-part="bars" aria-hidden="true">${barsHtml(s, START)}</div>
<span class="fl-tall">the first two bars reach <span data-part="tall">${tallHtml(s, START)}</span></span>
<span class="fl-line" style="bottom:${((line / TOP) * 100).toFixed(2)}%"><span>1% of the views: ${count(Math.ceil(line))}</span></span></div>
<div class="fl-listed" data-part="listed" aria-hidden="true">${listedHtml(s, START)}</div>
<div class="fl-size"><span data-part="name">${START} counters</span><input type="range" name="size" min="${FEWEST}" max="${MOST}" value="${START}" aria-label="Number of counters" disabled></div>
<p data-part="say" aria-live="polite">${sayHtml(s, START)}</p>
<p class="fl-key"><i class="fl-heavy"></i> 1% of the views or more <i></i> other pages <i class="fl-pale fl-heavy"></i><i class="fl-pale"></i> taken over, stacked on top here</p>`;
}
