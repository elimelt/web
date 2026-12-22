// The outlier figure, static. At build time it quantizes one real T5 layer
// under seven schemes and redoes the multiply. A strip shows each input
// channel's largest magnitude, with the band per-tensor INT8 rounds to zero
// and the channels LLM.int8() keeps in floating point; a table gives every
// token's output error under every scheme.

import { esc, num } from "../../shared/format";
import data from "../../../../../../content/ml/serving-systems/quantization/outlier-layer.json";
import { loadLayer, quantize, type Layer, type LayerData, type Result, type Settings } from "./model";

export interface Scheme {
  name: string;
  detail: string;
  set: Settings;
}

export const THRESHOLD = 6;

export const SCHEMES: Scheme[] = [
  { name: "Per-tensor", detail: "INT8", set: { method: "tensor", bits: 8, alpha: 0.5, threshold: THRESHOLD } },
  { name: "Per-tensor", detail: "INT4", set: { method: "tensor", bits: 4, alpha: 0.5, threshold: THRESHOLD } },
  { name: "Per-token", detail: "INT8", set: { method: "token", bits: 8, alpha: 0.5, threshold: THRESHOLD } },
  { name: "SmoothQuant", detail: "INT8, α 0.5", set: { method: "smooth", bits: 8, alpha: 0.5, threshold: THRESHOLD } },
  { name: "SmoothQuant", detail: "INT8, α 0.9", set: { method: "smooth", bits: 8, alpha: 0.9, threshold: THRESHOLD } },
  { name: "LLM.int8()", detail: `threshold ${THRESHOLD}`, set: { method: "int8", bits: 8, alpha: 0.5, threshold: THRESHOLD } },
  { name: "FP8", detail: "E4M3", set: { method: "fp8", bits: 8, alpha: 0.5, threshold: THRESHOLD } },
];

/** Relative error as a percentage: one decimal below 10%, whole numbers above, not capped at 100%. */
export const pct = (v: number): string => (v < 0.0005 ? "<0.1%" : `${num(v * 100, v < 0.1 ? 1 : 0)}%`);

// ---- the per-channel strip ---------------------------------------------------------
const W0 = 640;
const LEFT = 44;
const RIGHT = 634;
const TOP = 22;
const PH = 104;
const LOG_MIN = -4;
const LOG_MAX = 5;

function yOf(v: number): number {
  const l = Math.min(LOG_MAX, Math.max(LOG_MIN, Math.log10(Math.max(v, 10 ** LOG_MIN))));
  return TOP + PH - ((l - LOG_MIN) / (LOG_MAX - LOG_MIN)) * PH;
}

const sup = (e: number): string => {
  const map: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵" };
  return String(e).split("").map((c) => map[c] ?? c).join("");
};

/** Largest |x| over the tokens, per input channel. */
export function channelMax(L: Layer): Float64Array {
  const out = new Float64Array(L.N);
  for (let j = 0; j < L.N; j++) for (let t = 0; t < L.T; t++) out[j] = Math.max(out[j], Math.abs(L.X[t * L.N + j]));
  return out;
}

