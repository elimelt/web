// Markup for the slabinfo reader: a box with the text of the file, one bar per cache.

import { count, esc } from "#lib/format.ts";
import host from "./host.json" with { type: "json" };
import { bytes, parse, sum } from "./model.ts";

export const START = host.text;
const ROWS = 10;
const plural = (n: number, one: string): string => `${count(n)} ${one}${n === 1 ? "" : "s"}`;

export function rows(text: string): string {
  const caches = parse(text);
  if (!caches.length) return `<p class="si-none">No cache found. The text should look like the output of <code>sudo cat /proc/slabinfo</code>.</p>`;
  const top = caches[0].held;
  const held = sum(caches, "held");
  const empty = sum(caches, "empty");
  const list = caches
    .slice(0, ROWS)
    .map((c) => {
      const pct = (n: number) => `${((n / top) * 100).toFixed(2)}%`;
      return `<li class="si-row"><span class="si-name">${esc(c.name)}</span><span class="si-num">${bytes(c.held)}, ${Math.round((c.empty / c.held) * 100)}% empty</span>
<span class="si-bar"><i class="si-used" style="width:${pct(c.held - c.empty - c.rest)}"></i><i class="si-empty" style="width:${pct(c.empty)}"></i></span>
<small class="si-shape">${plural(c.perSlab, "object")} of ${count(c.size)} bytes in ${c.pages === 1 ? "one page" : `${c.pages} pages`}</small></li>`;
    })
    .join("");
  const more = caches.length > ROWS ? ` The ${ROWS} largest are drawn.` : "";
  return `<p class="si-sum"><b>${bytes(held)}</b> in ${plural(caches.length, "cache")}, <b>${bytes(empty)}</b> of it in empty places.${more}</p><ol class="si-list">${list}</ol>`;
}

export function render(): string {
  return `<div data-part="rows">${rows(START)}</div>
<label class="si-paste">Paste the output of <code>sudo cat /proc/slabinfo</code> from your own machine. It stays in this page.
<textarea name="text" rows="5" spellcheck="false" autocomplete="off" wrap="off" disabled>${esc(START)}</textarea></label>`;
}
