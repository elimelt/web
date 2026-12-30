// Markup for the seating: eight columns of experts, each as tall as the time it
// takes, and hatching over every GPU that has to wait for the tallest.

import { BATCHES, SIZES, inOrder, loads, score, share, time, type Batch, type Seats, type Size } from "./model.ts";

/** One scale for every state: pixels a microsecond. */
export const PX = 0.27;
/** The floor is this many microseconds tall, and grows only if a reader piles more on one GPU. */
const ROOM = 1230;
export const px = (us: number): string => `${(us * PX).toFixed(1)}px`;
export const floor = (tallest: number): string => px(Math.max(ROOM, tallest));

/** A tile carries its number when there is room for it. */
export const NAMED = 56;
export const shareText = (e: number, batch: Batch): string => {
  const x = share(e, batch) * 64;
  return x < 0.05 ? "almost no tokens" : `${x.toFixed(1)} times an even share`;
};
export const tileLabel = (e: number, g: number, batch: Batch): string => `Expert ${e} on GPU ${g}: ${shareText(e, batch)}`;

export function scoreHtml(seats: Seats, batch: Batch, size: Size): string {
  const { ratio, waiting } = score(seats, batch, size);
  return `The busiest GPU works <b>${ratio.toFixed(2)}</b> times as long as the average one. The GPUs spend <b>${Math.round(waiting * 100)}%</b> of their time waiting for it.`;
}

/** The GPU all others wait for, if there is one: in a small batch most of them tie. */
export function slowest(load: number[]): number {
  const most = Math.max(...load);
  const g = load.indexOf(most);
  return load.some((x, i) => i !== g && most - x < 0.1) ? -1 : g;
}

export const top = (ratio: number): string => `${ratio.toFixed(2)}×`;

export function render(): string {
  const batch: Batch = "posts";
  const size: Size = "prompts";
  const seats = inOrder(batch);
  const load = loads(seats, batch, size);
  const most = Math.max(...load);
  const last = slowest(load);
  const { mean } = score(seats, batch, size);
  const columns = seats
    .map((s, g) => {
      const tiles = s
        .map((e) => {
          const t = time(e, batch, size);
          return `<span class="es-tile${t < NAMED ? " es-small" : ""}" data-expert="${e}" style="height:${px(t)}"><b>${e}</b></span>`;
        })
        .join("");
      return `<div class="es-gpu${g === last ? " es-most" : ""}" data-gpu="${g}"><div class="es-stack">${tiles}</div><div class="es-wait" style="height:${px(most - load[g])}"></div><span class="es-top">${top(load[g] / mean)}</span></div>`;
    })
    .join("");
  const names = seats.map((_, g) => `<span>${g ? "" : "<i>GPU </i>"}${g}</span>`).join("");
  const radio = (name: string, id: string, label: string, on: boolean) => `<label><input type="radio" name="es-${name}" value="${id}"${on ? " checked" : ""} disabled><span>${label}</span></label>`;
  return `<fieldset class="es-set"><legend>Text</legend>${BATCHES.map((b) => radio("batch", b.id, b.label, b.id === batch)).join("")}</fieldset>
<fieldset class="es-set"><legend>On each GPU</legend>${SIZES.map((s) => radio("size", s.id, s.label, s.id === size)).join("")}</fieldset>
<p class="es-key"><span><i class="es-block">44</i>expert number 44, as tall as its time</span><span><i class="es-idle"></i>waiting</span></p>
<div class="es-floor" data-part="floor" style="height:${floor(most)}">${columns}<div class="es-mean" data-part="mean" style="bottom:${px(mean)}"><span>mean</span></div></div>
<div class="es-names" aria-hidden="true">${names}</div>
<p class="es-hint" data-part="hint" aria-live="polite"></p>
<div class="es-foot"><p data-part="score" aria-live="polite">${scoreHtml(seats, batch, size)}</p><div><button type="button" data-part="balance" disabled>Balance for this text</button><button type="button" data-part="order" disabled>Original order</button></div></div>`;
}
