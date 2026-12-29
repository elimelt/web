// Markup: the nine people from top to bottom in the order they are answered, and
// beside them one strip per leftover, blue at everyone who is still open.

import { esc } from "#lib/format.ts";
import { FEWEST, FROM, MOST, REQUESTS, TO, clock, leftovers, routes, type Leftover, type Request } from "./model.ts";

const pct = (t: number): string => `${(((t - FROM) / (TO - FROM)) * 100).toFixed(2)}%`;

export const placeLabel = (q: Request, i: number): string =>
  `${q.name}, ${clock(q.start)} to ${clock(q.end)}, offers ${q.price}. Place ${i + 1} of ${REQUESTS.length}. Arrow keys move it.`;

export function peopleHtml(order: Request[], live: boolean): string {
  return order
    .map(
      (q, i) =>
        `<li data-id="${q.id}" role="button"${live ? ' tabindex="0"' : ""} aria-label="${esc(placeLabel(q, i))}"><span class="ao-name">${q.name}</span><span class="ao-day"><i style="left:${pct(q.start)};width:${(((q.end - q.start) / (TO - FROM)) * 100).toFixed(2)}%">${q.price}</i></span></li>`,
    )
    .join("");
}

/** One square of strip x at row y; strips keep one width in every order. */
const cell = (x: number, y: number): string => `M${x} ${y + 0.09}h.8v.82h-.8z`;

export function stripPaths(all: Leftover[]): { open: string; gone: string } {
  let open = "";
  let gone = "";
  all.forEach((l, x) => {
    for (let y = 0; y < REQUESTS.length; y++) {
      if (l.open & (1 << y)) open += cell(x, y);
      else gone += cell(x, y);
    }
  });
  return { open, gone };
}

export function stripsHtml(all: Leftover[]): string {
  const { open, gone } = stripPaths(all);
  // The colours come from style.css; the attributes are for renderers that don't apply it here.
  return `<path class="ao-gone" fill="currentColor" fill-opacity=".14" d="${gone}"/><path class="ao-open" fill="currentColor" d="${open}"/>`;
}

export function scoreHtml(all: Leftover[]): string {
  const n = all.length;
  const end = n === FEWEST ? "No order leaves fewer." : n === MOST ? "No order leaves more." : "";
  const series = all.reduce((sum, l) => sum + l.ways, 0);
  return `${series} ways of answering leave <b>${n}</b> different groups.${end ? ` <span class="ao-end">${end}</span>` : ""}`;
}

/** How the answers can lead to one group: at most two ways written out. */
export function detailText(order: Request[], l: Leftover): string {
  const all = routes(order, l.open);
  if (!all[0]) return "Nobody has been answered yet.";
  if (all.length === 1) return `Only one way leads to this group: “${all[0]}”.`;
  return `${all.length} ways lead to this group${all.length === 2 ? ":" : ", such as"} “${all[0]}” and “${all[1]}”.`;
}

export function render(): string {
  const all = leftovers(REQUESTS);
  const hours = [2, 6, 10, 14, 18, 22].map((t) => `<span style="left:${pct(t)}">${9 + t / 2}</span>`).join("");
  return `<div class="ao-head"><span class="ao-hours" aria-hidden="true">${hours}</span><span class="ao-what">Who can be left, after any number of answers</span></div>
<div class="ao-main"><ol data-part="people">${peopleHtml(REQUESTS, false)}</ol>
<svg data-part="strips" viewBox="0 0 ${MOST} ${REQUESTS.length}" preserveAspectRatio="none" role="img" aria-label="${all.length} strips, one for every set of people the answers can leave open">${stripsHtml(all)}</svg></div>
<p class="ao-foot"><span data-part="score" aria-live="polite">${scoreHtml(all)}</span> <span class="ao-detail" data-part="detail"></span></p>`;
}
