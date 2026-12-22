// The graph-cut segmentation figure at build time: the 48 x 48 crop of the
// astronaut photograph with the seed strokes painted on it, the minimum cut's
// foreground outlined and the background dimmed, a smoothness control on the
// image's corner, and beside it the cut value split into the three terms of
// q'(A, B) and the seed histograms that set a_i and b_i. The browser redraws
// the same markup from the same functions after every stroke.

import data from "../../../../../../content/algorithms/graphs/network-flow-experiments/astronaut-head-48.json";
import { BINS, histogram, LAMBDA, presetSeeds, segment, type Image, type Seeds, type Segmentation } from "./model";

export interface Props {}

export const IMG: Image = { w: data.width, h: data.height, px: data.pixels };
export const LAMBDA_MAX = 20;
export type Mode = 1 | 2 | 0;

const fmt = (x: number) => Math.round(x).toLocaleString("en-US");

/** A path of unit squares, one subpath per horizontal run of pixels where on(i) holds. */
function runs(w: number, h: number, on: (i: number) => boolean): string {
  let d = "";
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (!on(y * w + x)) {
        x++;
        continue;
      }
      const x0 = x;
      while (x < w && on(y * w + x)) x++;
      d += `M${x0} ${y}h${x - x0}v1h${x0 - x}z`;
    }
  }
  return d;
}

/** The boundary between foreground and background pixels, as unit segments. */
function outline(w: number, h: number, fg: Uint8Array): string {
  let d = "";
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x + 1 < w && fg[i] !== fg[i + 1]) d += `M${x + 1} ${y}v1`;
      if (y + 1 < h && fg[i] !== fg[i + w]) d += `M${x} ${y + 1}h1`;
    }
  return d;
}

export function layers(seeds: Seeds, seg: Segmentation, cursor: [number, number] | null): string {
  const { w, h } = IMG;
  const fg = seg.cut.fg;
  return (
    `<path class="gcs-dim" d="${runs(w, h, (i) => !fg[i])}"/>` +
    `<path class="gcs-seed-f" d="${runs(w, h, (i) => seeds[i] === 1)}"/>` +
    `<path class="gcs-seed-b" d="${runs(w, h, (i) => seeds[i] === 2)}"/>` +
    `<path class="gcs-outline" d="${outline(w, h, fg)}"/>` +
    (cursor ? `<rect class="gcs-cursor" x="${cursor[0] - 1}" y="${cursor[1] - 1}" width="3" height="3"/>` : "")
  );
}

