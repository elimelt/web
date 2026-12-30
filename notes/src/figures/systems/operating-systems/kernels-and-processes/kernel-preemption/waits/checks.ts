// Markup of the first figure: the loop with places for a check, and the
// recorded wait under preempt=none with the checks that are in.

import { count } from "#lib/format.ts";
import { frame, pct, plot } from "./chart.ts";
import { BETWEEN, COPY, phases, pick, RELEASE } from "./model.ts";

const TOP = 800;
const H = 300;
const BASE = pick("none", "realtime", 0);

export const checksPlot = (tried: number): string =>
  plot([...(tried ? [{ cls: "pw-was", run: BASE }] : []), { cls: "pw-none", run: pick("none", "realtime", tried) }], TOP, H);

export const checksSaid = (tried: number): string => {
  const r = pick("none", "realtime", tried);
  return `Of 94 waits, the longest is <b>${count(r.max)} µs</b> and the median <b>${count(r.median)} µs</b>`;
};

const slot = (bit: number, pad: number, where: string): string =>
  `<button type="button" class="pc-slot" style="--in:${pad}" data-bit="${bit}" aria-pressed="false" aria-label="cond_resched() ${where}" disabled><i aria-hidden="true"></i>cond_resched();</button>`;
const line = (pad: number, code: string): string => `<code style="--in:${pad}">${code}</code>`;

export function renderChecks(): string {
  // Each loop is named under one batch, far enough apart for a phone. Under full the stack at the switch says what the timer interrupted.
  const parts = phases(pick("full", "realtime", 0));
  const named = [["pin", 1000], ["copy", 2600], ["release", 5500]].map(([name, t]) => parts.find((p) => p.name === name && p.from > Number(t)));
  const strip = parts
    .map((p) => `<i class="pc-${p.name}" style="left:${pct(p.from)};width:${pct(p.to - p.from)}">${named.includes(p) ? `<b>${p.name}</b>` : ""}</i>`)
    .join("");
  return `<div class="pc-both"><div class="pc-code">
${line(0, "while (nr_pages) {")}
<div class="pc-part pc-pin"><small>pin</small>${line(1, "for (each of 1,024 pages) {")}${line(2, "cond_resched();")}${line(2, "page = follow_page_mask(…);")}${line(1, "}")}</div>
<div class="pc-part pc-copy"><small>copy</small>${line(1, "for (each of 1,024 pages) {")}${line(2, "copy_page_to_iter(page, …);")}${slot(COPY, 2, "in the copy loop")}${line(1, "}")}</div>
${slot(BETWEEN, 1, "between the two loops")}
<div class="pc-part pc-release"><small>release</small>${line(1, "for (each of 1,024 pages) {")}${line(2, "gup_put_folio(folio, …);")}${slot(RELEASE, 2, "in the release loop")}${line(1, "}")}</div>
${line(0, "}")}
</div><div class="pc-chart">${frame(checksPlot(0), TOP, `<div class="pc-strip" aria-hidden="true">${strip}</div>`, "Wait of the woken task against the moment its timer fired, over one call")}
<p class="pc-said" data-part="said" aria-live="polite">${checksSaid(0)}</p></div></div>`;
}
