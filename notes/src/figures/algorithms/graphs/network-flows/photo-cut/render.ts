// A 48 x 48 photograph, the strokes painted on it, and the cheapest wall
// around the pixels that the strokes and the brightnesses call object.

import data from "../../../../../../content/algorithms/graphs/network-flow-experiments/astronaut-head-48.json" with { type: "json" };
import { LAMBDA, presetSeeds, segment, type Image, type Seeds, type Segmentation } from "./model.ts";

export const IMG: Image = { w: data.width, h: data.height, px: data.pixels };
export const MAX = 16;
export type Brush = 1 | 2 | 0;
const fmt = (x: number) => Math.round(x).toLocaleString("en-US");

/** Unit squares where on(i) holds, one subpath per run. */
function runs(on: (i: number) => boolean): string {
  let d = "";
  for (let y = 0; y < IMG.h; y++)
    for (let x = 0; x < IMG.w; x++) {
      if (!on(y * IMG.w + x)) continue;
      const from = x;
      while (x < IMG.w && on(y * IMG.w + x)) x++;
      d += `M${from} ${y}h${x - from}v1h${from - x}z`;
    }
  return d;
}

function outline(fg: Uint8Array): string {
  const { w, h } = IMG;
  let d = "";
  for (let i = 0; i < w * h; i++) {
    const [x, y] = [i % w, Math.floor(i / w)];
    if (x + 1 < w && fg[i] !== fg[i + 1]) d += `M${x + 1} ${y}v1`;
    if (y + 1 < h && fg[i] !== fg[i + w]) d += `M${x} ${y + 1}h1`;
  }
  return d;
}

export function layers(seeds: Seeds, s: Segmentation, cursor: [number, number] | null): string {
  const d = outline(s.cut.fg);
  return `<path class="pc-dim" d="${runs((i) => !s.cut.fg[i])}"/><path class="pc-object" d="${runs((i) => seeds[i] === 1)}"/><path class="pc-rest" d="${runs((i) => seeds[i] === 2)}"/><path class="pc-halo" d="${d}"/><path class="pc-line" d="${d}"/>${cursor ? `<rect class="pc-cursor" x="${cursor[0] - 1}" y="${cursor[1] - 1}" width="3" height="3"/>` : ""}`;
}

export function countHtml(s: Segmentation): string {
  const t = s.terms;
  return `<p><b>${fmt(t.boundary)}</b> neighbouring pairs separated.</p><p class="pc-sum">The wall lets through ${fmt(s.cut.flow)}: ${fmt(t.dataA + t.dataB)} for the pixels, ${fmt(t.smooth)} for the pairs.</p>`;
}

const brush = (b: Brush, label: string) => `<label><input type="radio" name="brush" value="${b}"${b === 1 ? " checked" : ""} disabled><span class="pc-chip pc-chip-${b}"></span>${label}</label>`;

export function render(): string {
  const seeds = presetSeeds(IMG.w, IMG.h);
  const s = segment(IMG, seeds, LAMBDA);
  return `<svg class="pc-photo" viewBox="0 0 ${IMG.w} ${IMG.h}" role="application" aria-label="Photograph of an astronaut's head, 48 by 48 pixels. Drag to paint. With the keyboard, arrow keys move the brush and Space paints." data-part="photo"><image href="data:image/png;base64,${data.png}" width="${IMG.w}" height="${IMG.h}" preserveAspectRatio="none"/><g data-part="layers">${layers(seeds, s, null)}</g></svg>
<div class="pc-side"><label class="pc-price">Price of separating two neighbours: <output data-part="shown">${LAMBDA}</output><input type="range" name="price" min="0" max="${MAX}" step="1" value="${LAMBDA}" disabled></label>
<div class="pc-count" data-part="count" aria-live="polite">${countHtml(s)}</div>
<fieldset class="pc-brush"><legend>Paint</legend>${brush(1, "object")}${brush(2, "background")}${brush(0, "erase")}</fieldset></div>`;
}
