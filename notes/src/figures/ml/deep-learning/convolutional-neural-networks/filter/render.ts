// Markup for the filter figure: image, patch times weights, and the map.

import { picture } from "../pixels.ts";
import { apply, CONSTANT, IMAGE, MAP, OPENING, WEIGHTS, type Place } from "./model.ts";

const TOP = MAP.reduce((a, b) => Math.max(a, b), 0);
const BIG = WEIGHTS.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
const num = (v: number, d = 1): string => v.toFixed(d).replace("-", "−").replace(/^−(0\.0+)$/, "$1");

const box = (p: Place, size: number) => `<rect class="cf-box" x="${p.x - (size - 1) / 2}" y="${p.y - (size - 1) / 2}" width="${size}" height="${size}"/>`;
const cells = (values: ArrayLike<number>, shade: (v: number) => string) => Array.from(values, (v) => `<span style="${shade(v)}">${num(v)}</span>`).join("");

export function sumText(sum: number): string {
  return sum > 0 ? `<b>${num(sum, 2)}</b>` : `<b>${num(sum, 2)}</b> <small>negative, kept as 0</small>`;
}

export const parts = (p: Place): Record<"image" | "patch" | "sum" | "map", string> => {
  const { patch, sum } = apply(p);
  return {
    image: picture(IMAGE, 28, 1, `class="cf-ink" aria-hidden="true"`, box(p, 5)),
    patch: cells(patch, (v) => `--s:${(0.42 * v).toFixed(2)}`),
    sum: sumText(sum),
    map: picture(MAP, 28, TOP, `aria-hidden="true"`, box(p, 1)),
  };
};

export function render(): string {
  const p = parts(OPENING);
  const weights = cells(WEIGHTS, (v) => `--s:${((0.6 * Math.abs(v)) / BIG).toFixed(2)};--c:var(--c-${v < 0 ? "orange" : "blue"})`);
  return `<div class="cf-side"><div class="cf-pad" data-part="image" role="application" aria-label="The place of the filter on the image. Move it with the arrow keys.">${p.image}</div><p>the image</p></div>
<div class="cf-mid"><div class="cf-sum"><div><div class="cf-five cf-patch" data-part="patch" role="img" aria-label="The 25 pixels under the filter">${p.patch}</div><p>25 pixels, rounded</p></div>
<span class="cf-sign">×</span>
<div><div class="cf-five" role="img" aria-label="The 25 weights">${weights}</div><p>25 weights, rounded</p></div></div>
<p class="cf-total">sum of the products, ${CONSTANT < 0 ? "minus" : "plus"} ${num(Math.abs(CONSTANT), 2)} = <output data-part="sum">${p.sum}</output></p></div>
<div class="cf-side"><div class="cf-map" data-part="map">${p.map}</div><p>the filter's map</p></div>`;
}
