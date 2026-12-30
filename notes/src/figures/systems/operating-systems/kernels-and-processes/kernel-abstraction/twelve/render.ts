// Markup for the list of twelve: each instruction with its recorded outcome.

import { esc } from "#lib/format.ts";
import { CASES, LINUX, recorded, result, verdict } from "./model.ts";

const ticks = (s: string): string => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");

export function render(tsv: string): string {
  const saw = recorded(tsv);
  const rows = CASES.map((c) => {
    const v = verdict(c, LINUX);
    return `<li class="tw-row" data-case="${c.id}">
<p class="tw-ask"><code>${esc(c.code)}</code> <span>${esc(c.asks)}</span></p>
<b class="tw-verdict tw-${v}">${v}</b>
<p class="tw-result">${ticks(result(c.id, saw.get(c.id)!))}</p>
</li>`;
  }).join("");
  return `<ol class="tw-sheet">${rows}</ol>
<p class="tw-foot">Recorded on Linux 6.18, one process for each instruction.</p>`;
}
