// Markup for the figure that keeps k parts of the smear: the two pictures, the slider, and
// sigma with 1/sigma for every part on one logarithmic scale.

import { count } from "#lib/format.ts";
import { FULL, N, PHOTO, SIGMA, rms, smear, undo, worst } from "./model.ts";
import type { Picture } from "./model.ts";

/** Parts kept when the page opens: the best number for the picture on the right. */
export const START = 57;
/** Rounding to whole levels leaves an error of this size (rms) in every part. */
export const ERROR_FLOOR = Math.sqrt(1 / 12);

export const grey = (x: number): number => Math.max(0, Math.min(255, Math.round(x)));

/** A picture as a data: address (8-bit grey BMP, which needs no compression). */
export function address(picture: Picture): string {
  const head = 54 + 1024;
  const file = new Uint8Array(head + N * N);
  const view = new DataView(file.buffer);
  file.set([0x42, 0x4d]);
  view.setUint32(2, file.length, true);
  view.setUint32(10, head, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, N, true);
  view.setInt32(22, -N, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 8, true);
  for (let i = 0; i < 256; i++) file.set([i, i, i, 0], 54 + 4 * i);
  picture.forEach((x, i) => (file[head + i] = grey(x)));
  let text = "";
  for (const byte of file) text += String.fromCharCode(byte);
  return `data:image/bmp;base64,${btoa(text)}`;
}

/** Two digits are enough for an error; long ones get their thousands marked. */
export const level = (x: number): string => (x < 0.01 ? "0.01" : x < 100 ? String(Number(x.toPrecision(2))) : count(Number(x.toPrecision(2))));
/** The same, never below x, for "no more than". */
const atMost = (x: number): string => {
  if (x < 0.01) return level(x);
  const unit = 10 ** (Math.floor(Math.log10(x)) - (x < 1 ? 0 : 1));
  return level(Math.ceil(x / unit - 1e-9) * unit);
};
const factor = (x: number): string => {
  if (x >= 0.001 && x < 1e4) return count(Number(x.toPrecision(2)));
  const e = Math.floor(Math.log10(x));
  const digits = [...String(Math.abs(e))].map((d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)]).join("");
  return `${(x / 10 ** e).toFixed(1)} × 10${e < 0 ? "⁻" : ""}${digits}`;
};

/** "57 parts", but "part" for one, to follow "the first" and "the same". */
export const partsOf = (k: number): string => (k === 1 ? "part" : `${k} parts`);

export interface State { smeared: Picture; undone: Picture; smearedNote: string; undoneNote: string; sigma: string; inverse: string; tone: string; place: string; zone: string }

export function state(k: number): State {
  const smeared = smear(k);
  const undone = undo(k);
  const gap = worst(smeared, FULL);
  return {
    smeared,
    undone,
    smearedNote: k === N ? "The whole smear" : `No pixel more than ${atMost(gap)} grey levels from the whole smear`,
    undoneNote: `Typically ${level(rms(undone, PHOTO))} grey levels from the photo`,
    sigma: factor(SIGMA[k - 1]),
    inverse: factor(1 / SIGMA[k - 1]),
    tone: `${k} of ${N} parts`,
    place: `--at:${((100 * (k - 1)) / (N - 1)).toFixed(2)}%;--up:${(y(1 / SIGMA[k - 1]) / 1.8).toFixed(2)}%;--down:${(y(SIGMA[k - 1]) / 1.8).toFixed(2)}%`,
    zone: k < 0.25 * N ? "early" : k > 0.8 * N ? "late" : "",
  };
}

/** 18 powers of ten in 180 units, with 1 in the middle. */
const y = (x: number): number => 90 - 10 * Math.log10(x);
const ticks = (cls: string, value: (s: number) => number): string =>
  `<path class="${cls}" d="${Array.from(SIGMA, (s, i) => `M${i - 0.4} ${y(value(s)).toFixed(1)}h.8`).join("")}"/>`;

export function render(): string {
  const now = state(START);
  const both = ticks("sp-sigma", (s) => s) + ticks("sp-inverse", (s) => 1 / s);
  return `<div class="sp-pictures">
<div><p class="sp-head"><b>Smeared</b> by the first <output data-part="k-smeared">${partsOf(START)}</output></p>
<img data-part="smeared" src="${address(now.smeared)}" width="${N}" height="${N}" alt="A rat behind a keyboard, smeared sideways">
<p class="sp-foot"><output data-part="note-smeared">${now.smearedNote}</output></p></div>
<div><p class="sp-head"><b>The saved smear undone</b> by the same <output data-part="k-undone">${partsOf(START)}</output></p>
<img data-part="undone" src="${address(now.undone)}" width="${N}" height="${N}" alt="The smeared picture after undoing: the keys of the keyboard are separate again">
<p class="sp-foot"><output data-part="note-undone">${now.undoneNote}</output></p></div>
</div>
<div class="sp-below">
<div class="sp-photo"><img src="${address(PHOTO)}" width="${N}" height="${N}" alt="The photo before smearing"><p class="sp-foot">The photo</p></div>
<div class="sp-scale" data-zone="" style="${now.place}">
<label><span>Parts kept <output data-part="k">${START}</output> of ${N}</span><input type="range" name="keep" min="1" max="${N}" step="1" value="${START}" aria-valuetext="${now.tone}" disabled></label>
<div class="sp-plot" role="img" aria-label="Sigma falls from 1 at the first part to 6 billionths at the last, and 1 over sigma rises from 1 to 180 million">
<svg viewBox="0 0 ${N - 1} 180" preserveAspectRatio="none" aria-hidden="true"><path class="sp-one" d="M0 90H${N - 1}"/><g class="sp-all">${both}</g><svg class="sp-kept" data-part="kept" x="-.5" y="0" width="${START}" height="180" viewBox="-.5 0 ${START} 180" preserveAspectRatio="none">${both}</svg></svg>
<p class="sp-name sp-inverse">on the right, times 1/σ</p>
<p class="sp-name sp-sigma">on the left, times σ</p>
<p class="sp-end sp-inverse">1.8 × 10⁸</p><p class="sp-end sp-sigma">5.6 × 10⁻⁹</p>
<p class="sp-here"><output class="sp-inverse" data-part="inverse">${now.inverse}</output><output class="sp-sigma" data-part="sigma">${now.sigma}</output></p>
</div></div></div>`;
}
