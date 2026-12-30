// Markup: a chain of places per user, solid as far as the query looks, over
// the query itself.

import { esc } from "#lib/format.ts";
import { CHAINS, MOST, found, sql } from "./model.ts";

export const START = 3;

export function chainsHtml(up: number): string {
  const got = found(up);
  return CHAINS.map(({ user, places }) => {
    const cells = places.map((p, i) => `<li class="${i > up ? "pj-far" : p === "Europe" ? "pj-hit" : "pj-seen"}">${esc(p)}</li>`).join("");
    const ok = got.includes(user);
    return `<div class="pj-row"><p><b>${user}</b> <span class="${ok ? "pj-yes" : "pj-no"}">${ok ? "found" : "not in the result"}</span></p><ol>${cells}</ol></div>`;
  }).join("");
}

export const label = (up: number): string => `Look ${up} place${up === 1 ? "" : "s"} up`;

export const render = (): string => `<div data-part="chains" aria-live="polite">${chainsHtml(START)}</div>
<label class="pj-up"><span data-part="label">${label(START)}</span><input type="range" name="up" min="0" max="${MOST}" value="${START}" disabled></label>
<pre class="pj-sql" data-part="sql">${esc(sql(START))}</pre>`;
