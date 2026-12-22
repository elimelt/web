// Markup for the Count-Min figure: a log-log scatter of estimated against true
// counts for a sample of pages, and, for the page picked on the scatter, its
// d counters split into the page's own views, the largest other page hashed
// to the same counter, and the rest. The estimate is the smallest of them.

import { esc, num } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import { analyze, cells, DEFAULT_D, DEFAULT_LOGW, expandCounts, PAGES, sampleIndices, VIEWS, type Cell, type Stats } from "./model";

const W = 640;
const H = 340;
const M = { left: 56, right: 14, top: 14, bottom: 42 };
const X1 = 6; // log10 of the axis ends
const Y1 = 6;
export const LOGWS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
export const DS = [1, 2, 3, 4, 5, 6, 7, 8];

const fmtInt = (v: number) => Math.round(v).toLocaleString("en-US");
const pct = (x: number, digits = 1) => `${num(x * 100, digits)}%`;
const sup = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶"];
const sx = (v: number) => M.left + (Math.log10(Math.max(v, 1)) / X1) * (W - M.left - M.right);
const sy = (v: number) => M.top + (1 - Math.min(Math.log10(Math.max(v, 1)), Y1) / Y1) * (H - M.top - M.bottom);

/** Plot positions of the sampled pages, with a fixed horizontal jitter for the small integer counts. */
export function positions(sample: { a: number; est: number }[]): { x: number; y: number }[] {
  const rnd = mulberry32(7);
  return sample.map((p) => {
    const j = p.a < 30 ? 10 ** ((rnd() - 0.5) * 0.28) : 1;
    return { x: sx(p.a * j), y: sy(p.est) };
  });
}

/** The ring and guide lines around the picked page. */
export function pickMark(pos: { x: number; y: number }): string {
  const x = pos.x.toFixed(1);
  const y = pos.y.toFixed(1);
  return `<line class="cml-guide" x1="${x}" x2="${x}" y1="${y}" y2="${H - M.bottom}"/><line class="cml-guide" x1="${M.left}" x2="${x}" y1="${y}" y2="${y}"/><circle class="cml-ring" cx="${x}" cy="${y}" r="6"/>`;
}

