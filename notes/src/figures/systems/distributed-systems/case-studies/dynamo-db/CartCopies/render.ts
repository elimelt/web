// Markup for the cart figure: one row per cart, one column per item, so a
// difference between carts is a difference within a column.

import { ITEMS, settle, type Carts, type Clock } from "./model.ts";

const ROWS = [
  { id: "start", name: "Before the cut" },
  { id: "phone", name: "Phone, at Sx" },
  { id: "laptop", name: "Laptop, at Sy" },
] as const;

const clock = (c: Clock): string => "clock " + Object.entries(c).map(([node, n]) => `${node}&nbsp;${n}`).join(", ");

const FINDS = {
  both: "Each side wrote without seeing the other’s write, so a read returns both copies.",
  phone: "Only the phone wrote, so a read returns its copy alone.",
  laptop: "Only the laptop wrote, so a read returns its copy alone.",
  same: "Nobody wrote, so both nodes hold the same version.",
};

const LATEST = { both: "the laptop’s", laptop: "the laptop’s", phone: "the phone’s", same: "" };

function result(name: string, cart: number, wanted: number): string {
  const cells = ITEMS.map((item, i) => {
    const has = cart & (1 << i);
    const should = wanted & (1 << i);
    if (has && should) return `<span class="cc-in">${item}</span>`;
    if (has) return `<span class="cc-bad">${item}<small>came back</small></span>`;
    if (should) return `<span class="cc-bad"><s>${item}</s><small>lost</small></span>`;
    return `<span aria-hidden="true"></span>`;
  });
  return `<div class="cc-row cc-result"><b>${name}</b>${cells.join("")}</div>`;
}

/** Everything below the three carts, and the clocks beside them. */
export function parts(c: Carts): { finds: string; results: string; clocks: Record<string, string> } {
  const o = settle(c);
  return {
    finds: FINDS[o.finds],
    results: result("Should hold", o.wanted, o.wanted) + result("Union", o.union, o.wanted) + result(`Latest write<small>${LATEST[o.finds]}</small>`, o.latest, o.wanted),
    clocks: { start: clock(o.clocks.start), phone: clock(o.clocks.phone), laptop: clock(o.clocks.laptop) },
  };
}

export function render(c: Carts): string {
  const p = parts(c);
  const cart = ({ id, name }: (typeof ROWS)[number]) => `<div class="cc-row" role="group" aria-label="${name}">
    <b>${name}<small data-part="clock-${id}">${p.clocks[id]}</small></b>
    ${ITEMS.map((item, i) => `<button type="button" disabled data-cart="${id}" data-item="${i}" aria-pressed="${!!(c[id] & (1 << i))}">${item}</button>`).join("")}
  </div>`;
  return `${cart(ROWS[0])}
  <p class="cc-event"><span>the link between nodes Sx and Sy fails</span></p>
  ${cart(ROWS[1])}${cart(ROWS[2])}
  <p class="cc-event"><span>the link is back</span></p>
  <p class="cc-finds" data-part="finds" aria-live="polite">${p.finds}</p>
  <div data-part="results">${p.results}</div>`;
}
