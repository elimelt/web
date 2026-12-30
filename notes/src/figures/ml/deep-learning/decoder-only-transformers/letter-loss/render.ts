// Markup of the letter figure: the text in the middle, above each letter what
// its guess cost the model with the mask, below it what it cost the other one.
// The text of the note gives away the mask only after the figure, so here the
// two go by what they write. The opening state is recorded from NumPy
// (opening.json); the client recomputes it.

import { esc } from "#lib/format.ts";
import opening from "./opening.json" with { type: "json" };

/** The room for a bar above and below the text, in nats; style.css has the same two. A longer one below fades out. */
export const ROOM = { up: 7, down: 13 };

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
      const bar = (cls: "up" | "down", v: number) =>
        `<i class="bar ${cls}${v > ROOM[cls] ? " over" : ""}" style="--loss:${Math.min(v, ROOM[cls]).toFixed(3)}">${cls === "down" && i === read ? `<span class="cost">${v.toFixed(1)}</span>` : ""}</i>`;
      const bars = has ? [bar("up", view.masked[i - 1]), bar("down", view.open[i - 1])] : ["", ""];
      return `<span class="cell${i === read ? " unread" : ""}${i > read ? " off" : ""}">${bars[0]}<span class="letter">${shown}</span>${bars[1]}</span>`;
    })
    .join("");
}

export function readout(view: View): string {
  const n = view.open.length;
  const both = (a: number, b: number) => `<b class="up">${a.toFixed(2)}</b> above, <b class="down">${b.toFixed(2)}</b> below`;
  return `Average of ${n} ${n === 1 ? "guess" : "guesses"}: ${both(mean(view.masked), mean(view.open))}. The last guess alone: ${both(view.masked[n - 1], view.open[n - 1])}.`;
}

export function render(): string {
  const view = opening as View;
  const n = view.masked.length;
  return `<p class="legend"><span class="up">Bars above: the model that writes verse</span> <span class="down">Bars below: the model that writes C’s</span> <span><span class="box"></span> not read yet</span></p>
<div class="line" data-part="line" aria-hidden="true">${cells(view)}</div>
<div class="ends"><label class="slide">Letters read <input class="range" type="range" name="read" min="1" max="${n}" value="${n}" disabled> <output class="count" data-part="count">${n}</output></label> <button class="other" type="button" name="other" disabled>Another passage</button></div>
<p class="sum" data-part="sum" aria-live="polite">${readout(view)}</p>`;
}
