// Markup for the sorting sheet, with every row turned over.

import { esc } from "#lib/format.ts";
import { CASES, LINUX, VERDICTS, recorded, result, verdict } from "./model.ts";

const ticks = (s: string): string => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");

export function render(tsv: string): string {
  const saw = recorded(tsv);
  const rows = CASES.map((c) => {
    const truth = verdict(c, LINUX);
    const buttons = VERDICTS.map(
      (v) => `<button type="button" value="${v}" class="tw-${v}${v === truth ? " tw-truth" : ""}" aria-pressed="false" disabled>${v}</button>`,
    ).join("");
    return `<li class="tw-row tw-open" data-case="${c.id}" data-truth="${truth}">
<p class="tw-ask"><code>${esc(c.code)}</code> <span>${esc(c.asks)}</span></p>
<div class="tw-piles" role="group" aria-label="${esc(`${c.code}: ${c.asks}`)}">${buttons}</div>
<p class="tw-result" aria-live="polite"><span>${ticks(result(c.id, saw.get(c.id)!))}</span></p>
</li>`;
  }).join("");
  return `<ol class="tw-sheet">${rows}</ol>
<p class="tw-foot"><span data-part="tally" aria-live="polite">Recorded on Linux 6.18, one process for each row.</span> <button type="button" name="all" disabled hidden>Show the rest</button></p>`;
}
