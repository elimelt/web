// One row for each system, with its two parts side by side as buttons.

import { esc } from "#lib/format.ts";
import { PAIRS } from "./model.ts";

/** The part that each system can recover from losing. The page opens with these removed. */
export const spare = (pair: number): number => PAIRS[pair].things.findIndex((t) => t.spare);

/** What each row says about the part that is removed, if one is. */
export function outcome(pair: number, lost: number | null): string {
  if (lost === null) return "";
  const t = PAIRS[pair].things[lost];
  return `<b class="${t.spare ? "lo-spare" : "lo-truth"}">${t.spare ? "The system recovers." : "The system can’t recover."}</b> ${esc(t.gone)}`;
}

export function render(): string {
  const rows = PAIRS.map((p, i) => {
    const buttons = p.things.map((t, j) => `<button type="button" data-pair="${i}" data-thing="${j}" aria-pressed="${j === spare(i)}" disabled>${esc(t.name)}</button>`).join("");
    return `<li><h4 id="lo-${p.id}">${esc(p.system)}</h4><div class="lo-two" role="group" aria-labelledby="lo-${p.id}">${buttons}</div><p data-part="${p.id}" aria-live="polite">${outcome(i, spare(i))}</p></li>`;
  }).join("");
  const plain = PAIRS.map((p) => p.things.map((t, j) => `<li>${esc(p.system)}, without this: ${esc(t.name)}. ${outcome(PAIRS.indexOf(p), j)}</li>`).join("")).join("");
  return `<ul class="lo-rows">${rows}</ul><noscript><p>Effect of losing each part:</p><ul>${plain}</ul></noscript>`;
}
