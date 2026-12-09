// Markup for the negative-downsampling figure, shared by the build (render.ts)
// and the browser (client.ts). Pure functions of the decoded data and the
// settings; the data file is not imported here, so the browser bundle stays small.

import { esc, num } from "../../shared/format";
import { type CtrData, FOLD_ROWS, groups, type Group, mean, type Metrics, metrics, neGrid, predictions, run, type Settings } from "./model";

const W = 640;
const int = (v: number) => Math.round(v).toLocaleString("en-US");
const rate = (w: number) => String(w);
/** three decimals below 2 (0.970, 1.989), three significant figures above (5.81, 12.6, 31.8) */
const big = (v: number) => num(v, v < 2 ? 3 : v < 10 ? 2 : 1);
/** a percentage: whole above 10 (50%), else one decimal without a trailing zero (2.5%, 1%) */
const pct = (v: number) => (v >= 10 ? num(v, 0) : String(Number(v.toFixed(1))));

export function controls(d: CtrData, s: Settings): string {
  const w = d.rates[s.r];
  const seeds = d.seeds
    .map((_, i) => `<button type="button" name="seed" value="${i}" aria-pressed="${i === s.s}" disabled>${d.seeds[i]}</button>`)
    .join("");
  return [
    `<form class="ctrds-controls" autocomplete="off">`,
    `<label class="ctrds-slider"><span>Negative downsampling rate w <output name="w-out">${rate(w)}</output></span>`,
    `<input type="range" name="r" min="0" max="${d.rates.length - 1}" step="1" value="${s.r}" aria-valuetext="${esc(valueText(w))}" disabled></label>`,
    `<div class="ctrds-group" role="group" aria-label="Fold split seed (random_state)"><span class="ctrds-glabel">Fold split seed</span>${seeds}</div>`,
    `</form>`,
  ].join("");
}

export const valueText = (w: number): string => `w = ${rate(w)}, keeps ${pct(w * 100)}% of non-clicks`;

export function readout(d: CtrData, s: Settings, raw: Metrics, rec: Metrics): string {
  const r = run(d, s);
  const share = r.rows / FOLD_ROWS;
  const row = (label: string, a: string, b: string) => `<tr><th scope="row">${label}</th><td>${a}</td><td>${b}</td></tr>`;
  return [
    `<table class="ctrds-tab">`,
    `<thead><tr><th scope="col"><span class="ctrds-sr">Metric</span></th><th scope="col">raw p</th><th scope="col">recalibrated q</th></tr></thead>`,
    `<tbody>`,
    `<tr><th scope="row">Rows per fold</th><td colspan="2">${int(r.rows)} of ${int(FOLD_ROWS)} (${pct(share * 100)}%)</td></tr>`,
    row("Normalized entropy", big(raw.ne), `<strong>${big(rec.ne)}</strong>`),
    row("Calibration", big(raw.cal), `<strong>${big(rec.cal)}</strong>`),
    row("AUC", num(raw.auc, 3), num(rec.auc, 3)),
    `</tbody></table>`,
  ].join("");
}

// reliability diagram: log10 axes
const RX: [number, number] = [-3, 0];
const RY: [number, number] = [-3.5, -1.5];

