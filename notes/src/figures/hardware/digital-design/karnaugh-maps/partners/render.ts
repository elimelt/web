// Markup of the partners figure: the 16 inputs on the repeating plane, one
// picked, and the four cells that touch it with the digits they change.

import { GRAY, WINDOW, bits, touching } from "../model.ts";
import { FRAME, box, labels } from "../plane.ts";

export const COUNTING = [0, 1, 2, 3];
export interface State {
  r: number;
  c: number;
  gray: boolean;
}
/** Cell 0111, in the middle, where nothing wraps. */
export const START: State = { r: 1, c: 2, gray: true };
const orderOf = (s: State) => (s.gray ? GRAY : COUNTING);

export function cellsHtml(s: State): string {
  const order = orderOf(s);
  const lit = new Map(touching(s.r, s.c, order).map((t) => [t.code, t.changed]));
  return WINDOW.flatMap((r) =>
    WINDOW.map((c) => {
      const code = order[(r + 4) % 4] * 4 + order[(c + 4) % 4];
      const changed = lit.get(code);
      const me = (r + 4) % 4 === s.r && (c + 4) % 4 === s.c;
      const two = changed !== undefined && bits(changed).replaceAll("0", "").length > 1;
      const kind = me ? " kp-me" : changed === undefined ? "" : two ? " kp-two" : " kp-one";
      const digits = [...bits(code)].map((d, i) => (changed !== undefined && (changed >> (3 - i)) & 1 ? `<b>${d}</b>` : d)).join("");
      return `<span class="km-cell${kind}" style="${box(r, c)}"><span>${digits}</span></span>`;
    }),
  ).join("");
}

export function lineHtml(s: State): string {
  const order = orderOf(s);
  const all = touching(s.r, s.c, order);
  const me = bits(order[s.r] * 4 + order[s.c]);
  const list = all.map((t) => {
    const digits = [...bits(t.code)].map((d, i) => ((t.changed >> (3 - i)) & 1 ? `<b>${d}</b>` : d)).join("");
    return `<li class="${bits(t.changed).replaceAll("0", "").length > 1 ? "kp-two" : "kp-one"}">${digits}</li>`;
  });
  return `<p><span class="kp-code kp-me">${me}</span> touches</p><ul>${list.join("")}</ul><p>${s.gray ? "One digit changes in each." : "In two of them, two digits change."}</p>`;
}

export const labelsHtml = (s: State): string => labels(orderOf(s));

export const render = (): string => `<div class="km-map">
<div class="km-labels" data-part="labels">${labelsHtml(START)}</div>
<div class="km-plane" data-part="plane" tabindex="0" role="application" aria-roledescription="Karnaugh map" aria-label="The 16 inputs ABCD on a map. Arrow keys pick a cell."><div data-part="cells">${cellsHtml(START)}</div>${FRAME}</div>
</div>
<div class="kp-side">
<div class="kp-line" data-part="line" aria-live="polite">${lineHtml(START)}</div>
<div class="kp-order" role="group" aria-label="Order of the rows and columns"><button type="button" name="order" value="gray" aria-pressed="true" disabled>00 01 11 10</button><button type="button" name="order" value="counting" aria-pressed="false" disabled>00 01 10 11</button></div>
</div>`;
