// Markup for the box above p. Shaded places are closer than delta to a point
// on their own side of the line, so no other point can stand there.

import { FULL, room, type Pt } from "./model.ts";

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
      return `<g class="fn-dot ${cls}" data-i="${i}" transform="translate(${f(x)} ${f(y)})"${live ? ' tabindex="0" role="button"' : ""} aria-label="${name(p, i)}"><circle class="fn-grip" r="34"/>${live ? '<circle class="fn-ring" r="21"/>' : ""}<circle r="${R}"/>${i ? "" : '<text x="24" y="-18">p</text>'}</g>`;
    })
    .join("");
  const widths = [[-20, S / 2 + 8], [S / 2, S + 31], [1.5 * S, S + 31]].map(([x, y]) => `<text class="fn-size" x="${x}" y="${y}">δ</text>`).join("");
  return `<clipPath id="fn-l"><path d="M0 0H${S}V${S}H0Z"/></clipPath><clipPath id="fn-r"><path d="M${S} 0H${2 * S}V${S}H${S}Z"/></clipPath>
<g class="fn-near" clip-path="url(#fn-l)">${discs(false)}</g><g class="fn-near" clip-path="url(#fn-r)">${discs(true)}</g>
${squares ? `<path class="fn-squares" d="M0 ${S / 2}H${2 * S}M${S / 2} 0V${S}M${1.5 * S} 0V${S}"/>` : ""}<path class="fn-edge" d="M0 0H${2 * S}V${S}H0Z"/><path class="fn-line" d="M${S} -14V${S + 14}"/>${widths}${dots}`;
}

export function statusHtml(points: Pt[]): string {
  const above = points.length - 1;
  const free = room(points).length > 0;
  const say = above === 5 ? "This is the maximum." : free ? "There is room for another." : "There is no room for another unless a point moves.";
  return `<b>${word(above)}</b> above p. ${say}`;
}

export function render(): string {
  return `<div class="fn-box"><svg viewBox="-34 -14 ${2 * S + 46} ${S + 50}" data-part="box" role="group" aria-label="The box above p">${boxSvg(FULL, false)}</svg></div>
<p class="fn-foot"><span data-part="status" aria-live="polite">${statusHtml(FULL)}</span><span><button type="button" name="remove" disabled>Remove a point</button> <button type="button" name="add" disabled>Add a point</button></span></p>
<p class="fn-key"><i></i> Too close to a point on the same side of the line for another to be there</p>`;
}
