// Markup for the LoRA rank figure, shared by the build (render.ts) and the
// browser (client.ts). Pure functions of the data and the settings.

import { esc, num } from "../../shared/format";
import { meanSpectrum, state, type Data, type Spread } from "./model";

export interface Settings {
  layer: number; // index into data.layers
  k: number; // index into data.ranks
}

export const DEFAULTS: Settings = { layer: 0, k: 2 };

const pct = (v: number, d = 1) => `${num(v * 100, d)}%`;
const int = (n: number) => n.toLocaleString("en-US");
const range = (s: Spread) => `${num(s.min * 100, 1)} to ${num(s.max * 100, 1)}`;

export function controls(d: Data, set: Settings): string {
  const btn = (i: number) => {
    const L = d.layers[i];
    return `<button type="button" name="layer" value="${i}" aria-pressed="${set.layer === i}" disabled>${esc(L.name)}, ${L.shape[0]}×${L.shape[1]}</button>`;
  };
  const r = d.ranks[set.k];
  return [
    `<div class="lr-controls">`,
    `<label class="lr-slider"><span class="lr-slabel">LoRA rank r <output name="r-out">${r}</output></span>`,
    `<input type="range" name="k" min="0" max="${d.ranks.length - 1}" step="1" value="${set.k}" aria-valuetext="rank ${r}" disabled></label>`,
    `<div class="lr-group" role="group" aria-label="Layer whose update spectrum is shown">${d.layers.map((_, i) => btn(i)).join("")}</div>`,
    `</div>`,
  ].join("");
}

export function readout(d: Data, set: Settings): string {
  const s = state(d, set.layer, set.k);
  const tile = (label: string, value: string, sub: string) =>
    `<div class="lr-tile"><span class="lr-tl">${label}</span><span class="lr-tv">${value}</span><span class="lr-ts">${sub}</span></div>`;
  return [
    tile("Trainable params", int(s.params), `${pct(s.params / s.full)} of ${int(s.full)}`),
    tile(`LoRA, rank ${s.r}`, pct(s.lora.mean), `seeds ${range(s.lora)}`),
    tile(`Full ΔW cut to ${s.r}`, pct(s.trunc.mean), `seeds ${range(s.trunc)}`),
    tile(`Top-${s.r} share of ΔW`, pct(s.energy.mean, 0), `‖·‖², layer ${set.layer + 1}`),
  ].join("");
}

// ---- singular-value spectrum of the full fine-tuning update ---------------------------
const W = 520;
const SL = 34;
const SR = 512;
const ST = 22;
const SH = 112;
export const NBARS = 64;

export function spectrumChart(d: Data, set: Settings): string {
  const L = d.layers[set.layer];
  const r = d.ranks[set.k];
  const sp = meanSpectrum(d, set.layer, NBARS);
  const bw = (SR - SL) / NBARS;
  const yOf = (v: number) => ST + SH - v * SH;
  const out = [
    `<svg class="lr-chart" viewBox="0 0 ${W} 172" role="img" aria-label="${esc(`Singular values of the full fine-tuning update to ${L.name.toLowerCase()}, relative to the largest; ${r === 1 ? "the first is highlighted" : `the first ${r} are highlighted`}`)}">`,
    `<text class="lr-label" x="${SL}" y="12">σᵢ / σ₁ of full fine-tuning's ΔW, ${esc(L.name.toLowerCase())} (first ${NBARS} of ${Math.min(...L.shape)})</text>`,
  ];
  for (const v of [0, 0.5, 1]) {
    out.push(`<line class="lr-grid" x1="${SL}" x2="${SR}" y1="${yOf(v)}" y2="${yOf(v)}"/>`);
    out.push(`<text class="lr-tick" x="${SL - 5}" y="${yOf(v) + 4}" text-anchor="end">${v}</text>`);
  }
  sp.forEach((v, i) => {
    const x = SL + i * bw + 0.6;
    const cls = i < r ? "lr-bar lr-top" : "lr-bar";
    out.push(`<rect class="${cls}" x="${x.toFixed(1)}" y="${yOf(v).toFixed(1)}" width="${(bw - 1.2).toFixed(1)}" height="${(v * SH).toFixed(1)}"><title>σ${i + 1}/σ₁ = ${num(v, 2)}</title></rect>`);
  });
  for (const i of [1, 8, 16, 32, 64]) {
    out.push(`<text class="lr-tick" x="${(SL + (i - 0.5) * bw).toFixed(1)}" y="${ST + SH + 16}" text-anchor="middle">${i}</text>`);
  }
  out.push(`<text class="lr-tick" x="${SR}" y="${ST + SH + 33}" text-anchor="end">index i</text>`);
  out.push("</svg>");
  return out.join("");
}

