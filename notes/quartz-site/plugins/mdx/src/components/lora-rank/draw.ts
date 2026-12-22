// Markup for the static LoRA rank figure: both layers' update spectra, test
// accuracy at every rank, and a table of the per-rank numbers. Pure
// functions of the recorded data; render.ts calls them at build time.

import { esc, num } from "../../shared/format";
import { energySpread, loraParams, meanSpectrum, spread, type Data } from "./model";

/** The rank whose top singular directions the spectra highlight. */
export const SPECTRUM_RANK = 8;
/** LoRA ranks whose accuracy the accuracy chart labels. */
export const LABELLED = [4, 8];
export const NBARS = 64;

const pct = (v: number, d = 1) => `${num(v * 100, d)}%`;
const int = (n: number) => n.toLocaleString("en-US");
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// ---- singular-value spectrum of the full fine-tuning update, one panel per layer ----
const PW = 300;
const SL = 30;
const SR = 292;
const ST = 30;
const SH = 96;

export function spectrumChart(d: Data, layer: number, r = SPECTRUM_RANK): string {
  const L = d.layers[layer];
  const sp = meanSpectrum(d, layer, NBARS);
  const share = energySpread(d, layer, r).mean;
  const bw = (SR - SL) / NBARS;
  const yOf = (v: number) => ST + SH - v * SH;
  const out = [
    `<svg class="lr-chart lr-spec" viewBox="0 0 ${PW} 160" role="img" aria-label="${esc(`Singular values of the full fine-tuning update to ${L.name.toLowerCase()}, relative to the largest; the first ${r} hold ${pct(share, 0)} of its squared Frobenius norm`)}">`,
    `<text class="lr-label" x="${SL}" y="12">${esc(L.name)}, ${L.shape[0]}×${L.shape[1]}</text>`,
    `<text class="lr-note" x="${SR}" y="12" text-anchor="end">top ${r}: ${pct(share, 0)} of ‖ΔW‖²</text>`,
  ];
  for (const v of [0, 0.5, 1]) {
    out.push(`<line class="lr-grid" x1="${SL}" x2="${SR}" y1="${yOf(v)}" y2="${yOf(v)}"/>`);
    out.push(`<text class="lr-tick" x="${SL - 4}" y="${yOf(v) + 4}" text-anchor="end">${v}</text>`);
  }
  sp.forEach((v, i) => {
    const x = SL + i * bw + 0.4;
    const cls = i < r ? "lr-bar lr-top" : "lr-bar";
    out.push(`<rect class="${cls}" x="${x.toFixed(1)}" y="${yOf(v).toFixed(1)}" width="${(bw - 0.8).toFixed(1)}" height="${(v * SH).toFixed(1)}"><title>σ${i + 1}/σ₁ = ${num(v, 2)}</title></rect>`);
  });
  for (const i of [1, 8, 16, 32, 64]) {
    out.push(`<text class="lr-tick" x="${(SL + (i - 0.5) * bw).toFixed(1)}" y="${ST + SH + 16}" text-anchor="middle">${i}</text>`);
  }
  out.push(`<text class="lr-tick" x="${SR}" y="${ST + SH + 32}" text-anchor="end">index i of σᵢ / σ₁</text>`);
  out.push("</svg>");
  return out.join("");
}

// ---- test accuracy against rank ----------------------------------------------------
interface AccGeom {
  cls: string;
  W: number;
  AL: number;
  AR: number;
  AT: number;
  AH: number;
  titleX: number;
}
// Two drawings of the same chart: the wide one for the page, a narrower and
// taller one that CSS shows on a phone so its type stays readable.
const WIDE: AccGeom = { cls: "lr-acc-wide", W: 560, AL: 40, AR: 552, AT: 22, AH: 150, titleX: 40 };
const NARROW: AccGeom = { cls: "lr-acc-narrow", W: 360, AL: 38, AR: 354, AT: 34, AH: 190, titleX: 2 };

export function accuracyChart(d: Data, labelled = LABELLED): string {
  return accuracySvg(d, labelled, WIDE) + accuracySvg(d, labelled, NARROW) + accuracyKey();
}