export function strip(L: Layer, perTensor: Result, kept: number): string {
  const xmax = channelMax(L);
  const base = TOP + PH;
  const out: string[] = [
    `<svg class="ol-strip" viewBox="0 0 ${W0} 162" role="img" aria-label="${esc(`Largest input magnitude in each of the ${L.N} input channels, log scale. Per-tensor INT8 has a step of ${num(perTensor.step, 1)}, so inputs below ${num(perTensor.step / 2, 1)} round to zero. ${kept} channels reach the LLM.int8() threshold of ${THRESHOLD}.`)}">`,
  ];
  for (const e of [-2, 0, 2, 4]) {
    const y = yOf(10 ** e).toFixed(1);
    out.push(`<line class="ol-grid" x1="${LEFT}" x2="${RIGHT}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="ol-tick" x="${LEFT - 5}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end">${e === 0 ? "1" : `10${sup(e)}`}</text>`);
  }
  out.push(`<text class="ol-label" x="${LEFT}" y="${TOP - 8}">largest |x| per input channel over the ${L.T} tokens</text>`);
  const zy = yOf(perTensor.step / 2);
  out.push(`<rect class="ol-zero" x="${LEFT}" y="${zy.toFixed(1)}" width="${RIGHT - LEFT}" height="${(base - zy).toFixed(1)}"/>`);
  out.push(`<text class="ol-zero-label" x="${RIGHT - 4}" y="${(base - 5).toFixed(1)}" text-anchor="end">per-tensor INT8 rounds these to 0</text>`);
  let low = "";
  let high = "";
  for (let j = 0; j < L.N; j++) {
    const x = (LEFT + ((j + 0.5) / L.N) * (RIGHT - LEFT)).toFixed(2);
    const seg = `M${x} ${base}V${yOf(xmax[j]).toFixed(1)}`;
    if (xmax[j] >= THRESHOLD) high += seg;
    else low += seg;
  }
  out.push(`<path class="ol-bar-x" d="${low}"/><path class="ol-bar-float" d="${high}"/>`);
  const ty = yOf(THRESHOLD).toFixed(1);
  out.push(`<line class="ol-thr" x1="${LEFT}" x2="${RIGHT}" y1="${ty}" y2="${ty}"/>`);
  out.push(`<text class="ol-thr-label" x="${LEFT + 4}" y="${(+ty - 4).toFixed(1)}">LLM.int8() threshold ${THRESHOLD}: ${kept} channels in floating point</text>`);
  out.push(`<text class="ol-tick" x="${LEFT}" y="158">channel 0</text>`);
  out.push(`<text class="ol-tick" x="${RIGHT}" y="158" text-anchor="end">${L.N - 1}</text>`);
  out.push("</svg>");
  return out.join("");
}

// ---- the error table ------------------------------------------------------------------
const cell = (e: number) => `<td style="--e:${Math.min(1, e).toFixed(3)}">${pct(e)}</td>`;

export function table(L: Layer, results: Result[]): string {
  const head = SCHEMES.map((s) => `<th scope="col">${esc(s.name)}<span>${esc(s.detail)}</span></th>`).join("");
  const rows = L.tokens.map((tok, t) => {
    const shown = tok.trim() === "" ? "␣" : tok.trim();
    return `<tr><th scope="row"><code>${esc(shown)}</code></th>${results.map((r) => cell(r.tokenErr[t])).join("")}</tr>`;
  });
  const all = `<tr class="ol-all"><th scope="row">all ${L.T} tokens</th>${results.map((r) => cell(r.relErr)).join("")}</tr>`;
  return `<table class="ol-table"><thead><tr><th scope="col">Token</th>${head}</tr></thead><tbody>${rows.join("")}${all}</tbody></table>`;
}

export interface Props {
  [key: string]: unknown;
}

export function render(_props: Props = {}): string {
  const L = loadLayer(data as LayerData);
  const results = SCHEMES.map((s) => quantize(L, s.set));
  const kept = results[SCHEMES.findIndex((s) => s.set.method === "int8")].floatCols;
  return [
    `<figure class="ol">`,
    strip(L, results[0], kept),
    `<p class="ol-sub">Output error per token</p>`,
    `<div class="ol-scroll">${table(L, results)}</div>`,
    `<figcaption>Real inputs reaching the feed-forward output projection (<code>wo</code>) of encoder layer 8 in Google's T5 v1.1 base, LM-adapted, for the first ${L.T} tokens of a Go blog post, times ${L.C} of the layer's 768 output columns. The build quantizes both matrices under each scheme and redoes the multiply; error is the norm of a token's output error relative to its exact output. Weights always get one scale per output column; the schemes differ in how the inputs are scaled.</figcaption>`,
    `</figure>`,
  ].join("");
}
