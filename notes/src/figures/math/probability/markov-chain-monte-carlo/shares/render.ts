// The message as columns of possible readings: a letter's height is its share of the walk's time.
// The right reading is dark, the others pale, as in the figure of the walk.

import { MESSAGE, SHARES } from "./shares.ts";

/** Readings with a smaller share would be too low to make out. */
export const LEAST = 0.05;
const CELL = 16;
const TALL = 48;
/** Height of a capital at font size 20. */
const CAP = 14;

export function column(letter: string, at: number): string {
  let from = TALL;
  let html = "";
  for (const [read, share] of Object.entries(SHARES[letter]).sort((a, b) => b[1] - a[1])) {
    if (share < LEAST) continue;
    const high = share * TALL;
    html += `<text${read === letter ? ' class="cs-ok"' : ""} transform="translate(${at * CELL + CELL / 2} ${(from - 0.6).toFixed(2)}) scale(1.15 ${((high - 1.2) / CAP).toFixed(3)})">${read.toUpperCase()}</text>`;
    from -= high;
  }
  return html;
}

export function render(): string {
  const words = MESSAGE.split(" ").map((w) => `<svg viewBox="0 0 ${w.length * CELL} ${TALL}" style="width:${(w.length * 1.1).toFixed(1)}rem">${[...w].map(column).join("")}</svg>`);
  return `<div class="cs-words" role="img" aria-label="The deciphered message with every letter drawn as a column of its possible readings. E, T, H, A and S are certain. F is mostly read as O, K as Y, and P is split between W, P, F and C.">${words.join("")}</div>
<p class="cs-under">Height is the share of the walk's time. Right readings are strong, wrong ones pale.</p>`;
}
