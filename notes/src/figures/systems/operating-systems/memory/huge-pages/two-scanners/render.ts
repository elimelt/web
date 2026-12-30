// Markup for the two scanners: 24 blocks of 2 MB, one row each, before and after.

import { board, compact, BLOCK, USED, type Pages } from "./model.ts";
import { count } from "#lib/format.ts";

const pct = (n: number): string => `${((100 * n) / BLOCK).toFixed(1)}%`;
const N = USED.length;

function bar([, movable, stuck]: Pages): string {
  const fill = movable ? `<i class="hs-used" style="width:${pct(movable + stuck)}"></i>` : "";
  return `${fill}${stuck ? '<b class="hs-pin"></b>' : ""}`;
}

export function rowsHtml(pins: number[], live: boolean, focus = 0): string {
  const before = board(pins);
  const { after, meet } = compact(before);
  const left = before
    .map((b, i) => {
      const what = `Block ${i + 1}, ${b[1] + b[2]} of 512 pages in use${b[2] ? ", one immovable" : ""}`;
      return `<span class="hs-row"${live ? ` role="button" aria-pressed="${b[2] > 0}" tabindex="${i === focus ? 0 : -1}" data-row="${i}"` : ' role="img"'} aria-label="${what}">${bar(b)}</span>`;
    })
    .join("");
  const right = after
    .map((b, i) => {
      const huge = b[0] === BLOCK;
      const what = huge ? "a free block of 2 MB" : b[1] ? `${b[1] + b[2]} pages in use` : "one page in use";
      return `<span class="hs-row${huge ? " hs-huge" : ""}${i === meet ? " hs-meet" : ""}" role="img" aria-label="Block ${i + 1}: ${what}">${huge ? "2 MB free" : bar(b)}</span>`;
    })
    .join("");
  return `<div class="hs-col"><p class="hs-head">Before</p>${left}</div>
<div class="hs-mid" aria-hidden="true"><p class="hs-head">&nbsp;</p><span style="flex:${meet}"><em>emptied from the top ↓</em></span><span style="flex:${N - meet}"><em>↑ filled from the bottom</em></span></div>
<div class="hs-col"><p class="hs-head">After</p>${right}</div>`;
}

export function sumHtml(pins: number[]): string {
  const { huge, moved } = compact(board(pins));
  const stuck = pins.length ? `With ${pins.length === 1 ? "one immovable page" : `${pins.length} immovable pages`}, the` : "The";
  return `${stuck} kernel copies ${count(moved)} pages and frees <strong>${huge || "no"} ${huge === 1 ? "block" : "blocks"} of 2 MB</strong>.`;
}

export const render = (): string => `<div class="hs-board" data-part="board">${rowsHtml([], false)}</div>
<p class="hs-key" aria-hidden="true"><span><i class="hs-used"></i>in use</span><span><b class="hs-pin"></b>immovable</span><span><i class="hs-free"></i>free block of 2 MB</span></p>
<p class="hs-sum" data-part="sum" aria-live="polite">${sumHtml([])}</p>`;
