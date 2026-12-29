// Markup for the seating: eight columns of experts, each as tall as the tokens
// it got, and hatching over every GPU that has to wait for the tallest.

import { BATCHES, MEAN, TOKENS, inOrder, loads, score, type Batch, type Seats } from "./model.ts";

/** One scale for every state: pixels a token. */
export const PX = 0.33;
/** The floor is this many tokens tall, and grows only if a reader piles more on one GPU. */
const ROOM = 1000;
export const px = (tokens: number): string => `${(tokens * PX).toFixed(1)}px`;
export const floor = (tallest: number): string => px(Math.max(ROOM, tallest));

/** A tile carries its number when there is room for it. */
export const NAMED = 48;
export const share = (e: number, batch: Batch): string => {
  const x = (TOKENS[batch][e] * 64) / 4096;
  return x < 0.05 ? "almost no tokens" : `${x.toFixed(1)} times an even share`;
};
export const tileLabel = (e: number, g: number, batch: Batch): string => `Expert ${e} on GPU ${g}: ${share(e, batch)}`;

export function scoreHtml(seats: Seats, batch: Batch): string {
  const { ratio, waiting } = score(seats, batch);
  return `The busiest GPU has <b>${ratio.toFixed(2)}</b> times the mean. Waiting for it takes <b>${Math.round(waiting * 100)}%</b> of all GPU time.`;
}

export const top = (ratio: number): string => `${ratio.toFixed(2)}×`;

export function render(): string {
  const batch: Batch = "posts";
  const seats = inOrder(batch);
  const load = loads(seats, batch);
  const most = Math.max(...load);
  const columns = seats
    .map((s, g) => {
      const tiles = s
        .map((e) => {
          const n = TOKENS[batch][e];
          return `<span class="es-tile${n < NAMED ? " es-small" : ""}" data-expert="${e}" style="height:${px(n)}"><b>${e}</b></span>`;
        })
        .join("");
      return `<div class="es-gpu${load[g] === most ? " es-most" : ""}" data-gpu="${g}"><div class="es-stack">${tiles}</div><div class="es-wait" style="height:${px(most - load[g])}"></div><span class="es-top">${top(load[g] / MEAN)}</span></div>`;
    })
    .join("");
  const names = seats.map((_, g) => `<span>${g ? "" : "<i>GPU </i>"}${g}</span>`).join("");
  const choices = BATCHES.map((b) => `<label><input type="radio" name="es-batch" value="${b.id}"${b.id === batch ? " checked" : ""} disabled><span>${b.label}</span></label>`).join("");
  return `<fieldset class="es-batch"><legend>4,096 tokens of</legend>${choices}</fieldset>
<div class="es-floor" data-part="floor" style="height:${floor(most)}">${columns}<div class="es-mean" style="bottom:${px(MEAN)}"><span>mean</span></div></div>
<div class="es-names" aria-hidden="true">${names}</div>
<p class="es-hint" data-part="hint" aria-live="polite">Tiles are experts, as tall as the tokens they got. Hatching is time spent waiting.</p>
<div class="es-foot"><p data-part="score" aria-live="polite">${scoreHtml(seats, batch)}</p><button type="button" data-part="balance" disabled>Balance for this batch</button></div>`;
}