export function chart(s: Stats, pick: number): string {
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const parts: string[] = [];
  for (let e = 0; e <= X1; e++) {
    // the first x tick starts at the axis, clear of the y axis's 10⁰
    parts.push(`<line class="cml-grid" x1="${sx(10 ** e).toFixed(1)}" x2="${sx(10 ** e).toFixed(1)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    parts.push(`<text class="cml-tick" x="${sx(10 ** e).toFixed(1)}" y="${H - M.bottom + 15}" text-anchor="${e === 0 ? "start" : "middle"}">10${sup[e]}</text>`);
  }
  for (let e = 0; e <= Y1; e++) {
    parts.push(`<line class="cml-grid" x1="${M.left}" x2="${W - M.right}" y1="${sy(10 ** e).toFixed(1)}" y2="${sy(10 ** e).toFixed(1)}"/>`);
    parts.push(`<text class="cml-tick" x="${M.left - 6}" y="${(sy(10 ** e) + 4).toFixed(1)}" text-anchor="end">10${sup[e]}</text>`);
  }
  parts.push(`<text class="cml-axis" x="${M.left + pw / 2}" y="${H - 6}" text-anchor="middle">true views in the hour (log scale)</text>`);
  parts.push(`<text class="cml-axis" transform="translate(14 ${M.top + ph / 2}) rotate(-90)" text-anchor="middle">Count-Min estimate</text>`);
  const curve = (off: number, cls: string) => {
    const pts: string[] = [];
    for (let k = 0; k <= 60; k++) {
      const a = 10 ** ((k / 60) * X1);
      pts.push(`${k ? "L" : "M"}${sx(a).toFixed(1)} ${sy(a + off).toFixed(1)}`);
    }
    return `<path class="${cls}" d="${pts.join("")}"/>`;
  };
  parts.push(curve(0, "cml-diag"));
  parts.push(curve(VIEWS / s.w, "cml-row"));
  parts.push(curve(s.epsN, "cml-bound"));
  const pos = positions(s.sample);
  const dots = s.sample.map((p, k) => `<circle class="${p.est === p.a ? "cml-pt cml-exact" : "cml-pt"}" cx="${pos[k].x.toFixed(1)}" cy="${pos[k].y.toFixed(1)}" r="1.9"/>`);
  parts.push(`<g>${dots.join("")}</g>`);
  parts.push(`<g class="cml-pick" data-part="pick">${pickMark(pos[pick])}</g>`);
  const label = `Estimated against true views for ${s.sample.length} pages, width ${s.w}, depth ${s.d}. Pick a page to see its counters.`;
  return `<svg class="cml-chart" viewBox="0 0 ${W} ${H}" aria-label="${label}">${parts.join("")}</svg>`;
}

/** A page's label: pages are known by their rank in the hour (1 is the most viewed). */
export const pageName = (rank: number) => `page ranked ${fmtInt(rank + 1)}`;

/** One bar per row of the sketch: own views, the largest other page, and the rest. */
export function rows(cs: Cell[], N: number, w: number): string {
  const top = Math.max(...cs.map((c) => c.value), cs[0].own + N / w);
  const min = Math.min(...cs.map((c) => c.value));
  const minRow = cs.findIndex((c) => c.value === min);
  const p = (v: number) => `${((100 * v) / top).toFixed(2)}%`;
  return cs
    .map((c, j) => {
      const parts = [`own ${fmtInt(c.own)}`];
      if (c.topRank >= 0) parts.push(`${pageName(c.topRank)}: ${fmtInt(c.topViews)}`);
      if (c.restPages > 0) parts.push(`${fmtInt(c.restPages)} other page${c.restPages === 1 ? "" : "s"}: ${fmtInt(c.restViews)}`);
      return (
        `<div class="cml-r${j === minRow ? " cml-min" : ""}">` +
        `<span class="cml-r-name">row ${j + 1}</span>` +
        `<span class="cml-bar" aria-hidden="true"><span class="cml-seg cml-own" style="width:${p(c.own)}"></span><span class="cml-seg cml-top" style="width:${p(c.topViews)}"></span><span class="cml-seg cml-rest" style="width:${p(c.restViews)}"></span><span class="cml-floor" style="left:${p(c.own + N / w)}"></span></span>` +
        `<span class="cml-r-val">${fmtInt(c.value)}</span>` +
        `<span class="cml-r-parts">${parts.join(" + ")}${j === minRow ? " <strong>(smallest: the estimate)</strong>" : ""}</span>` +
        `</div>`
      );
    })
    .join("");
}

export function pickText(rank: number, cs: Cell[], N: number, w: number): string {
  const a = cs[0].own;
  const est = Math.min(...cs.map((c) => c.value));
  const over = est - a;
  return `<strong>${esc(pageName(rank))}</strong>, ${fmtInt(a)} view${a === 1 ? "" : "s"}: estimate ${fmtInt(est)}, ${over === 0 ? "exact" : `an overestimate of ${fmtInt(over)}`}. Each counter also holds the views of the other pages hashed to it, about N/w = ${fmtInt(N / w)} (dashed mark).`;
}

export function sizeText(logW: number, d: number): string {
  const kb = (2 ** logW * d * 4) / 1024;
  return `${num(kb, kb < 10 ? 1 : 0)} KB at 4 bytes per counter`;
}

export function readout(s: Stats): string {
  const delta = pct(s.delta, s.delta < 0.01 ? 3 : 1);
  return [
    `Over all ${fmtInt(PAGES)} pages: ε = e/w = ${num((Math.E / s.w) * 100, 3)}%, and Theorem 1 allows an error above εN = ${fmtInt(s.epsN)} views for up to δ = e<sup>−d</sup> = ${delta} of pages; <strong>${pct(s.exceed, 3)}</strong> exceed it.`,
    `A page viewed once has median estimate <strong>${fmtInt(s.medianSingle)}</strong>; ${pct(s.exact)} of pages are estimated exactly, and the 100 most viewed pages are overestimated by ${pct(s.top100Rel, 2)} on average.`,
  ].join(" ");
}

/** Sample positions ordered by true views, then estimate: the order the arrow keys step through. */
export function keyOrder(sample: { a: number; est: number }[]): number[] {
  return sample.map((_, k) => k).sort((a, b) => sample[a].a - sample[b].a || sample[a].est - sample[b].est || a - b);
}

/** The sampled page picked when the figure opens: the first sampled page viewed once. */
export function defaultPick(sample: { a: number }[]): number {
  const k = sample.findIndex((p) => p.a === 1);
  return k < 0 ? 0 : k;
}

export interface Props {
  logw?: number;
  d?: number;
  seed?: number;
}

let cached: Uint32Array | null = null;
export const counts = (): Uint32Array => (cached ??= expandCounts());

const select = (name: string, values: number[], chosen: number, label: (v: number) => string) =>
  `<select name="${name}" disabled>${values.map((v) => `<option value="${v}"${v === chosen ? " selected" : ""}>${label(v)}</option>`).join("")}</select>`;

export function render(props: Props): string {
  const logW = typeof props.logw === "number" ? props.logw : DEFAULT_LOGW;
  const d = typeof props.d === "number" ? props.d : DEFAULT_D;
  const seed = typeof props.seed === "number" ? props.seed : 1;
  const idx = sampleIndices(PAGES);
  const s = analyze(counts(), logW, d, seed, idx);
  const pick = defaultPick(s.sample);
  const cs = cells(counts(), logW, d, seed, idx[pick]);
  return [
    `<figure class="cml" data-seed="${seed}" data-logw="${logW}" data-d="${d}" data-pick="${pick}">`,
    `<div class="cml-legend" aria-hidden="true"><span class="cml-key cml-key-pt">page</span><span class="cml-key cml-key-exact">estimated exactly</span><span class="cml-key cml-key-diag">estimate = true</span><span class="cml-key cml-key-row">true + N/w (one row's expected error)</span><span class="cml-key cml-key-bound">true + εN (Theorem 1)</span></div>`,
    `<div class="cml-plot" data-part="chart" role="slider" tabindex="-1" aria-label="Page whose counters are shown" aria-valuemin="0" aria-valuemax="${s.sample.length - 1}" aria-valuenow="${keyOrder(s.sample).indexOf(pick)}">${chart(s, pick)}</div>`,
    `<p class="cml-hint">Click a point, or focus the chart and use the arrow keys, to pick a page.</p>`,
    `<div class="cml-sketch">`,
    `<p class="cml-size">A sketch of <label>${select("d", DS, d, String)} rows</label> of <label>${select("logw", LOGWS, logW, (v) => fmtInt(2 ** v))} counters</label> <output name="kb">(${sizeText(logW, d)})</output>. The picked page's counters:</p>`,
    `<div class="cml-rows" data-part="rows">${rows(cs, VIEWS, 2 ** logW)}</div>`,
    `<div class="cml-legend cml-legend-bars" aria-hidden="true"><span class="cml-key cml-key-own">the page's own views</span><span class="cml-key cml-key-top">largest other page in the counter</span><span class="cml-key cml-key-rest">all other pages</span><span class="cml-key cml-key-floor">own + N/w</span></div>`,
    `<p class="cml-readout" data-part="pick-text" aria-live="polite">${pickText(idx[pick], cs, VIEWS, 2 ** logW)}</p>`,
    `</div>`,
    `<p class="cml-readout cml-all" data-part="readout">${readout(s)}</p>`,
    `<figcaption>Real data: ${fmtInt(VIEWS)} views of ${fmtInt(PAGES)} English Wikipedia pages (desktop) in the hour ending 13:00 UTC on 4 March 2026, known here by rank. The sketch runs in the page on every count; the plot shows the 1,500 most viewed pages and 2,500 others drawn at random, and the last paragraph covers every page.</figcaption>`,
    `</figure>`,
  ].join("");
}
