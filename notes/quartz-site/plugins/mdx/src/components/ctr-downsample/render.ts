// Markup for the negative-downsampling figure, a static figure computed at
// build time from the recorded out-of-fold prediction histograms. A
// reliability diagram puts the raw predictions of three downsampling rates
// beside their recalibrated values, and a table gives every rate's metrics as
// means over the five fold-split seeds.

import { esc, num } from "../../shared/format";
import data from "../../../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results/figure-hist.json";
import { type CtrData, decode, FOLD_ROWS, groups, type Group, mean, metrics, predictions, type RawData, run } from "./model";

const W = 640;

/** Rates whose groups the reliability diagram draws, and their colors. */
export const SHOWN = [0.5, 0.1, 0.025];
export const SHOWN_COLORS = ["blue", "purple", "orange"];

const int = (v: number) => Math.round(v).toLocaleString("en-US");
/** three decimals below 2 (0.970, 1.989), three significant figures above (5.78, 12.3, 31.6) */
export const big = (v: number): string => num(v, v < 2 ? 3 : v < 10 ? 2 : 1);

// reliability diagram: log10 axes
const RX: [number, number] = [-3, 0];
const RY: [number, number] = [-3.5, -1.5];
const RH = 300;
const RL = 84;
const RR = 14;
const RT = 10;
const RPH = 236;
const RPW = W - RL - RR;
const clampX = (v: number) => Math.min(RX[1], Math.max(RX[0], v));
const clampY = (v: number) => Math.min(RY[1], Math.max(RY[0], v));
export const rx = (v: number): number => RL + ((clampX(Math.log10(v)) - RX[0]) / (RX[1] - RX[0])) * RPW;
export const ry = (v: number): number => RT + RPH - ((clampY(Math.log10(Math.max(v, 1e-9))) - RY[0]) / (RY[1] - RY[0])) * RPH;
const f = (v: number) => v.toFixed(1);

export interface Shown {
  w: number;
  color: string;
  raw: Group[];
  rec: Group[];
}

/** Reliability groups of the first seed's run at each shown rate, raw and recalibrated. */
export function shown(d: CtrData): Shown[] {
  return SHOWN.map((w, i) => {
    const r = run(d, { r: d.rates.indexOf(w), s: 0 });
    return { w, color: SHOWN_COLORS[i], raw: groups(r, predictions(r, false)), rec: groups(r, predictions(r, true)) };
  });
}

/** Where a cluster's label goes: under the geometric centre of its lower nine groups. */
export const labelX = (g: Group[]): number => rx(10 ** mean(g.slice(0, -1).map((x) => Math.log10(x.predicted))));
const LABEL_Y = 0.0021;

