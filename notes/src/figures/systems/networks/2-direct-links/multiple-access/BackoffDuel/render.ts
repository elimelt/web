// One row for each collision: what both stations drew, and how many frames the
// one with the shorter wait then sent before they collided again.

import { type Duel, type Round, duel } from "./model.ts";

/** The first draw on the page: a run of ordinary length, see model.test.ts. */
export const SEED = 9;
const NAMES = ["A", "B"];
/** The longest wait lets this many frames through, so all draws share one scale. */
const MOST = 780;

const many = (n: number): string => n.toLocaleString("en-US");

const drew = (r: Round, i: 0 | 1): string => `<td${r.winner === i ? ' class="bd-won"' : ""}><b>${r.wait[i]}</b> <span>of 0–${r.range[i] - 1}</span></td>`;

function row(r: Round, i: number): string {
  const sent =
    r.winner === null
      ? `<td class="bd-n">none</td><td></td>`
      : `<td class="bd-n">${NAMES[r.winner]} ${many(r.frames)}</td><td><div class="bd-bar bd-${NAMES[r.winner].toLowerCase()}" style="width:${((r.frames / MOST) * 100).toFixed(2)}%"></div></td>`;
  return `<tr><th scope="row">${i + 1}</th>${drew(r, 0)}${drew(r, 1)}${sent}</tr>`;
}

export function verdict(d: Duel): string {
  const total = `A has sent ${many(d.sent[0])} ${d.sent[0] === 1 ? "frame" : "frames"} and B ${many(d.sent[1])}.`;
  if (d.dropped === null) return `${total} Both still have their frames.`;
  return `The next collision is the 16th for ${NAMES[d.dropped]}’s frame, which is thrown away. ${total}`;
}

export const rowsHtml = (d: Duel): string => d.rounds.map(row).join("");

export function render(): string {
  const d = duel(SEED);
  return `<table><thead><tr><th scope="col" aria-label="Collision"><span class="bd-long">Collision</span><span class="bd-short">#</span></th><th scope="col">A waits</th><th scope="col">B waits</th><th scope="col" colspan="2">Frames until the next collision</th></tr></thead><tbody data-part="rows">${rowsHtml(d)}</tbody></table>
<p class="bd-end"><span data-part="end" aria-live="polite">${verdict(d)}</span> <button type="button" name="again" disabled>Draw again</button></p>`;
}
