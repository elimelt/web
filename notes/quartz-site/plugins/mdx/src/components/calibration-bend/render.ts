// Markup for the calibration-bend figure. The build renders the raw model's
// predictions under the identity map, with every metric computed from the
// recorded histogram; the client redraws the same parts as the reader drags
// the control points or loads a preset.

import { esc, num } from "../../shared/format";
import data from "../../../../../../content/ml/recommender-systems/predicting-clicks-on-ads-at-facebook-experiments/results/figure-hist.json";
import {
  applyLogit,
  coarse,
  decreasing,
  identity,
  isotonic,
  logit,
  mapped,
  metrics,
  monotone,
  recalibration,
  toBins,
  XS,
  Z_MAX,
  Z_MIN,
  type Bins,
  type Curve,
  type RawHist,
} from "./model";

const HIST = (data as { hist: RawHist[] }).hist;
/** The recorded run for a downsampling rate (fold-split seed 0). */
export const binsFor = (w: number): Bins => toBins(HIST.find((h) => h.w === w && h.seed === 0)!);

export interface Preset {
  label: string;
  w: number;
  curve: () => Curve;
  data: string;
}

export const PRESETS: Record<string, Preset> = {
  raw: { label: "Raw model", w: 1, curve: identity, data: "trained on every row" },
  down: { label: "Downsampled, w = 0.1", w: 0.1, curve: identity, data: "trained with each non-click kept with probability w = 0.1" },
  recal: { label: "Recalibrated", w: 0.1, curve: () => recalibration(0.1), data: "trained with each non-click kept with probability w = 0.1" },
};

export interface State {
  preset: string;
  w: number;
  curve: Curve;
  iso: boolean;
}

export const initialState = (preset = "raw"): State => {
  const p = PRESETS[preset] ?? PRESETS.raw;
  return { preset: PRESETS[preset] ? preset : "raw", w: p.w, curve: p.curve(), iso: false };
};

// ---- Plot geometry: both axes in log-odds, labelled as probabilities.
export const W = 400;
export const H = 300;
const L = 46;
const R = 10;
const T = 10;
export const PH = 238;
const PW = W - L - R;
export const Y_MIN = -8;
export const Y_MAX = 3.5;
export const xOf = (z: number) => L + ((z - Z_MIN) / (Z_MAX - Z_MIN)) * PW;
export const yOf = (z: number) => T + PH - ((Math.min(Y_MAX, Math.max(Y_MIN, z)) - Y_MIN) / (Y_MAX - Y_MIN)) * PH;
export const zOfY = (y: number) => Y_MIN + ((T + PH - y) / PH) * (Y_MAX - Y_MIN);
const TICKS: [number, string][] = [
  [0.001, "0.001"],
  [0.01, "0.01"],
  [0.1, "0.1"],
  [0.5, "0.5"],
  [0.9, "0.9"],
];

const prob = (z: number): string => {
  const p = 1 / (1 + Math.exp(-z));
  return p < 0.01 ? p.toPrecision(2) : p < 0.995 ? p.toFixed(p < 0.1 ? 3 : 2) : p.toFixed(3);
};

export function handleText(c: Curve, j: number): string {
  return `p ${prob(c.xs[j])} maps to q ${prob(c.ys[j])}`;
}

