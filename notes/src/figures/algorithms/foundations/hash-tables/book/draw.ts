// Drawing shared by the figures that show the address book. One row is 28
// units high, and a unit is 1/16 rem, so the lines beside it meet the rows.

import { SIZE, type Track } from "./model.ts";

export const ROW = 28;
export const HEIGHT = SIZE * ROW;
export const middle = (line: number): number => line * ROW + ROW / 2;

/** Room for the lines beside a book, in units. */
export const ROOM = 60;
const laneX = (lane: number, lanes: number): number => 12 + lane * Math.min(13, (ROOM - 16) / Math.max(1, lanes - 1));

const ARROW = (y: number) => `M6 ${y - 4}L1 ${y}L6 ${y + 4}`;

/**
 * Lines from where each name belongs to where it is. `cut` is a line at
 * which the search for a lost name ended: what comes after is dashed.
 */
export function tracksSvg(tracks: Track[], cut: (t: Track) => number | null = () => null): string {
  const lanes = Math.max(0, ...tracks.map((t) => t.lane)) + 1;
  const out = tracks.map((t) => {
    const x = laneX(t.lane, lanes);
    const [y0, y1] = [middle(t.from) + 7, middle(t.to) - 6];
    const end = `H1${ARROW(y1)}`;
    const wraps = t.to < t.from;
    const stop = cut(t);
    if (stop === null) {
      const d = wraps ? `M0 ${y0}H${x}V${HEIGHT}M${x} 0V${y1}${end}` : `M0 ${y0}H${x}V${y1}${end}`;
      return `<path data-from="${t.from}" data-to="${t.to}" d="${d}"/>`;
    }
    const ys = stop === t.from ? y0 : middle(stop);
    const over = stop < t.from;
    const until = over ? `V${HEIGHT}M${x} 0V${ys}` : `V${ys}`;
    const rest = wraps && !over ? `M${x} ${ys}V${HEIGHT}M${x} 0V${y1}H1` : `M${x} ${ys}V${y1}H1`;
    return `<g class="hb-cut"><path d="M0 ${y0}H${x}${until}"/><path class="hb-rest" d="${rest}"/><path class="hb-stop" d="M${x - 4} ${ys - 4}l8 8m0 -8l-8 8"/></g>`;
  });
  return `<svg class="hb-tracks" fill="none" stroke="currentColor" viewBox="0 0 ${ROOM} ${HEIGHT}" aria-hidden="true">${out.join("")}</svg>`;
}