export function reliabilityChart(sets: Shown[]): string {
  const parts: string[] = [];
  for (const t of [0.001, 0.003, 0.01, 0.03]) {
    parts.push(`<line class="ctrds-grid" x1="${RL}" x2="${W - RR}" y1="${f(ry(t))}" y2="${f(ry(t))}"/>`);
    parts.push(`<text class="ctrds-tick" x="${RL - 6}" y="${f(ry(t) + 4)}" text-anchor="end">${t}</text>`);
  }
  for (const t of [0.001, 0.01, 0.1, 1]) {
    parts.push(`<line class="ctrds-grid" x1="${f(rx(t))}" x2="${f(rx(t))}" y1="${RT}" y2="${RT + RPH}"/>`);
    const anchor = t === 1 ? "end" : t === 0.001 ? "start" : "middle";
    parts.push(`<text class="ctrds-tick" x="${f(rx(t))}" y="${RT + RPH + 20}" text-anchor="${anchor}">${t}</text>`);
  }
  parts.push(`<line class="ctrds-axisline" x1="${RL}" x2="${W - RR}" y1="${RT + RPH}" y2="${RT + RPH}"/>`);
  parts.push(`<line class="ctrds-axisline" x1="${RL}" x2="${RL}" y1="${RT}" y2="${RT + RPH}"/>`);
  // perfect calibration, y = x, inside the plotted square of both domains
  const d0 = Math.max(RX[0], RY[0]);
  const d1 = Math.min(RX[1], RY[1]);
  parts.push(`<line class="ctrds-diag" x1="${f(rx(10 ** d0))}" y1="${f(ry(10 ** d0))}" x2="${f(rx(10 ** d1))}" y2="${f(ry(10 ** d1))}"/>`);
  parts.push(`<text class="ctrds-axis" x="${RL + RPW / 2}" y="${RH - 6}" text-anchor="middle">mean predicted CTR in group</text>`);
  parts.push(`<text class="ctrds-axis" transform="translate(14 ${RT + RPH / 2}) rotate(-90)" text-anchor="middle">observed CTR</text>`);
  for (const s of sets) {
    // Raw and recalibrated groups share their impressions, so they share the observed CTR and its interval.
    const wh = s.raw.map((g) => `M${f(rx(g.predicted))} ${f(ry(g.lo))}V${f(ry(g.hi))}`).join("");
    parts.push(`<path class="ctrds-wh ctrds-${s.color}" d="${wh}"/>`);
    for (const g of s.raw) parts.push(`<circle class="ctrds-raw ctrds-${s.color}" cx="${f(rx(g.predicted))}" cy="${f(ry(g.observed))}" r="4.5"/>`);
    parts.push(`<text class="ctrds-label ctrds-${s.color}" x="${f(labelX(s.raw))}" y="${f(ry(LABEL_Y))}" text-anchor="middle">w = ${s.w}</text>`);
  }
  for (const s of sets) for (const g of s.rec) parts.push(`<circle class="ctrds-rec" cx="${f(rx(g.predicted))}" cy="${f(ry(g.observed))}" r="3.5"/>`);
  const top = (gs: Group[]) => gs[gs.length - 1];
  const label =
    `Reliability diagram of ${sets[0].raw.length} groups of impressions per run, for w = ${sets.map((s) => s.w).join(", ")}. ` +
    sets
      .map((s) => `At w = ${s.w} the top group's observed CTR is ${num(top(s.raw).observed * 100, 2)}%, its mean raw prediction ${num(top(s.raw).predicted * 100, 2)}% and its mean recalibrated prediction ${num(top(s.rec).predicted * 100, 2)}%.`)
      .join(" ");
  return `<svg class="ctrds-rel" viewBox="0 0 ${W} ${RH}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export interface RateRow {
  w: number;
  rows: number;
  rawNe: number;
  recNe: number;
  recNeMin: number;
  recNeMax: number;
  rawCal: number;
  recCal: number;
  auc: number;
}

/** Every rate's metrics, averaged over the fold-split seeds. */
export function rateRows(d: CtrData): RateRow[] {
  return d.rates.map((w, ri) => {
    const per = d.seeds.map((_, si) => {
      const r = run(d, { r: ri, s: si });
      return { rows: r.rows, raw: metrics(r, predictions(r, false)), rec: metrics(r, predictions(r, true)) };
    });
    const recNe = per.map((x) => x.rec.ne);
    return {
      w,
      rows: mean(per.map((x) => x.rows)),
      rawNe: mean(per.map((x) => x.raw.ne)),
      recNe: mean(recNe),
      recNeMin: Math.min(...recNe),
      recNeMax: Math.max(...recNe),
      rawCal: mean(per.map((x) => x.raw.cal)),
      recCal: mean(per.map((x) => x.rec.cal)),
      auc: mean(per.map((x) => x.rec.auc)),
    };
  });
}

export function table(rows: RateRow[]): string {
  const body = rows
    .map(
      (r) =>
        `<tr><th scope="row">${r.w}</th><td>${int(r.rows)}</td><td>${big(r.rawNe)}</td><td><strong>${num(r.recNe, 4)}</strong><span class="ctrds-range">${num(r.recNeMin, 4)}–${num(r.recNeMax, 4)}</span></td><td>${big(r.rawCal)}</td><td><strong>${big(r.recCal)}</strong></td><td>${num(r.auc, 3)}</td></tr>`,
    )
    .join("");
  return [
    `<div class="ctrds-scroll"><table class="ctrds-tab">`,
    `<thead><tr><th scope="col" rowspan="2">w</th><th scope="col" rowspan="2">rows per fold</th><th scope="colgroup" colspan="2">normalized entropy</th><th scope="colgroup" colspan="2">calibration</th><th scope="col" rowspan="2">AUC</th></tr>`,
    `<tr><th scope="col">raw p</th><th scope="col">q</th><th scope="col">raw p</th><th scope="col">q</th></tr></thead>`,
    `<tbody>${body}</tbody></table></div>`,
  ].join("");
}

const item = (cls: string, text: string) => `<span class="ctrds-item"><span class="ctrds-key ${cls}"></span><span>${text}</span></span>`;

export const LEGEND = `<p class="ctrds-legend">${SHOWN.map((w, i) => item(`ctrds-key-raw ctrds-${SHOWN_COLORS[i]}`, `raw p at w = ${w}`)).join(" ")} ${item("ctrds-key-rec", "recalibrated q, all three")} ${item("ctrds-key-diag", "perfect calibration")}</p>`;

export const CAPTION = `Logistic regression on one-hot contextual features and three historical affinity features of the Open Bandit Dataset sample (60,000 ZOZOTOWN impressions, 287 clicks), trained with 5-fold cross-validation; in each training fold every click is kept and each non-click is kept with probability w. Every number is computed at build time from the recorded out-of-fold predictions, stored as a histogram over logit(p) in bins of width 0.05; binning moves each normalized entropy and calibration by less than 0.04%, and each AUC by less than 0.004, from the exact values. Diagram: fold-split seed 0; each point is one of ten groups of impressions with neighbouring predictions, holding 1,031 to 12,376 impressions, with a 95% interval on its observed CTR. Table: means over the five seeds of ${int(FOLD_ROWS)}-row training folds, with the range of normalized entropy after recalibration (q) in small type; AUC is the same for p and q.`;

export function render(): string {
  const d = decode(data as RawData);
  return [
    `<figure class="ctrds">`,
    reliabilityChart(shown(d)),
    LEGEND,
    table(rateRows(d)),
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