export function reliabilityChart(d: CtrData, s: Settings, gRaw: Group[], gRec: Group[]): string {
  const H = 310;
  const L = 84;
  const R = 14;
  const top = 10;
  const ph = 240;
  const pw = W - L - R;
  const clampX = (v: number) => Math.min(RX[1], Math.max(RX[0], v));
  const clampY = (v: number) => Math.min(RY[1], Math.max(RY[0], v));
  const x = (v: number) => L + ((clampX(Math.log10(v)) - RX[0]) / (RX[1] - RX[0])) * pw;
  const y = (v: number) => top + ph - ((clampY(Math.log10(Math.max(v, 1e-9))) - RY[0]) / (RY[1] - RY[0])) * ph;
  const f = (v: number) => v.toFixed(1);
  const parts: string[] = [];
  for (const t of [0.001, 0.003, 0.01, 0.03]) {
    parts.push(`<line class="ctrds-grid" x1="${L}" x2="${W - R}" y1="${f(y(t))}" y2="${f(y(t))}"/>`);
    parts.push(`<text class="ctrds-tick" x="${L - 6}" y="${f(y(t) + 4)}" text-anchor="end">${t}</text>`);
  }
  for (const t of [0.001, 0.01, 0.1, 1]) {
    parts.push(`<line class="ctrds-grid" x1="${f(x(t))}" x2="${f(x(t))}" y1="${top}" y2="${top + ph}"/>`);
    const anchor = t === 1 ? "end" : t === 0.001 ? "start" : "middle";
    parts.push(`<text class="ctrds-tick" x="${f(x(t))}" y="${top + ph + 20}" text-anchor="${anchor}">${t}</text>`);
  }
  parts.push(`<line class="ctrds-axisline" x1="${L}" x2="${W - R}" y1="${top + ph}" y2="${top + ph}"/>`);
  parts.push(`<line class="ctrds-axisline" x1="${L}" x2="${L}" y1="${top}" y2="${top + ph}"/>`);
  // perfect calibration, y = x, inside the plotted square of both domains
  const d0 = Math.max(RX[0], RY[0]);
  const d1 = Math.min(RX[1], RY[1]);
  parts.push(`<line class="ctrds-diag" x1="${f(x(10 ** d0))}" y1="${f(y(10 ** d0))}" x2="${f(x(10 ** d1))}" y2="${f(y(10 ** d1))}"/>`);
  parts.push(`<text class="ctrds-axis" x="${L + pw / 2}" y="${H - 6}" text-anchor="middle">mean predicted CTR in group</text>`);
  parts.push(`<text class="ctrds-axis" transform="translate(14 ${top + ph / 2}) rotate(-90)" text-anchor="middle">observed CTR</text>`);
  let links = "";
  let whRaw = "";
  let whRec = "";
  gRaw.forEach((g, i) => {
    const h = gRec[i];
    const yo = f(y(g.observed));
    links += `M${f(x(g.predicted))} ${yo}H${f(x(h.predicted))}`;
    const yl = f(y(g.lo));
    const yh = f(y(g.hi));
    whRaw += `M${f(x(g.predicted))} ${yl}V${yh}`;
    whRec += `M${f(x(h.predicted))} ${yl}V${yh}`;
  });
  parts.push(`<path class="ctrds-link" d="${links}"/>`);
  parts.push(`<path class="ctrds-wh-raw" d="${whRaw}"/>`, `<path class="ctrds-wh-rec" d="${whRec}"/>`);
  for (const g of gRaw) parts.push(`<circle class="ctrds-raw" cx="${f(x(g.predicted))}" cy="${f(y(g.observed))}" r="5"/>`);
  for (const g of gRec) parts.push(`<circle class="ctrds-rec" cx="${f(x(g.predicted))}" cy="${f(y(g.observed))}" r="5"/>`);
  const w = d.rates[s.r];
  // at w = 1 the correction is the identity, so every recalibrated point covers its raw point
  if (w === 1) parts.push(`<text class="ctrds-axis" x="${L + 10}" y="${top + 20}">at w = 1, q = p</text>`);
  const hiRaw = gRaw[gRaw.length - 1];
  const hiRec = gRec[gRec.length - 1];
  const label =
    `Reliability diagram at w = ${rate(w)}, seed ${d.seeds[s.s]}: ${gRaw.length} groups of impressions ordered by prediction. ` +
    `The top group's observed CTR is ${num(hiRaw.observed * 100, 2)}%; its mean raw prediction is ${num(hiRaw.predicted * 100, 2)}% ` +
    `and its mean recalibrated prediction ${num(hiRec.predicted * 100, 2)}%.`;
  return `<svg class="ctrds-rel" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

const NY: [number, number] = [0.967, 0.974];

export function stripChart(d: CtrData, s: Settings, grid: number[][]): string {
  const H = 170;
  const L = 84;
  const R = 14;
  const top = 10;
  const ph = 108;
  const pw = W - L - R;
  const slot = pw / d.rates.length;
  const cx = (i: number) => L + slot * (i + 0.5);
  const y = (v: number) => top + ph - ((Math.min(NY[1], Math.max(NY[0], v)) - NY[0]) / (NY[1] - NY[0])) * ph;
  const f = (v: number) => v.toFixed(1);
  const parts: string[] = [];
  parts.push(`<rect class="ctrds-band" x="${f(L + slot * s.r)}" y="${top}" width="${f(slot)}" height="${ph}"/>`);
  for (const t of [0.968, 0.97, 0.972, 0.974]) {
    parts.push(`<line class="ctrds-grid" x1="${L}" x2="${W - R}" y1="${f(y(t))}" y2="${f(y(t))}"/>`);
    parts.push(`<text class="ctrds-tick" x="${L - 6}" y="${f(y(t) + 4)}" text-anchor="end">${num(t, 3)}</text>`);
  }
  parts.push(`<line class="ctrds-axisline" x1="${L}" x2="${W - R}" y1="${top + ph}" y2="${top + ph}"/>`);
  d.rates.forEach((w, i) => {
    const m = mean(grid[i]);
    parts.push(`<line class="ctrds-mean" x1="${f(cx(i) - slot * 0.32)}" x2="${f(cx(i) + slot * 0.32)}" y1="${f(y(m))}" y2="${f(y(m))}"/>`);
    grid[i].forEach((v, j) => {
      const dx = (j - (grid[i].length - 1) / 2) * Math.min(9, slot * 0.1);
      const on = i === s.r && j === s.s;
      parts.push(`<circle class="${on ? "ctrds-dot-on" : "ctrds-dot"}" cx="${f(cx(i) + dx)}" cy="${f(y(v))}" r="${on ? 5 : 3.5}"/>`);
    });
    parts.push(`<text class="ctrds-tick${i === s.r ? " ctrds-tick-on" : ""}" x="${f(cx(i))}" y="${top + ph + 20}" text-anchor="middle">${rate(w)}</text>`);
  });
  parts.push(`<text class="ctrds-axis" x="${L + pw / 2}" y="${H - 6}" text-anchor="middle">negative downsampling rate w</text>`);
  parts.push(`<text class="ctrds-axis" transform="translate(14 ${top + ph / 2}) rotate(-90)" text-anchor="middle">NE after q</text>`);
  const means = d.rates.map((w, i) => `${rate(w)}: ${num(mean(grid[i]), 4)}`).join("; ");
  const label = `Normalized entropy after recalibration, mean of ${d.seeds.length} seeds, by rate w: ${means}.`;
  return `<svg class="ctrds-strip" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

const item = (cls: string, text: string) => `<span class="ctrds-item"><span class="ctrds-key ${cls}"></span><span>${text}</span></span>`;

export const LEGEND_REL = `<p class="ctrds-legend">${item("ctrds-key-raw", "raw p, training space")} ${item("ctrds-key-rec", "recalibrated q")} ${item("ctrds-key-diag", "perfect calibration")} ${item("ctrds-key-wh", "95% interval of observed CTR")}</p>`;

export const LEGEND_STRIP = `<p class="ctrds-legend">${item("ctrds-key-dot", "one seed")} ${item("ctrds-key-on", "selected run")} ${item("ctrds-key-mean", "mean of 5 seeds")}</p>`;

export const CAPTION =
  "Logistic regression on one-hot contextual features and three historical affinity features of the Open Bandit Dataset sample (60,000 ZOZOTOWN impressions, 287 clicks), trained with 5-fold cross-validation; in each training fold every click is kept and each non-click is kept with probability w. Your browser recomputes every number from the recorded out-of-fold predictions, which are stored as a histogram over logit(p) in bins of width 0.05; binning moves each normalized entropy and calibration by less than 0.04%, and each AUC by less than 0.004, from the exact values. The table shows the selected seed, while the text quotes means over the five seeds. Each point is one of ten groups of impressions with neighbouring predictions; groups follow bin edges and hold 1,031 to 12,376 impressions, so the intervals on observed CTR are wide.";

/** everything inside the figure except the caption, in a fixed order the client fills by part */
export function figureBody(d: CtrData, s: Settings, grid = neGrid(d)): string {
  const r = run(d, s);
  const pRaw = predictions(r, false);
  const pRec = predictions(r, true);
  return [
    controls(d, s),
    `<div class="ctrds-readout" data-part="readout" aria-live="polite">${readout(d, s, metrics(r, pRaw), metrics(r, pRec))}</div>`,
    `<div data-part="rel">${reliabilityChart(d, s, groups(r, pRaw), groups(r, pRec))}</div>`,
    LEGEND_REL,
    `<div data-part="strip">${stripChart(d, s, grid)}</div>`,
    LEGEND_STRIP,
  ].join("");
}
