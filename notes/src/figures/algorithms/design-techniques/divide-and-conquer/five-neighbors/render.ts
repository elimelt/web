// Markup for the box above p. Shaded places are closer than delta to a point
// on their own side of the line, so no other point can stand there.

import { START, room, type Pt } from "./model.ts";

/** Pixels in one delta; the drawing is scaled to its column. */
export const S = 300;
const R = 10;
const f = (v: number): string => v.toFixed(1);
export const px = (p: Pt): [number, number] => [(p.x + 1) * S, (1 - p.y) * S];

export const word = (n: number): string => ["No points", "1 point", "2 points", "3 points", "4 points", "5 points"][n];

function name(p: Pt, i: number): string {
  const side = p.x < 0 ? "left" : "right";
  return i ? `Point, ${side} side, height ${p.y.toFixed(2)} delta. Arrow keys move it.` : "p, the lowest point. Left and right arrows move it.";
}

/** With `squares`, also the squares of side delta/2, no two points of which are as much as delta apart. */
export function boxSvg(points: Pt[], live: boolean, squares = false): string {
  const discs = (r: boolean) =>
    points
      .filter((p) => p.x >= 0 === r)
      .map((p) => `<circle cx="${f(px(p)[0])}" cy="${f(px(p)[1])}" r="${S}"/>`)
      .join("");
  const dots = points
    .map((p, i) => {
      const [x, y] = px(p);
      const cls = i === 0 ? "fn-p" : p.x < 0 ? "fn-same" : "fn-across";
      return `<g class="fn-dot ${cls}" data-i="${i}" transform="translate(${f(x)} ${f(y)})"${live ? ' tabindex="0" role="button"' : ""} aria-label="${name(p, i)}"><circle class="fn-grip" r="34"/><circle r="${R}"/>${i ? "" : '<text x="20" y="-14">p</text>'}</g>`;
    })
    .join("");
  return `<clipPath id="fn-l"><path d="M0 0H${S}V${S}H0Z"/></clipPath><clipPath id="fn-r"><path d="M${S} 0H${2 * S}V${S}H${S}Z"/></clipPath>
<g class="fn-near" clip-path="url(#fn-l)">${discs(false)}</g><g class="fn-near" clip-path="url(#fn-r)">${discs(true)}</g>
${squares ? `<path class="fn-squares" d="M0 ${S / 2}H${2 * S}M${S / 2} 0V${S}M${1.5 * S} 0V${S}"/>` : ""}<path class="fn-edge" d="M0 0H${2 * S}V${S}H0Z"/><path class="fn-line" d="M${S} -14V${S + 14}"/>${dots}`;
}

export function statusHtml(points: Pt[]): string {
  const above = points.length - 1;
  const free = room(points).length > 0;
  const say = above === 5 ? "Nobody gets a sixth in." : free ? "There is room for another in the white." : "No white left, unless you move one.";
  return `<b>${word(above)}</b> above p. ${say}`;
}

export function render(): string {
  return `<div class="fn-box"><span class="fn-tall" aria-hidden="true">δ</span><svg viewBox="-12 -14 ${2 * S + 24} ${S + 28}" data-part="box" role="group" aria-label="The box above p">${boxSvg(START, false)}</svg>
<p class="fn-wide" aria-hidden="true"><span>δ</span><span>δ</span></p></div>
<p class="fn-foot"><span data-part="status" aria-live="polite">${statusHtml(START)}</span><button type="button" name="add" disabled>Add a point</button></p>
<p class="fn-key"><i></i> Less than δ from a point on the same side of the line, so nothing else can be there</p>`;
}
