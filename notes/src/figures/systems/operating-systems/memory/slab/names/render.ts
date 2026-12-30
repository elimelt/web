import { count } from "#lib/format.ts";
import { DROPPED, NAMES, PAGES, PLACES, STAYS, STEPS, inUse, pageByPage, pagesLeft } from "./model.ts";

export const START = 23; // the first state the text describes
const COLS = 3;
const C = 5; // one place, in units
const ROWS = Math.ceil(PLACES / COLS);
const W = COLS * C + 1;
const H = ROWS * C + 1;

const cell = (i: number): string => `M${(i % COLS) * C + 1} ${Math.floor(i / COLS) * C + 1}h${C - 1}v${C - 1}h${1 - C}z`;

export function tiles(step: number): string {
  return PAGES.map((p) => {
    if (!inUse(p, step)) return `<svg class="np-gone" viewBox="0 0 ${W} ${H}"><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}"/></svg>`;
    let old = "";
    let stays = "";
    p.forEach((s, i) => {
      if (s === STAYS) stays += cell(i);
      else if (s > step) old += cell(i);
    });
    return `<svg viewBox="0 0 ${W} ${H}"><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}"/><path class="np-old" d="${old}"/><path class="np-stays" d="${stays}"/></svg>`;
  }).join("");
}

export function said(step: number): string {
  const back = PAGES.length - pagesLeft(step);
  if (!step) return `<b>${count(NAMES)}</b> names on <b>${PAGES.length}</b> pages.`;
  const best = pageByPage(step);
  return `<b>${count(DROPPED[step])}</b> names dropped, <b>${back}</b> ${back === 1 ? "page" : "pages"} freed. Dropping as many names page by page would have freed ${best}.`;
}

export function render(): string {
  return `<label><span>Names the kernel has dropped, oldest first</span><input type="range" name="step" min="0" max="${STEPS}" step="1" value="${START}" disabled></label>
<p class="np-say" data-part="say" aria-live="polite">${said(START)}</p>
<div class="np-pages" data-part="pages" aria-hidden="true">${tiles(START)}</div>
<p class="np-key"><span><i class="np-k-old"></i>looked up once</span> <span><i class="np-k-stays"></i>still in use at the end</span> <span><i></i>empty place</span></p>`;
}
