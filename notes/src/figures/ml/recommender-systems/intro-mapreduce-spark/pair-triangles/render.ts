// Markup for the pair triangles: filled up to the cap, outlined where a cap
// has cut something off.

import { count } from "#lib/format.ts";
import { CAPS, SIZES, layout, pairs, records, side } from "./model.ts";

const W = 340;
const { placed, height } = layout(W, 2.2);
export const START = CAPS.length - 1;
const f = (x: number): string => x.toFixed(1);

/** A right triangle standing on the bottom left corner of the square that holds a session. */
const corner = (x: number, y: number, whole: number, s: number): string => `M${f(x)} ${f(y + whole)}h${f(s)}L${f(x)} ${f(y + whole - s)}z`;

export function svgInner(cap: number): string {
  let kept = "";
  let cut = "";
  for (const { n, x, y } of placed) {
    kept += corner(x, y, side(n), side(Math.min(n, cap)));
    if (n > cap) cut += corner(x, y, side(n), side(n));
  }
  const longest = SIZES[0];
  const here = Math.min(longest, cap);
  const label = [cap < longest ? `${cap} of its ${longest} books,` : `one session, ${longest} books,`, `${count(pairs(here))} records`];
  return `<path class="pt-cut" d="${cut}"/><path class="pt-kept" d="${kept}"/>${label.map((t, i) => `<text x="${f(side(longest))}" y="${11 + i * 14}">${t}</text>`).join("")}`;
}

export const capLabel = (cap: number): string => (cap >= SIZES[0] ? "all of them" : `at most ${cap}`);

export function totalHtml(cap: number): string {
  const total = records(cap);
  const over = SIZES.filter((n) => n > cap).length;
  return `<b>${count(total)}</b> records${over ? `, ${over === 1 ? "one session" : `${over} sessions`} cut` : ` from ${SIZES.length} sessions`}`;
}

export function render(): string {
  const cap = CAPS[START];
  return `<svg viewBox="0 0 ${W} ${f(height + 1)}" data-part="svg" role="img" aria-label="400 sessions as triangles with an area of one unit per record. The longest, of 176 books, is larger than the other 399 together.">${svgInner(cap)}</svg>
<div class="pt-foot"><label>Books used from a session: <output name="cap-label">${capLabel(cap)}</output><input type="range" name="cap" min="0" max="${START}" step="1" value="${START}" aria-label="Books used from a session" aria-valuetext="${capLabel(cap)}" disabled></label>
<span data-part="total" aria-live="polite">${totalHtml(cap)}</span></div>`;
}