// ---- test accuracy against rank --------------------------------------------------------
const AL = 40;
const AR = 512;
const AT = 22;
const AH = 132;

export function accuracyChart(d: Data, set: Settings): string {
  const cats = ["head", ...d.ranks.map(String), "full"];
  const n = cats.length;
  const xOf = (j: number) => AL + ((j + 0.5) / n) * (AR - AL);
  const all = [...d.acc.head, ...d.acc.full, ...d.acc.lora.flat(), ...d.acc.trunc.flat()];
  const lo = Math.floor(Math.min(...all) * 10) / 10; // 10-point grid
  const hi = Math.ceil(Math.max(...all) * 10) / 10;
  const yOf = (a: number) => AT + AH - ((a - lo) / (hi - lo)) * AH;
  const out = [
    `<svg class="lr-chart" viewBox="0 0 ${W} 176" role="img" aria-label="Task B test accuracy for head-only training, LoRA at each rank, the full update truncated to each rank, and full fine-tuning">`,
    `<text class="lr-label" x="${AL}" y="12">test accuracy by rank r (mean of ${d.acc.full.length} seeds; bars: range)</text>`,
  ];
  for (let i = 0; lo + i * 0.1 <= hi + 1e-9; i++) {
    const a = lo + i * 0.1;
    out.push(`<line class="lr-grid" x1="${AL}" x2="${AR}" y1="${yOf(a).toFixed(1)}" y2="${yOf(a).toFixed(1)}"/>`);
    out.push(`<text class="lr-tick" x="${AL - 5}" y="${(yOf(a) + 4).toFixed(1)}" text-anchor="end">${Math.round(a * 100)}%</text>`);
  }
  const sel = set.k + 1;
  out.push(`<rect class="lr-sel" x="${(xOf(sel) - 14).toFixed(1)}" y="${AT}" width="28" height="${AH}"/>`);
  cats.forEach((c, j) => {
    out.push(`<text class="lr-tick${j === sel ? " lr-tick-on" : ""}" x="${xOf(j).toFixed(1)}" y="${AT + AH + 16}" text-anchor="middle">${c}</text>`);
  });
  // full fine-tuning and head-only as reference lines across the plot
  const full = mean(d.acc.full);
  const head = mean(d.acc.head);
  out.push(`<line class="lr-ref lr-full" x1="${AL}" x2="${AR}" y1="${yOf(full).toFixed(1)}" y2="${yOf(full).toFixed(1)}"/>`);
  out.push(`<line class="lr-ref lr-head" x1="${AL}" x2="${AR}" y1="${yOf(head).toFixed(1)}" y2="${yOf(head).toFixed(1)}"/>`);
  const series = (rows: number[][], cls: string, dx: number) => {
    const pts = rows.map((xs, i) => `${(xOf(i + 1) + dx).toFixed(1)},${yOf(mean(xs)).toFixed(1)}`);
    out.push(`<polyline class="lr-line ${cls}" points="${pts.join(" ")}"/>`);
    rows.forEach((xs, i) => {
      const x = xOf(i + 1) + dx;
      out.push(`<line class="lr-whisk ${cls}" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${yOf(Math.min(...xs)).toFixed(1)}" y2="${yOf(Math.max(...xs)).toFixed(1)}"/>`);
      out.push(`<circle class="lr-dot ${cls}" cx="${x.toFixed(1)}" cy="${yOf(mean(xs)).toFixed(1)}" r="3.4"/>`);
    });
  };
  series(d.acc.trunc, "lr-trunc", 5);
  series(d.acc.lora, "lr-lora", -5);
  for (const [j, xs, cls] of [[0, d.acc.head, "lr-head"], [n - 1, d.acc.full, "lr-full"]] as [number, number[], string][]) {
    const x = xOf(j);
    out.push(`<line class="lr-whisk ${cls}" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${yOf(Math.min(...xs)).toFixed(1)}" y2="${yOf(Math.max(...xs)).toFixed(1)}"/>`);
    out.push(`<circle class="lr-dot ${cls}" cx="${x.toFixed(1)}" cy="${yOf(mean(xs)).toFixed(1)}" r="3.4"/>`);
  }
  out.push("</svg>");
  out.push(
    `<ul class="lr-key">` +
      `<li><span class="lr-sw lr-sw-lora"></span><span>LoRA, trained at rank r</span></li>` +
      `<li><span class="lr-sw lr-sw-trunc"></span><span>full update cut to rank r</span></li>` +
      `<li><span class="lr-sw lr-sw-full"></span><span>full fine-tuning</span></li>` +
      `<li><span class="lr-sw lr-sw-head"></span><span>head only</span></li>` +
      `</ul>`,
  );
  return out.join("");
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
