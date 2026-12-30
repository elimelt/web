// The board, its knights, the cells they attack, and the pairs of the proof.

import { ALONE, BEST, CELLS, PAIRS, SIZE, attackers, col, dark, free, row } from "./model.ts";

export interface View { knights: number[]; pairs: boolean; refused: number | null }

const U = 60;
const mid = (i: number): [number, number] => [(col(i) + 0.5) * U, (row(i) + 0.5) * U];
export const OPENING: View = { knights: BEST, pairs: true, refused: null };

/** A knight's head, drawn in a 24 x 24 box. */
const KNIGHT = "M7 21h11.5c.3-5.2-.5-8.2-2-10.6 1-1.500 1-3.200.6-4.400-.9.400-1.700 1-2.300 1.800C12.900 6.500 11 6.300 9.600 7L8.500 4.500 7.600 7.800C6 9.300 4.600 11.900 3.700 14.300c-.4 1.100.8 2.200 1.900 1.700l2.900-1.500c1.200.2 2.300 0 3.200-.6-.4 2.600-3.900 3.400-4.700 7.100z";

const line = (p: number, q: number, cls: string) => {
  const [[x1, y1], [x2, y2]] = [mid(p), mid(q)];
  return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
};

export function boardSvg(v: View, live: boolean): string {
  const squares = CELLS.map((i) => {
    const has = v.knights.includes(i);
    const by = attackers(v.knights, i);
    const [x, y] = mid(i);
    const what = has ? "knight" : by.length ? `attacked by ${by.length}` : "safe";
    return `<g class="kb-cell${dark(i) ? " kb-dark" : ""}${has ? " kb-has" : by.length ? " kb-hit" : " kb-free"}"${live ? ` data-cell="${i}" tabindex="0" role="button" aria-label="Row ${row(i) + 1}, column ${col(i) + 1}: ${what}"` : ""}><rect x="${x - U / 2}" y="${y - U / 2}" width="${U}" height="${U}"/>${!has && by.length ? `<path class="kb-no" d="M${x - 5} ${y - 5}l10 10M${x + 5} ${y - 5}l-10 10"/>` : ""}</g>`;
  }).join("");
  // Knights stand on top of the pairs, so both can be seen.
  const knights = v.knights.map((i) => `<path class="kb-knight" transform="translate(${mid(i)[0] - 21} ${mid(i)[1] - 25}) scale(1.85)" d="${KNIGHT}"/>`).join("");
  const pairs = v.pairs ? PAIRS.map(([p, q]) => `${line(p, q, "kb-pair-edge")}${line(p, q, "kb-pair")}${[p, q].map((c) => `<circle class="kb-end" cx="${mid(c)[0]}" cy="${mid(c)[1]}" r="6"/>`).join("")}`).join("") + ALONE.map((c) => `<circle class="kb-alone" cx="${mid(c)[0]}" cy="${mid(c)[1]}" r="25"/>`).join("") : "";
  const refused = v.refused === null ? "" : attackers(v.knights, v.refused).map((k) => line(k, v.refused!, "kb-attack")).join("");
  return `<svg viewBox="-1 -1 ${SIZE * U + 2} ${SIZE * U + 2}" role="group" aria-label="A 5 by 5 board with five cells missing and ${v.knights.length} knights">${squares}${pairs}${knights}${refused}</svg>`;
}

export function noteHtml(v: View): string {
  const k = v.knights.length;
  const left = free(v.knights).length;
  const more = v.refused !== null ? "A knight attacks that cell." : left ? `${left} more cell${left > 1 ? "s are" : " is"} safe.` : "Every empty cell is attacked.";
  return `<b>${k}</b> knight${k === 1 ? "" : "s"}. ${more}`;
}

export const pairsHtml = (v: View): string => (v.pairs ? `<b>${PAIRS.length}</b> pairs of cells that attack each other. The <b>${ALONE.length}</b> circled cells are in no pair.` : "");

export function render(): string {
  return `<div class="kb-board" data-part="board">${boardSvg(OPENING, false)}</div>
<div class="kb-side"><p class="kb-note" data-part="note" aria-live="polite">${noteHtml(OPENING)}</p>
<button type="button" name="clear" disabled>Clear the board</button>
<label><input type="checkbox" name="pairs"${OPENING.pairs ? " checked" : ""} disabled> Show the eight pairs</label>
<p class="kb-pairs" data-part="count" aria-live="polite">${pairsHtml(OPENING)}</p></div>`;
}
