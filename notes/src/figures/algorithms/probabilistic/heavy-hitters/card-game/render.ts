// Markup for the card game: the hand, the two places, and what was thrown away.

import { HAND, LETTERS, OPENING, left, play } from "./model.ts";

const card = (letter: string): string => `<i class="cg-card${letter === "A" ? " cg-a" : ""}">${letter}</i>`;
const cards = (letter: string, n: number): string => card(letter).repeat(n);

export const pileHtml = (letter: string, n: number): string => cards(letter, n) || `<i class="cg-gone">${letter}</i>`;
export const pileLabel = (letter: string, n: number): string => (n ? `Add ${letter}, ${n} left` : `No ${letter} left`);

export function tableHtml(order: string): string {
  return play(order)
    .places.map((p) => `<li class="cg-place">${p ? `<span class="cg-pile">${cards(p.letter, p.cards)}</span><b>${p.cards}</b>` : ""}</li>`)
    .join("");
}

export function thrownHtml(order: string): string {
  return play(order)
    .thrown.map((t) => `<li>${t.map(card).join("")}</li>`)
    .join("");
}

export function tableLabel(order: string): string {
  return play(order).places.map((p) => (p ? `${p.letter}, ${p.cards}` : "free")).join("; ");
}

/** What the last card did, or how the game ended. */
export function sayHtml(hand: string, order: string): string {
  const now = play(order);
  const n = [...hand].reduce((s, x) => s + Number(x), 0);
  if (order.length === n) {
    return now.places.some((p) => p?.letter === "A") ? "All letters are added, and <b>A has a counter</b>." : "All letters are added, and <b>A has no counter</b>.";
  }
  if (!order) return "No letters added yet.";
  const last = order.at(-1)!;
  const before = play(order.slice(0, -1));
  if (now.thrown.length > before.thrown.length) {
    const [, x, y] = now.thrown.at(-1)!;
    return `Decrement step: other letters hold both counters, so ${last}, ${x} and ${y} are discarded.`;
  }
  return before.places.some((p) => p?.letter === last) ? `${last} has a counter, which goes up by one.` : `${last} gets a free counter.`;
}

export function render(): string {
  const n = left(HAND, OPENING)!;
  return `<div class="cg-top"><div class="cg-left"><div class="cg-hand"><p class="cg-name">Letters left: select one to add it</p>
<div class="cg-letters" data-part="hand">${LETTERS.map((l, i) => `<button type="button" data-letter="${l}" aria-label="${pileLabel(l, n[i])}" disabled>${pileHtml(l, n[i])}</button>`).join("")}</div></div>
<div class="cg-table"><p class="cg-name">Counters</p><ul class="cg-places" data-part="table">${tableHtml(OPENING)}</ul></div></div>
<div class="cg-thrown"><p class="cg-name">Discarded</p><ul data-part="thrown">${thrownHtml(OPENING)}</ul></div></div>
<div class="cg-foot"><p data-part="say" aria-live="polite">${sayHtml(HAND, OPENING)}</p><span><button type="button" data-part="back" disabled>Undo last letter</button><button type="button" data-part="again" disabled>Start over</button></span></div>`;
}
