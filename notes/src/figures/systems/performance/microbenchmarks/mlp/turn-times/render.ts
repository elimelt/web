// Markup for the turn times: measured dots, and the line of a core with a
// chosen number of slots, which bends where the slots run out.

import { DOTS, MOST, measured, miss, turn, type Basis, type Pages } from "./model.ts";

export interface State { pages: Pages; slots: number; basis: Basis }

export const FEWEST = 2;
export const START: Record<Pages, State> = {
  "2m": { pages: "2m", slots: 15, basis: "few" },
  "4k": { pages: "4k", slots: 11, basis: "few" },
};

const TOP: Record<Pages, { ns: number; every: number }> = { "2m": { ns: 400, every: 100 }, "4k": { ns: 700, every: 100 } };
/** Two drawings of the same plot, so that letters keep their size on a phone. */
const SIZE = { wide: { w: 680, h: 350, left: 44, right: 14, top: 26, bottom: 24 }, phone: { w: 350, h: 300, left: 34, right: 10, top: 26, bottom: 24 } };

/** With more slots than this, the bend comes too close to the labels at the right. */
const LABELS = 20;

const f = (x: number): string => x.toFixed(1);

function scales(pages: Pages, phone: boolean) {
  const b = phone ? SIZE.phone : SIZE.wide;
  const x = (k: number) => b.left + (k / MOST) * (b.w - b.left - b.right);
  const y = (ns: number) => b.h - b.bottom - (ns / TOP[pages].ns) * (b.h - b.top - b.bottom);
  return { b, x, y };
}

/** Where the slider's first and last stop lie, in percent of the drawing's width. */
export function rail(phone: boolean): { left: string; width: string } {
  const { b, x } = scales("2m", phone);
  return { left: `${((x(FEWEST) / b.w) * 100).toFixed(3)}%`, width: `${(((x(MOST) - x(FEWEST)) / b.w) * 100).toFixed(3)}%` };
}

export function chart(s: State, phone: boolean): string {
  const { b, x, y } = scales(s.pages, phone);
  const { ns: top, every } = TOP[s.pages];
  const m = miss(s.pages, s.basis);
  const end = Math.min(turn(MOST, s.slots, m), top), endAt = (end / m) * s.slots;
  const lastX = Math.min(MOST, endAt);
  const out: string[] = [];

  for (let ns = 0; ns <= top; ns += every) {
    out.push(`<path class="tt-grid" d="M${x(0)} ${f(y(ns))}H${x(MOST)}"/>`);
    if (!phone || top <= 400 || ns % 200 === 0) out.push(`<text class="tt-tick" x="${b.left - 7}" y="${f(y(ns) + 4)}" text-anchor="end">${ns}</text>`);
  }
  out.push(`<text class="tt-name" x="0" y="12">Time for one turn, ns</text>`);
  for (const k of [1, 8, 16, 24]) out.push(`<text class="tt-tick" x="${f(x(k))}" y="${b.h - 7}" text-anchor="middle">${k}</text>`);
  out.push(`<text class="tt-tick" x="${b.w}" y="${b.h - 7}" text-anchor="end">32 lists</text>`);

  // The wedge between the miss itself and the end of the turn is waiting.
  if (s.slots < MOST) {
    out.push(`<path class="tt-wedge" d="M${f(x(s.slots))} ${f(y(m))}L${f(x(lastX))} ${f(y(end))}H${f(x(MOST))}V${f(y(m))}Z"/>`);
    out.push(`<path class="tt-back" d="M${f(x(0))} ${f(y(0))}L${f(x(s.slots))} ${f(y(m))}"/>`);
  }
  if (s.slots <= LABELS) {
    out.push(`<text class="tt-part" x="${x(MOST) - 4}" y="${f(y(m) - 7)}" text-anchor="end">waiting for a slot</text>`);
    out.push(`<text class="tt-part" x="${x(MOST) - 4}" y="${f(y(m) + 16)}" text-anchor="end">the miss itself</text>`);
  }
  out.push(`<path class="tt-drop" d="M${f(x(s.slots))} ${f(y(m))}V${f(y(0))}"/>`);
  for (const [k, ns, low, high] of DOTS[s.pages]) {
    out.push(`<path class="tt-range" d="M${f(x(k))} ${f(y(low))}V${f(y(high))}"/><circle class="tt-dot" cx="${f(x(k))}" cy="${f(y(ns))}" r="${phone ? 2.8 : 3.6}"/>`);
  }
  out.push(`<path class="tt-line" d="M${f(x(1))} ${f(y(m))}H${f(x(s.slots))}L${f(x(lastX))} ${f(y(end))}"/>`);
  return out.join("");
}

const cell = (s: State, lists: number): string => {
  const line = Math.round(turn(lists, s.slots, miss(s.pages, s.basis))), real = Math.round(measured(s.pages, lists));
  return `<tr><th scope="row">${lists} lists</th><td class="tt-l">${line} ns</td><td>${real} ns</td></tr>`;
};

/** The same comparison in numbers, at one count from each side of the bend. */
export const readings = (s: State): string =>
  `<table class="tt-read"><thead><tr><th scope="col">One turn of</th><th scope="col" class="tt-l">model</th><th scope="col">measured</th></tr></thead><tbody>${cell(s, 8)}${cell(s, 24)}</tbody></table>`;

export const slotWords = (n: number): string => `<b>${n}</b> slots`;

export function render(pages: Pages): string {
  const s = START[pages];
  const box = (phone: boolean): string => {
    const { b } = scales(pages, phone);
    return `<svg class="${phone ? "tt-phone" : "tt-wide"}" data-part="${phone ? "phone" : "wide"}" viewBox="0 0 ${b.w} ${b.h}" role="img" aria-label="Time for one turn of the loop against the number of lists, 1 to 32: measured dots, and the line for the chosen number of slots">${chart(s, phone)}</svg>`;
  };
  const wide = rail(false), phone = rail(true);
  const basis = (value: Basis, words: string): string =>
    `<label><input type="radio" name="tt-basis-${pages}" value="${value}"${s.basis === value ? " checked" : ""} disabled> ${words}</label>`;
  return `${box(false)}${box(true)}
<div class="tt-rail" style="--left:${wide.left};--width:${wide.width};--phone-left:${phone.left};--phone-width:${phone.width}"><input type="range" name="slots" min="${FEWEST}" max="${MOST}" value="${s.slots}" aria-label="Slots in the model" disabled></div>
<div class="tt-foot"><div class="tt-set"><p class="tt-slots"><span data-part="words">${slotWords(s.slots)}</span> in the model</p><p class="tt-axis">Orange: model. Dots: medians of 12 timings, with thin lines from the lowest to the highest.</p>${
    pages === "4k" ? `<fieldset><legend>Length of a miss</legend>${basis("one", `one list alone, ${Math.round(miss(pages, "one"))} ns`)}${basis("few", `2 to 8 lists, ${Math.round(miss(pages, "few"))} ns`)}</fieldset>` : ""
  }</div><div data-part="readings">${readings(s)}</div></div>`;
}
