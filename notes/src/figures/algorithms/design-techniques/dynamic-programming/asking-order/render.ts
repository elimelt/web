// Markup: the nine requests from top to bottom in the order they are decided, and
// beside them one strip per subproblem, blue at every request that remains.

import { esc } from "#lib/format.ts";
import { FEWEST, FROM, MOST, REQUESTS, TO, clock, leftovers, routes, type Leftover, type Request } from "./model.ts";

const pct = (t: number): string => `${(((t - FROM) / (TO - FROM)) * 100).toFixed(2)}%`;

export const placeLabel = (q: Request, i: number): string =>
  `${q.name}, ${clock(q.start)} to ${clock(q.end)}, price ${q.price}. Place ${i + 1} of ${REQUESTS.length}. Arrow keys move it.`;

export function peopleHtml(order: Request[], live: boolean): string {
  return order
    .map(
      (q, i) =>
        `<li data-id="${q.id}" role="button"${live ? ' tabindex="0"' : ""} aria-label="${esc(placeLabel(q, i))}"><span class="ao-name">${q.name}</span><span class="ao-price">${q.price}</span><span class="ao-day"><i style="left:${pct(q.start)};width:${(((q.end - q.start) / (TO - FROM)) * 100).toFixed(2)}%"><b>${q.price}</b></i></span></li>`,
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
  return `<b>${all.length}</b> distinct subproblems`;
}

/** What the line below says while no subproblem is picked out. */
export function allText(all: Leftover[]): string {
  const n = all.length;
  const series = all.reduce((sum, l) => sum + l.ways, 0);
  return `${series} sequences of decisions lead to these ${n} subproblems.${n === FEWEST ? " No order gives fewer." : n === MOST ? " No order gives more." : ""}`;
}

/** Where the strips ended in order of arrival, once there are far fewer. */
export function beforeHtml(all: Leftover[]): string {
  const was = leftovers(REQUESTS).length;
  if (all.length > was - 14) return "";
  return `<span class="ao-was" style="left:${((all.length / MOST) * 100).toFixed(2)}%;right:${((1 - was / MOST) * 100).toFixed(2)}%">${was} in order of arrival</span>`;
}

/** How decisions can lead to one subproblem: two sequences written out if they are short, else one. */
export function detailText(order: Request[], l: Leftover): string {
  const all = routes(order, l.open);
  if (!all[0]) return "No request has been decided yet.";
  if (all.length === 1) return `Reached by one sequence of decisions: “${all[0]}”.`;
  if (all[0].length + all[1].length > 60) return `Reached by ${all.length} sequences of decisions, such as “${all[0]}”.`;
  return `Reached by ${all.length} sequences of decisions${all.length === 2 ? ":" : ", such as"} “${all[0]}” and “${all[1]}”.`;
}

export function render(): string {
  const all = leftovers(REQUESTS);
  // A phone has room for the two ends and the middle.
  const hours = [2, 6, 10, 12, 14, 18, 22].map((t) => `<span${t === 12 ? ' class="ao-few"' : t % 20 === 2 ? "" : ' class="ao-many"'} style="left:${pct(t)}">${9 + t / 2}</span>`).join("");
  return `<div class="ao-head"><span class="ao-hours" aria-hidden="true">${hours}</span><span class="ao-what" data-part="score" aria-live="polite">${scoreHtml(all)}</span></div>
<div class="ao-main"><ol data-part="people">${peopleHtml(REQUESTS, false)}</ol>
<div class="ao-strips"><svg data-part="strips" viewBox="0 0 ${MOST} ${REQUESTS.length}" preserveAspectRatio="none" role="img" aria-label="${all.length} strips, one for every set of requests that can remain">${stripsHtml(all)}</svg><div data-part="before">${beforeHtml(all)}</div></div></div>
<p class="ao-foot" data-part="detail">${allText(all)}</p>`;
}