function accuracySvg(d: Data, labelled: number[], g: AccGeom): string {
  const { W, AL, AR, AT, AH } = g;
  const cats = ["head", ...d.ranks.map(String), "full"];
  const n = cats.length;
  const xOf = (j: number) => AL + ((j + 0.5) / n) * (AR - AL);
  const all = [...d.acc.head, ...d.acc.full, ...d.acc.lora.flat(), ...d.acc.trunc.flat()];
  const lo = Math.floor(Math.min(...all) * 10) / 10; // 10-point grid
  const hi = Math.ceil(Math.max(...all) * 10) / 10;
  const yOf = (a: number) => AT + AH - ((a - lo) / (hi - lo)) * AH;
  const out = [
    `<svg class="lr-chart lr-acc ${g.cls}" viewBox="0 0 ${W} ${AT + AH + 37}" role="img" aria-label="Task B test accuracy for head-only training, LoRA at each rank, the full update cut to each rank, and full fine-tuning">`,
    `<text class="lr-label" x="${g.titleX}" y="12">test accuracy by rank r (mean of ${d.acc.full.length} seeds; bars: range)</text>`,
  ];
  for (let i = 0; lo + i * 0.1 <= hi + 1e-9; i++) {
    const a = lo + i * 0.1;
    out.push(`<line class="lr-grid" x1="${AL}" x2="${AR}" y1="${yOf(a).toFixed(1)}" y2="${yOf(a).toFixed(1)}"/>`);
    out.push(`<text class="lr-tick" x="${AL - 5}" y="${(yOf(a) + 4).toFixed(1)}" text-anchor="end">${Math.round(a * 100)}%</text>`);
  }
  cats.forEach((c, j) => {
    out.push(`<text class="lr-tick" x="${xOf(j).toFixed(1)}" y="${AT + AH + 16}" text-anchor="middle">${c}</text>`);
  });
  out.push(`<text class="lr-tick" x="${AR}" y="${AT + AH + 32}" text-anchor="end">rank r</text>`);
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
  // value labels on the LoRA points the text discusses, below their range bars
  for (const r of labelled) {
    const k = d.ranks.indexOf(r);
    if (k < 0) continue;
    const xs = d.acc.lora[k];
    out.push(`<text class="lr-val" data-rank="${r}" x="${(xOf(k + 1) - 5).toFixed(1)}" y="${(yOf(Math.min(...xs)) + 14).toFixed(1)}" text-anchor="middle">${pct(mean(xs))}</text>`);
  }
  out.push(`<text class="lr-val lr-val-full" x="${AL + 4}" y="${(yOf(full) - 5).toFixed(1)}">full ${pct(full)}</text>`);
  out.push(`<text class="lr-val lr-val-head" x="${AR}" y="${(yOf(head) + 13).toFixed(1)}" text-anchor="end">head only ${pct(head)}</text>`);
  out.push("</svg>");
  return out.join("");
}

function accuracyKey(): string {
  const out: string[] = [];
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

// ---- one row per rank ----------------------------------------------------------------
export function rankTable(d: Data): string {
  const rows = d.ranks.map((r, k) => {
    const p = loraParams(d, r);
    const cells = [
      `<th scope="row">${r}</th>`,
      `<td>${int(p)} <span class="lr-sub">(${pct(p / d.params.full)})</span></td>`,
      `<td>${pct(spread(d.acc.lora[k]).mean)}</td>`,
      `<td>${pct(spread(d.acc.trunc[k]).mean)}</td>`,
      ...d.layers.map((_, l) => `<td>${pct(energySpread(d, l, r).mean, 0)}</td>`),
    ];
    return `<tr>${cells.join("")}</tr>`;
  });
  return [
    `<table class="lr-table">`,
    `<thead><tr><th scope="col">r</th><th scope="col">trainable</th><th scope="col">LoRA</th><th scope="col">cut to r</th>`,
    ...d.layers.map((_, l) => `<th scope="col">top-r share, L${l + 1}</th>`),
    `</tr></thead>`,
    `<tbody>${rows.join("")}</tbody>`,
    `</table>`,
  ].join("");
}