export function svg(seeds: Seeds, seg: Segmentation, live: boolean): string {
  const { w, h } = IMG;
  return (
    `<svg class="gcs-svg" viewBox="0 0 ${w} ${h}" ${live ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`} role="application" aria-label="Photograph, ${w} by ${h} pixels. Drag to paint seeds. With the keyboard, arrow keys move the brush and Space paints; hold Shift while moving to paint a line.">` +
    `<image href="data:image/png;base64,${data.png}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none"/>` +
    `<g data-part="layers">${layers(seeds, seg, null)}</g></svg>`
  );
}

function histo(seeds: Seeds): string {
  const pf = histogram(IMG, seeds, 1);
  const pb = histogram(IMG, seeds, 2);
  const top = Math.max(...pf, ...pb);
  const bw = 200 / BINS;
  const bars = (p: number[], cls: string, off: number) =>
    p.map((v, k) => `<rect class="${cls}" x="${(k * bw + off).toFixed(1)}" y="${(52 - (v / top) * 48).toFixed(1)}" width="${(bw / 2 - 0.6).toFixed(1)}" height="${((v / top) * 48).toFixed(1)}"/>`).join("");
  return (
    `<svg class="gcs-hist" viewBox="0 0 200 66" aria-hidden="true">${bars(pf, "gcs-hf", 0.3)}${bars(pb, "gcs-hb", bw / 2)}` +
    `<line class="gcs-haxis" x1="0" y1="52.5" x2="200" y2="52.5"/><text x="0" y="64">black</text><text x="200" y="64" text-anchor="end">white</text></svg>`
  );
}

export function panel(seeds: Seeds, seg: Segmentation): string {
  const t = seg.terms;
  const total = t.dataA + t.dataB + t.smooth;
  const pct = (x: number) => (total ? ((100 * x) / total).toFixed(2) : "0");
  const nf = seeds.reduce((s, v) => s + (v === 1 ? 1 : 0), 0);
  const nb = seeds.reduce((s, v) => s + (v === 2 ? 1 : 0), 0);
  return (
    `<div class="gcs-bar" aria-hidden="true"><span class="gcs-t1" style="width:${pct(t.dataB)}%"></span><span class="gcs-t2" style="width:${pct(t.dataA)}%"></span><span class="gcs-t3" style="width:${pct(t.smooth)}%"></span></div>` +
    `<table class="gcs-terms"><tbody>` +
    `<tr><td><span class="gcs-sw gcs-t1"></span>Σ a<sub>i</sub>, i in B</td><td>${fmt(t.dataB)}</td></tr>` +
    `<tr><td><span class="gcs-sw gcs-t2"></span>Σ b<sub>j</sub>, j in A</td><td>${fmt(t.dataA)}</td></tr>` +
    `<tr><td><span class="gcs-sw gcs-t3"></span>Σ p<sub>ij</sub>, ${t.boundary} split pairs</td><td>${fmt(t.smooth)}</td></tr>` +
    `<tr class="gcs-total"><td>q′(A, B), the cut</td><td>${fmt(total)}</td></tr>` +
    `<tr class="gcs-flow"><td>max-flow value</td><td>${fmt(seg.cut.flow)}</td></tr>` +
    `</tbody></table>` +
    `<p class="gcs-count">Foreground A: ${t.fgCount.toLocaleString("en-US")} of ${(IMG.w * IMG.h).toLocaleString("en-US")} pixels.</p>` +
    `<p class="gcs-hlabel">Seed intensities: <span class="gcs-key gcs-hf"></span>foreground (${nf} px) <span class="gcs-key gcs-hb"></span>background (${nb} px)</p>` +
    histo(seeds)
  );
}

export function modeButtons(mode: Mode, live: boolean): string {
  const b = (m: Mode, label: string) => `<button type="button" name="mode" value="${m}" aria-pressed="${m === mode}" aria-label="Paint ${label.toLowerCase()}${m ? " seeds" : ""}"${live ? "" : " disabled"}>${label}</button>`;
  return `${b(1, "Foreground")}${b(2, "Background")}${b(0, "Erase")}`;
}

export function render(_props: Props = {}): string {
  const seeds = presetSeeds(IMG.w, IMG.h);
  const seg = segment(IMG, seeds, LAMBDA);
  return (
    `<figure class="gcs">` +
    `<div class="gcs-body"><div class="gcs-left">` +
    `<div class="gcs-stage"><div data-part="stage">${svg(seeds, seg, false)}</div>` +
    `<label class="gcs-lambda"><span>λ <output name="lambda-out">${LAMBDA}</output></span><input type="range" name="lambda" min="0" max="${LAMBDA_MAX}" step="1" value="${LAMBDA}" aria-label="Neighbour penalty scale lambda" disabled></label></div>` +
    `<div class="gcs-tools" data-part="tools">${modeButtons(1, false)}</div>` +
    `<div class="gcs-tools gcs-tools2"><button type="button" name="clear" disabled>Clear seeds</button><button type="button" name="reset" disabled>Starting strokes</button></div>` +
    `</div><div class="gcs-panel" data-part="panel">${panel(seeds, seg)}</div></div>` +
    `<figcaption>Simulation on a 48 × 48 crop of the astronaut photograph. Paint seed strokes on the image; seeds are fixed to their side. a<sub>i</sub> and b<sub>i</sub> are −ln of the frequency of the pixel's intensity bin among the background and the foreground seeds (16 bins, add-one smoothing, shown in the histogram), and p<sub>ij</sub> = λ·exp(−(I<sub>i</sub> − I<sub>j</sub>)²/2σ²) for neighbours. The minimum cut is recomputed by push-relabel after every stroke; the dimmed pixels are B and the outlined region is A.</figcaption>` +
    `</figure>`
  );
}
