// One game twice: Space-Saving with three counters as bars, cut at the
// smallest, against what the two places of the card table hold. The part taken
// over comes first in a bar, as it did in the count, and never passes the floor.

import { TWINS, floorOf, play, takeOver } from "../card-game/model.ts";

export const TWO_DS = "Order with both Ds last";
const times = (n: number): string => (n === 1 ? "1 decrement step" : `${n} decrement steps`);

export function cardsHtml(order: string, upto: number): string {
  return [...order].map((l, i) => `<button type="button" data-at="${i + 1}"${i >= upto ? ' class="tp-later"' : ""}${i + 1 === upto ? ' aria-current="step"' : ""} aria-label="After letter ${i + 1}, ${l}">${l}</button>`).join("");
}

export function barsHtml(order: string): string {
  const counters = takeOver(order);
  const floor = floorOf(counters);
  const rows = Array.from({ length: 3 }, (_, i) => {
    const c = counters[i];
    if (!c) return `<li><b class="tp-letter"></b></li>`;
    const cells = Array.from({ length: c.count }, (_, j) => `<i class="${j < c.inherited ? "tp-taken" : "tp-own"}${c.letter === "A" ? " tp-a" : ""}"></i>`).join("");
    const words = c.inherited ? `${c.count}, of which ${c.inherited} taken over` : `${c.count}`;
    return `<li><b class="tp-letter">${c.letter}</b><span class="tp-bar" role="img" aria-label="${c.letter}: ${words}">${cells}</span><span class="tp-count">${words}</span></li>`;
  }).join("");
  return `<span class="tp-floor" style="--floor:${floor}"><span>floor ${floor}</span></span><ul>${rows}</ul>`;
}

export function sameHtml(order: string): string {
  const { places, thrown } = play(order);
  const held = places.filter((p) => p).map((p) => `<b>${p!.letter} ${p!.cards}</b>`);
  return `Misra–Gries with two counters, after ${times(thrown.length)}, holds ${held.join(" and ") || "nothing"}.`;
}

export function render(): string {
  return `<p class="tp-order"><span data-part="whose">${TWO_DS}</span><button type="button" data-part="swap" hidden>Show your order</button></p>
<div class="tp-cards" data-part="cards">${cardsHtml(TWINS, TWINS.length)}</div>
<div class="tp-bars" data-part="bars">${barsHtml(TWINS)}</div>
<p class="tp-key"><i class="tp-own"></i> counted under its own name <i class="tp-taken"></i> taken over</p>
<p class="tp-same" data-part="same" aria-live="polite">${sameHtml(TWINS)}</p>`;
}
