// One row for each system, with its two things side by side as buttons.

import { esc } from "#lib/format.ts";
import { PAIRS } from "./model.ts";

/** What each row says when one of its things has been destroyed, or before that. */
export function outcome(pair: number, lost: number | null): string {
  if (lost === null) return "";
  const t = PAIRS[pair].things[lost];
  return `<b class="${t.spare ? "lo-spare" : "lo-truth"}">${t.spare ? "It can do without." : "It can’t do without."}</b> ${esc(t.gone)}`;
}

export function render(): string {
  const rows = PAIRS.map((p, i) => {
    const buttons = p.things.map((t, j) => `<button type="button" data-pair="${i}" data-thing="${j}" aria-pressed="false" disabled>${esc(t.name)}</button>`).join("");
    return `<li><h4 id="lo-${p.id}">${esc(p.system)}</h4><div class="lo-two" role="group" aria-labelledby="lo-${p.id}">${buttons}</div><p data-part="${p.id}" aria-live="polite"></p></li>`;
  }).join("");
  const plain = PAIRS.map((p) => p.things.map((t, j) => `<li>${esc(p.system)}, without this: ${esc(t.name)}. ${outcome(PAIRS.indexOf(p), j)}</li>`).join("")).join("");
  return `<ul class="lo-rows">${rows}</ul><noscript><p>What each loss does:</p><ul>${plain}</ul></noscript>`;
}
