// Markup: the last bits on top, a row for each gambler who came during them.

import { count } from "#lib/format.ts";
import { LONGEST, START, gamblers, wait } from "./model.ts";

export function table(pattern: string): string {
  if (!pattern) return `<p class="mg-none">Type a pattern of 0s and 1s.</p>`;
  const list = gamblers(pattern);
  const cells = (row: string[]) => row.map((c) => `<td>${c}</td>`).join("");
  const rows = list.map((g, start) => {
    const bits = [...pattern].map((_, i) => {
      const bet = i - start;
      if (bet < 0) return "";
      if (g.lost && bet + 1 > g.lost) return "";
      return g.lost === bet + 1 ? `<s>${pattern[bet]}</s>` : `<b>${pattern[bet]}</b>`;
    });
    return `<tr class="${g.lost ? "out" : "in"}"><th scope="row">gambler ${start + 1}</th>${cells(bits)}<td class="mg-holds">${g.lost ? "0" : count(g.holds)}</td></tr>`;
  });
  return `<table style="--n:${pattern.length}"><thead><tr><th scope="row">the last bits</th>${[...pattern].map((b) => `<th scope="col">${b}</th>`).join("")}<th scope="col" class="mg-holds">holds</th></tr></thead><tbody>${rows.join("")}</tbody></table>
<p class="mg-sum">Together they hold <b>${count(wait(pattern))}</b>, so ${pattern} takes <b>${count(wait(pattern))}</b> bits on average.</p>`;
}

export function render(): string {
  return `<label class="mg-input">Pattern <input type="text" name="pattern" value="${START}" maxlength="${LONGEST}" inputmode="numeric" autocomplete="off" spellcheck="false" aria-label="Pattern of 0s and 1s, up to ${LONGEST}" disabled></label>
<div data-part="table" aria-live="polite">${table(START)}</div>`;
}
