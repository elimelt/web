// Markup for the pair triangles: long sessions, then the others, filled up to
// the cap and outlined where the cap has cut something off.

import { count } from "#lib/format.ts";
import { CAPS, LONG, SIZES, layout, records, side, type Placed } from "./model.ts";

const W = 340;
const HEAD = 18;
const long = SIZES.filter((n) => n > LONG);
const short = SIZES.filter((n) => n <= LONG);
const top = layout(long, W, 2.2);
const rest = layout(short, W, 1.4);
const second = HEAD + top.height + 14;
const H = second + HEAD + rest.height + 1;
export const START = CAPS.length - 1;
const f = (x: number): string => x.toFixed(1);

/** A right triangle standing on the bottom left corner of the square that holds a session. */
const corner = ({ n, x, y }: Placed, dy: number, s: number): string => `M${f(x)} ${f(y + dy + side(n))}h${f(s)}L${f(x)} ${f(y + dy + side(n) - s)}z`;

export function svgInner(cap: number): string {
  let kept = "";
  let cut = "";
  const draw = (placed: Placed[], dy: number) => {
    for (const p of placed) {
      kept += corner(p, dy, side(Math.min(p.n, cap)));
      if (p.n > cap) cut += corner(p, dy, side(p.n));
    }
  };
  draw(top.placed, HEAD);
  draw(rest.placed, second + HEAD);
  const label = (y: number, sizes: number[], what: string): string =>
    `<text x="0" y="${f(y + 10)}">${sizes.length} sessions of ${what}</text><text class="pt-n" x="${W}" y="${f(y + 10)}">${count(records(cap, sizes))} records</text>`;
  return `<path class="pt-cut" d="${cut}"/><path class="pt-kept" d="${kept}"/>${label(0, long, `more than ${LONG} books`)}${label(second, short, `${LONG} books or fewer`)}`;
}

export const capLabel = (cap: number): string => (cap >= SIZES[0] ? "all of them" : `at most ${cap}`);

export function totalHtml(cap: number): string {
  const saved = 1 - records(cap) / records(CAPS[START]);
  return `<b>${count(records(cap))}</b> records${saved ? `, ${Math.round(saved * 100)}% fewer` : ""}`;
}

export function render(): string {
  const cap = CAPS[START];
  return `<svg viewBox="0 0 ${W} ${f(H)}" data-part="svg" role="img" aria-label="400 sessions as triangles, their area the records each sends. The ${long.length} sessions of more than ${LONG} books fill nearly the whole picture.">${svgInner(cap)}</svg>
<div class="pt-foot"><label>Books used from a session: <output name="cap-label">${capLabel(cap)}</output><input type="range" name="cap" min="0" max="${START}" step="1" value="${START}" aria-label="Books used from a session" aria-valuetext="${capLabel(cap)}" disabled></label>
<span data-part="total" aria-live="polite">${totalHtml(cap)}</span></div>`;
}
