// Markup for the two searches: over cells, on one floor, and over cells with
// or without the key, on two.

import { H, U, W, begin, door, exit, fills, keyAt, left, numbers, top, trail, walls } from "./draw.ts";
import { KEY, search, type Search } from "./model.ts";

export type Mode = "cells" | "floors";
const GUTTER = 26;
const HEAD = 24;
const GAP = 22;

const cells = [search("cell"), search("cell", true)];
const floors = search("cell, key");
export const found = (mode: Mode, blocked = false): Search => (mode === "cells" ? cells[Number(blocked)] : floors);
/** The slider's range is the same with the corridor open or blocked. */
export const end = (mode: Mode): number => (mode === "cells" ? cells[0].last : floors.last);

export function searchSvg(mode: Mode, now: number, blocked = false): string {
  const s = found(mode, blocked);
  const done = s.route !== null && now >= s.last;
  if (mode === "cells") {
    const holding = now >= 8;
    return `${fills(s.marks, now)}${walls(blocked)}${done ? trail(s.route!) + ring() : exit()}${begin()}${door(false)}${numbers(s.marks, now)}${holding ? "" : keyAt()}`;
  }
  const part = (key: boolean) => s.marks.filter((m) => m.key === key);
  const kx = left(KEY);
  const ky = top(KEY) + U / 2;
  const down = HEAD + H + GAP;
  const upper = `<g transform="translate(${GUTTER} ${HEAD})">${fills(part(false), now)}${walls()}${done ? trail(s.route!.slice(0, 9).map((v) => ({ ...v, key: false }))) : ""}${begin()}${exit()}${door(false)}${numbers(part(false), now)}${keyAt()}</g>`;
  const lower = `<g transform="translate(${GUTTER} ${down + HEAD})">${fills(part(true), now, done)}${walls()}${done ? trail(s.route!.slice(8)) + ring() : exit()}${door(true)}${numbers(part(true), now, done)}</g>`;
  const [x, y0, y1] = [GUTTER + kx, HEAD + ky, down + HEAD + ky];
  const stair = `<path class="km-stair${now >= 8 ? " km-taken" : ""}" d="M${x + 4} ${y0}H16Q8 ${y0} 8 ${y0 + 8}V${y1 - 8}Q8 ${y1} 16 ${y1}H${x + 2}"/><path class="km-head${now >= 8 ? " km-taken" : ""}" d="M${x + 7} ${y1}l-8 -5v10z"/>`;
  return `<text class="km-floor" x="${GUTTER}" y="15">Without the key</text>${upper}<text class="km-floor" x="${GUTTER}" y="${down + 15}">Holding the key</text>${lower}${stair}`;
}

const ring = (): string => exit().replace(/<text.*$/, "");

const cellsWord = (n: number): string => `${n} ${n === 1 ? "cell" : "cells"}`;

export function statusHtml(mode: Mode, now: number, blocked = false): string {
  const s = found(mode, blocked);
  const list = s.marks.filter((m) => m.steps <= now);
  if (s.route && now >= s.last) {
    const what = mode === "cells" ? `This is the route that the search returns. The shortest has ${floors.last} steps.` : "The route goes to the key, back past the start and through the door.";
    return `<b class="km-count">Exit at step ${s.last}</b> ${what}`;
  }
  if (now >= s.last) return `<b class="km-count">No route found</b> Every reachable cell is marked by step ${s.last}, and the queue is empty.`;
  const count = `<b class="km-count">Step ${now}</b> `;
  if (now === 8) return count + (mode === "cells" ? "The search reaches the key. The cell it came from is already marked." : "Taking the key leads to the second copy, where no cell is marked yet.");
  if (mode === "floors" && now === 16) return count + "The search is back at the start, with the key.";
  const held = list.filter((m) => m.key).length;
  return count + (held ? `${cellsWord(list.length - held)} marked without the key, ${held} with it.` : `${cellsWord(list.length)} marked, all without the key.`);
}

export function renderSearch(mode: Mode): string {
  const now = end(mode);
  const box = mode === "cells" ? `0 0 ${W} ${H}` : `0 0 ${GUTTER + W} ${2 * (HEAD + H) + GAP}`;
  const label = mode === "cells" ? "The maze with each marked cell numbered by the step that marked it" : "The maze drawn twice, without the key above and holding the key below. The key’s cell leads from the upper copy to the lower one";
  const gate = mode === "cells" ? `<label class="km-check"><input type="checkbox" name="gate" disabled> Block the right-hand corridor</label>` : "";
  return `<div class="km-maze"><svg viewBox="${box}" role="img" aria-label="${label}" data-part="svg">${searchSvg(mode, now)}</svg></div>
<div class="km-side"><p data-part="status" aria-live="polite">${statusHtml(mode, now)}</p><label class="km-slider"><span>Steps searched</span><input type="range" name="now" min="0" max="${now}" step="1" value="${now}" disabled></label>${gate}<p class="km-legend"><span><i class="km-without"></i> reached without the key</span> <span><i class="km-with"></i> reached holding it</span></p></div>`;
}
