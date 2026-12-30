// The message as columns of possible readings, with the right letter above each column. A reading is as tall as
// its share of the chain's steps. The right one is dark, the others pale, as in the figure of the walk.

import { MESSAGE, SHARES } from "./shares.ts";

/** Readings with a smaller share would be too low to make out. */
export const LEAST = 0.05;
const CELL = 16;
/** Room for the right letter, then the column. */
const HEAD = 13;
const TALL = 54;
/** Height of a capital at font size 20. */
const CAP = 14;

const sorted = (letter: string): [string, number][] => Object.entries(SHARES[letter]).sort((a, b) => b[1] - a[1]);

export function column(letter: string, at: number): string {
  const x = at * CELL;
  let from = HEAD + TALL;
  let html = `<text class="cs-true" x="${x + CELL / 2}" y="8.5">${letter}</text>`;
  for (const [read, share] of sorted(letter)) {
    if (share < LEAST) continue;
    const high = share * TALL;
    html += `<text${read === letter ? ' class="cs-ok"' : ""} transform="translate(${x + CELL / 2} ${(from - 0.6).toFixed(2)}) scale(1.15 ${((high - 1.2) / CAP).toFixed(3)})">${read.toUpperCase()}</text>`;
    from -= high;
  }
  if (from - HEAD > 1) html += `<rect x="${x + 2}" y="${HEAD}" width="${CELL - 4}" height="${(from - HEAD - 0.6).toFixed(2)}"/>`;
  return html;
}

const percent = (share: number): string => `${Math.round(100 * share)}%`;
/** Every reading of a letter above 1%, with the right one marked. */
export const inNumbers = (letter: string): string =>
  sorted(letter)
    .map(([read, share]) => (read === letter ? `<b>${read} ${percent(share)}</b>` : `${read} ${percent(share)}`))
    .join(", ");

export function render(): string {
  const words = MESSAGE.split(" ").map((w) => `<svg viewBox="0 0 ${w.length * CELL} ${HEAD + TALL}" style="width:${(w.length * 1.1).toFixed(1)}rem">${[...w].map(column).join("")}</svg>`);
  const list = Object.keys(SHARES).map((c) => `<li><i>${c}</i> ${inNumbers(c)}</li>`);
  return `<div class="cs-words" role="img" aria-label="The message, with every letter drawn as a column of its possible readings. E, T, H, A and S are nearly certain. F is mostly read as O, K as Y, M as D, and P is split between W, P, F, C and M. The list below gives the shares.">${words.join("")}</div>
<p class="cs-under">The small letters are the message. Below each, a reading is as tall as its share, strong if it is right and pale if not. The block on top stands for all readings under 5%.</p>
<details class="cs-numbers"><summary>The shares in numbers</summary><ul>${list.join("")}</ul></details>`;
}