export function plot(s: State, live: boolean): string {
  const b = binsFor(s.w);
  const parts: string[] = [];
  for (const [p, label] of TICKS) {
    const z = logit(p);
    parts.push(
      `<line class="cb-grid" x1="${xOf(z)}" x2="${xOf(z)}" y1="${T}" y2="${T + PH}"/>`,
      `<line class="cb-grid" x1="${L}" x2="${W - R}" y1="${yOf(z)}" y2="${yOf(z)}"/>`,
      `<text class="cb-tick" x="${xOf(z)}" y="${T + PH + 36}" text-anchor="middle">${label}</text>`,
      `<text class="cb-tick" x="${L - 5}" y="${yOf(z) + 4}" text-anchor="end">${label}</text>`,
    );
  }
  parts.push(
    `<rect class="cb-frame" x="${L}" y="${T}" width="${PW}" height="${PH}"/>`,
    `<line class="cb-diag" x1="${xOf(Z_MIN)}" y1="${yOf(Z_MIN)}" x2="${xOf(Y_MAX)}" y2="${yOf(Y_MAX)}"/>`,
    `<text class="cb-axis" x="${W - R}" y="${H - 3}" text-anchor="end">model's predicted CTR p</text>`,
    `<text class="cb-axis" x="${L + 4}" y="${T + 13}">reported q</text>`,
  );
  // impressions per quarter unit of log-odds, under the plot
  const strip = new Map<number, number>();
  b.z.forEach((z, j) => strip.set(Math.floor(z * 4), (strip.get(Math.floor(z * 4)) ?? 0) + b.n[j]));
  const most = Math.max(...strip.values());
  for (const [key, n] of strip) {
    const h = Math.max(0.6, (n / most) * 18);
    parts.push(`<rect class="cb-hist" x="${xOf(key / 4)}" y="${T + PH + 22 - h}" width="${(PW / (Z_MAX - Z_MIN)) / 4 - 0.4}" height="${h}"/>`);
  }
  // reliability dots: empirical CTR per half unit of the model's log-odds
  const groups = coarse(b);
  const nmax = Math.max(...groups.map((g) => g.n));
  for (const g of groups) {
    const r = 1.8 + 4.2 * Math.sqrt(g.n / nmax);
    const empty = g.k === 0;
    parts.push(
      `<circle class="cb-dot${empty ? " cb-empty" : ""}" cx="${xOf(g.z)}" cy="${empty ? T + PH - r : yOf(logit(g.k / g.n))}" r="${r.toFixed(2)}"><title>${g.k} clicks in ${g.n} impressions</title></circle>`,
    );
  }
  if (s.iso) {
    const iso = isotonic(b);
    const d = b.z.map((z, j) => `${j ? "L" : "M"}${xOf(z - 0.025).toFixed(1)} ${yOf(iso[j] > 0 ? logit(iso[j]) : Y_MIN).toFixed(1)}L${xOf(z + 0.025).toFixed(1)} ${yOf(iso[j] > 0 ? logit(iso[j]) : Y_MIN).toFixed(1)}`).join("");
    parts.push(`<path class="cb-iso" d="${d}"/>`);
  }
  // the map, segment by segment, red where it decreases
  for (let j = 0; j < s.curve.xs.length - 1; j++) {
    const a = j === 0 ? Z_MIN : s.curve.xs[j];
    const c = j === s.curve.xs.length - 2 ? Z_MAX : s.curve.xs[j + 1];
    const down = s.curve.ys[j + 1] < s.curve.ys[j];
    parts.push(`<line class="cb-map${down ? " cb-down" : ""}" x1="${xOf(a)}" y1="${yOf(applyLogit(s.curve, a))}" x2="${xOf(c)}" y2="${yOf(applyLogit(s.curve, c))}"/>`);
  }
  s.curve.xs.forEach((x, j) => {
    const attrs = live ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`;
    parts.push(
      `<g class="cb-handle" data-j="${j}" role="slider" ${attrs} aria-label="Control point ${j + 1} of ${XS.length}" aria-valuemin="${Y_MIN}" aria-valuemax="${Y_MAX}" aria-valuenow="${s.curve.ys[j].toFixed(2)}" aria-valuetext="${esc(handleText(s.curve, j))}"><circle class="cb-hit" cx="${xOf(x)}" cy="${yOf(s.curve.ys[j])}" r="13"/><circle class="cb-knob" cx="${xOf(x)}" cy="${yOf(s.curve.ys[j])}" r="5.5"/></g>`,
    );
  });
  return `<svg class="cb-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Map from the model's predicted click probability to the reported probability, over the recorded click rate per prediction bin">${parts.join("")}</svg>`;
}

const fmt = (m: { ne: number; cal: number; auc: number }, key: "ne" | "cal" | "auc") => (key === "cal" ? num(m.cal, m.cal < 10 ? 3 : 1) : num(m[key], 4));

export function table(s: State): string {
  const b = binsFor(s.w);
  const now = metrics(b, mapped(b, s.curve));
  const asIs = metrics(b, mapped(b, identity()));
  const iso = metrics(b, isotonic(b));
  const row = (label: string, key: "ne" | "cal" | "auc") =>
    `<tr><th scope="row">${label}</th><td class="cb-now">${fmt(now, key)}</td><td>${fmt(asIs, key)}</td><td>${fmt(iso, key)}</td></tr>`;
  return `<table class="cb-table"><thead><tr><th scope="col"></th><th scope="col">This map</th><th scope="col">q = p</th><th scope="col">Isotonic</th></tr></thead><tbody>${row("NE", "ne")}${row("Calibration", "cal")}${row("AUC", "auc")}</tbody></table>`;
}

export function verdict(s: State): string {
  const b = binsFor(s.w);
  const before = metrics(b, mapped(b, identity())).auc;
  const after = metrics(b, mapped(b, s.curve)).auc;
  if (monotone(s.curve)) {
    return after === before
      ? "The map never decreases, so it keeps the order of every pair of impressions and AUC is unchanged."
      : `The map is flat over some bins, which ties their impressions; AUC moves from ${num(before, 4)} to ${num(after, 4)}.`;
  }
  const spans = decreasing(s.curve).map((j) => `${prob(s.curve.xs[j])} to ${prob(s.curve.xs[j + 1])}`);
  return `The map decreases for p from ${spans.join(" and from ")}, which reverses the order of impressions there; AUC moves from ${num(before, 4)} to ${num(after, 4)}.`;
}

export function render(props: Record<string, unknown> = {}): string {
  const s = initialState(typeof props.preset === "string" ? props.preset : "raw");
  const presets = Object.entries(PRESETS)
    .map(([key, p]) => `<button type="button" name="preset" value="${key}" aria-pressed="${key === s.preset}" disabled>${esc(p.label)}</button>`)
    .join("");
  return `<figure class="calibration-bend" data-preset="${s.preset}">
<div class="cb-body">
<div class="cb-plot" data-part="plot">${plot(s, false)}</div>
<div class="cb-side">
<div class="cb-presets" role="group" aria-label="Presets">${presets}</div>
<p class="cb-data" data-part="data">Predictions of logistic regression ${esc(PRESETS[s.preset].data)}.</p>
<label class="cb-check"><input type="checkbox" name="iso" disabled> show the isotonic fit</label>
</div>
</div>
<div class="cb-readout" data-part="table">${table(s)}</div>
<p class="cb-verdict" data-part="verdict" aria-live="polite">${verdict(s)}</p>
<figcaption>Out-of-fold predictions for 60,000 Open Bandit impressions, 287 of them clicked, from the replication in the Facebook click-prediction note. Dots give the click rate in each half unit of predicted log-odds (hollow: no clicks), and the grey strip the number of impressions. Drag a control point, or focus it and use the arrow keys, to bend the map from p to q; metrics use each prediction's 0.05-wide log-odds bin.</figcaption>
</figure>`;
}
