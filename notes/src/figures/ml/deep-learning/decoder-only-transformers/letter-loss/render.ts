// Markup of the letter figure: the text in the middle, above each letter what
// the model with the mask paid for it, below it what the other one paid. The
// opening state is recorded from NumPy (opening.json); the client recomputes it.

import { esc } from "#lib/format.ts";
import opening from "./opening.json" with { type: "json" };

/** The room for a bar, in nats. A longer one fades out at the end; its number is under the figure. */
export const ROOM = 9;

export interface View {
  text: string;
  /** Loss of each guess, for letters 2, 3, ... of the text; the model read all but the last. */
  masked: number[];
  open: number[];
}

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

export function cells(view: View): string {
  const letters = Array.from(view.text);
  const read = view.masked.length;
  return letters
    .map((c, i) => {
      const shown = c === "\n" ? "↵" : c === " " ? "\u00a0" : esc(c);
      const has = i >= 1 && i <= read;
      const bar = (cls: string, v: number) => `<i class="${cls}${v > ROOM ? " over" : ""}" style="--loss:${Math.min(v, ROOM).toFixed(3)}"></i>`;
      const bars = has ? [bar("up", view.masked[i - 1]), bar("down", view.open[i - 1])] : ["", ""];
      return `<span class="cell${i === read ? " unseen" : ""}${i > read ? " off" : ""}">${bars[0]}<b>${shown}</b>${bars[1]}</span>`;
    })
    .join("");
}

export function readout(view: View): string {
  const n = view.open.length;
  return `Average over ${n} ${n === 1 ? "guess" : "guesses"}: <b class="up">${mean(view.masked).toFixed(2)}</b> with the mask, <b class="down">${mean(view.open).toFixed(2)}</b> without. The last guess alone: <b class="up">${view.masked[n - 1].toFixed(2)}</b> and <b class="down">${view.open[n - 1].toFixed(2)}</b>.`;
}

export function render(): string {
  const view = opening as View;
  const n = view.masked.length;
  return `<p class="who up">Trained with the mask</p>
<div class="line" data-part="line" aria-hidden="true">${cells(view)}</div>
<p class="who down">Trained without it</p>
<div class="ends"><label>Letters read <input type="range" name="read" min="1" max="${n}" value="${n}" disabled> <output data-part="count">${n}</output></label> <button type="button" name="other" disabled>Another passage</button></div>
<p class="sum" data-part="sum" aria-live="polite">${readout(view)}</p>`;
}
