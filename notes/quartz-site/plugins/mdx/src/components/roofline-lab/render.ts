// Markup for the roofline figure, a static figure in three presets. "levels"
// draws all four memory levels' roofs and every measured sweep point at once;
// "gemm" draws both GEMM implementations against the DRAM read roof, with a
// table of each batch size's bound and attained share; "h100" draws the model
// for a Llama 2 70B projection at every batch size and decode attention, with
// a table of the bound at a few batch sizes. Everything is computed at build
// time from model.ts.

import { esc, num } from "../../shared/format";
import {
  CPU,
  GEMM_K,
  GEMM_M,
  H100,
  H100_M,
  ISA_LABEL,
  LEVELS,
  LLAMA,
  decodeAttentionIntensity,
  gemmIntensity,
  gemmPoint,
  presetById,
  ridge,
  roof,
  type Isa,
  type Level,
  type Point,
  type Preset,
} from "./model";

export const W = 640;
export const H = 330;
const M = { left: 58, right: 36, top: 14, bottom: 46 };

interface Axes {
  x0: number; // log10 bounds
  x1: number;
  y0: number;
  y1: number;
  unit: string;
  scale: number; // GFLOP/s per displayed unit
}

const AXES: Record<"cpu" | "h100", Axes> = {
  cpu: { x0: Math.log10(1 / 8), x1: Math.log10(1024), y0: Math.log10(4), y1: Math.log10(3000), unit: "GFLOP/s", scale: 1 },
  h100: { x0: Math.log10(1 / 4), x1: Math.log10(8192), y0: Math.log10(300), y1: Math.log10(3e6), unit: "TFLOP/s", scale: 1e3 },
};

const plotW = W - M.left - M.right;
const plotH = H - M.top - M.bottom;
const sx = (a: Axes, i: number) => M.left + ((Math.log10(i) - a.x0) / (a.x1 - a.x0)) * plotW;
const sy = (a: Axes, g: number) => M.top + (1 - (Math.log10(Math.max(g, 1e-9)) - a.y0) / (a.y1 - a.y0)) * plotH;
const f1 = (v: number) => v.toFixed(1);

/** Intensity tick label: fractions below 1, integers above. */
export const intensityLabel = (i: number): string => (i >= 1 ? String(Math.round(i)) : `1/${Math.round(1 / i)}`);

/** A rate in the axis unit, with sensible precision. */
export function rate(gflops: number, a: Axes = AXES.cpu): string {
  const v = gflops / a.scale;
  return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
}

function frame(a: Axes): string[] {
  const out: string[] = [];
  for (let e = Math.ceil(a.y0); e <= Math.floor(a.y1); e++) {
    const y = f1(sy(a, 10 ** e));
    out.push(`<line class="rl-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="rl-tick" x="${M.left - 6}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${(10 ** e / a.scale).toLocaleString("en-US")}</text>`);
  }
  for (let e = Math.ceil(a.x0 / Math.log10(4)); e * Math.log10(4) <= a.x1 + 1e-9; e++) {
    const i = 4 ** e;
    const x = f1(sx(a, i));
    out.push(`<line class="rl-grid" x1="${x}" x2="${x}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    out.push(`<text class="rl-tick" x="${x}" y="${H - M.bottom + 17}" text-anchor="middle">${intensityLabel(i)}</text>`);
  }
  out.push(`<text class="rl-axis" x="${(M.left + W - M.right) / 2}" y="${H - 6}" text-anchor="middle">operational intensity (FLOP/byte)</text>`);
  const ym = (M.top + H - M.bottom) / 2;
  out.push(`<text class="rl-axis" x="13" y="${ym}" text-anchor="middle" transform="rotate(-90 13 ${ym})">${a.unit}</text>`);
  return out;
}

/** The roofline min(peak, bw·i) across the whole x range, as one path. */
function roofPath(a: Axes, peak: number, bw: number, cls: string): string {
  const i0 = 10 ** a.x0;
  const i1 = 10 ** a.x1;
  const r = Math.min(Math.max(ridge(peak, bw), i0), i1);
  const pts = [
    [i0, roof(i0, peak, bw)],
    [r, roof(r, peak, bw)],
    [i1, roof(i1, peak, bw)],
  ];
  const d = pts.map(([i, g], k) => `${k ? "L" : "M"}${f1(sx(a, i))} ${f1(sy(a, g))}`).join("");
  return `<path class="${cls}" d="${d}"/>`;
}

/** A label along a bandwidth diagonal, placed at intensity `at` and rotated to the line's slope. */
function diagLabel(a: Axes, bw: number, at: number, text: string, cls: string): string {
  const x = sx(a, at);
  const y = sy(a, bw * at);
  const ang = (Math.atan2(sy(a, bw * at * 4) - y, sx(a, at * 4) - x) * 180) / Math.PI;
  return `<text class="${cls}" x="${f1(x)}" y="${f1(y - 5)}" transform="rotate(${ang.toFixed(1)} ${f1(x)} ${f1(y)})">${esc(text)}</text>`;
}

function flatLabel(a: Axes, g: number, text: string, cls: string): string {
  return `<text class="${cls}" x="${W - M.right - 4}" y="${f1(sy(a, g) - 5)}" text-anchor="end">${esc(text)}</text>`;
}

/** A dotted vertical at the ridge, from the axis to the roof's corner, labelled near the axis. */
function ridgeMark(a: Axes, peak: number, bw: number): string {
  const r = ridge(peak, bw);
  const x = f1(sx(a, r));
  return (
    `<line class="rl-ridge" x1="${x}" x2="${x}" y1="${f1(sy(a, peak))}" y2="${H - M.bottom}"/>` +
    `<text class="rl-label" x="${f1(sx(a, r) + 4)}" y="${H - M.bottom - 6}">ridge ${num(r, r < 100 ? 1 : 0)}</text>`
  );
}

/** Measured points with min-max whiskers; `dx` shifts a series sideways so series at equal intensities stay apart. */
function dots(a: Axes, pts: Point[], cls: string, dx = 0): string {
  const out = [`<g class="${cls}">`];
  for (const p of pts) {
    const x = f1(sx(a, p.intensity) + dx);
    out.push(`<line class="rl-whisker" x1="${x}" x2="${x}" y1="${f1(sy(a, p.min))}" y2="${f1(sy(a, p.max))}"/>`);
    out.push(`<circle cx="${x}" cy="${f1(sy(a, p.median))}" r="3.4"/>`);
  }
  out.push(`</g>`);
  return out.join("");
}

const svg = (label: string, body: string[]) =>
  `<svg viewBox="0 0 ${W} ${H}" class="rl-chart" role="img" aria-label="${esc(label)}">${body.join("")}</svg>`;

// ---------- levels ----------

export const LEVEL_CLASS: Record<Level, string> = { L1: "rl-c0", L2: "rl-c1", L3: "rl-c2", DRAM: "rl-c3" };

export function levelsChart(): string {
  const a = AXES.cpu;
  const peak = CPU.peaks.avx512.median;
  const out = frame(a);
  for (const isa of ["avx2", "scalar"] as Isa[]) {
    const g = CPU.peaks[isa].median;
    out.push(`<line class="rl-ceil" x1="${M.left}" x2="${W - M.right}" y1="${f1(sy(a, g))}" y2="${f1(sy(a, g))}"/>`);
    out.push(flatLabel(a, g, `${ISA_LABEL[isa]} ${rate(g)}`, "rl-label"));
  }
  LEVELS.forEach((lv) => out.push(roofPath(a, peak, CPU.bandwidth[lv], `rl-roof rl-lvroof ${LEVEL_CLASS[lv]}`)));
  out.push(flatLabel(a, peak, `${ISA_LABEL.avx512} ${rate(peak)}`, "rl-label rl-strong"));
  LEVELS.forEach((lv, k) => out.push(dots(a, CPU.sweep[lv], `rl-series ${LEVEL_CLASS[lv]}`, (k - 1.5) * 3.2)));
  const label =
    `Measured roofline of the four-core VM: AVX-512 FMA peak ${rate(peak)} GFLOP/s; ` +
    LEVELS.map((lv) => `${lv} ${rate(CPU.bandwidth[lv])} GB/s with the ridge at ${num(ridge(peak, CPU.bandwidth[lv]), 1)} FLOP/byte`).join(", ") +
    ". Each level's sweep points rise along its diagonal and level off under the peak.";
  return svg(label, out);
}

// ---------- gemm ----------

export interface GemmRow {
  M: number;
  intensity: number;
  bound: number;
  openblas?: Point;
  skinny?: Point;
}

export function gemmRows(): GemmRow[] {
  const peak = CPU.peaks.avx512.median;
  const bw = CPU.read.DRAM;
  return GEMM_M.map((m) => {
    const i = gemmIntensity(m, GEMM_K, GEMM_K, 4);
    return { M: m, intensity: i, bound: roof(i, peak, bw), openblas: gemmPoint("openblas", m), skinny: gemmPoint("skinny", m) };
  });
}

export function gemmChart(): string {
  const a = AXES.cpu;
  const peak = CPU.peaks.avx512.median;
  const bw = CPU.read.DRAM;
  const out = frame(a);
  out.push(ridgeMark(a, peak, bw));
  out.push(roofPath(a, peak, bw, "rl-roof"));
  out.push(flatLabel(a, peak, `${ISA_LABEL.avx512} ${rate(peak)}`, "rl-label rl-strong"));
  out.push(diagLabel(a, bw, 1.5, `DRAM reads ${rate(bw)} GB/s`, "rl-label rl-strong"));
  out.push(dots(a, CPU.gemm.openblas, "rl-series rl-c0"));
  out.push(dots(a, CPU.gemm.skinny, "rl-series rl-c1"));
  const first = CPU.gemm.openblas[0];
  const last = CPU.gemm.openblas[CPU.gemm.openblas.length - 1];
  out.push(`<text class="rl-label" x="${f1(sx(a, first.intensity))}" y="${f1(sy(a, first.median) + 20)}" text-anchor="middle">M = ${first.M}</text>`);
  out.push(`<text class="rl-label" x="${f1(sx(a, last.intensity))}" y="${f1(sy(a, last.median) + 18)}" text-anchor="middle">M = ${last.M}</text>`);
  const label =
    `Measured GEMM throughput against the DRAM read roofline (${rate(bw)} GB/s, ridge ${num(ridge(peak, bw), 1)} FLOP/byte), ` +
    `for M from ${GEMM_M[0]} to ${GEMM_M[GEMM_M.length - 1]}. The table below gives each value.`;
  return svg(label, out);
}

const share = (p: Point | undefined, bound: number) => (p ? `${rate(p.median)} <span class="rl-pct">${Math.round((p.median / bound) * 100)}%</span>` : "");

export function gemmTable(): string {
  const rows = gemmRows()
    .map(
      (r) =>
        `<tr><th scope="row">${r.M}</th><td>${num(r.intensity, r.intensity < 10 ? 2 : 0)}</td><td>${rate(r.bound)}</td><td>${share(r.openblas, r.bound)}</td><td>${share(r.skinny, r.bound)}</td></tr>`,
    )
    .join("");
  return `<table class="rl-table"><caption>GFLOP/s, with the share of the roof</caption><thead><tr><th scope="col">M</th><th scope="col">FLOP/byte</th><th scope="col">Roof</th><th scope="col">OpenBLAS</th><th scope="col">skinny.c</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ---------- h100 ----------

/** Batch sizes the H100 table lists. */
export const H100_ROWS = [1, 16, 64, 256, 1024, 4096];
const H100_LABELLED = [1, 16, 256, 4096];

export interface H100Row {
  M: number;
  intensity: number;
  bound: number;
  /** Lower bound on the projection's time, µs. */
  us: number;
}

export function h100Row(m: number): H100Row {
  const i = gemmIntensity(m, LLAMA.d, LLAMA.d, 2);
  const bound = roof(i, H100.peak, H100.bw);
  return { M: m, intensity: i, bound, us: ((2 * m * LLAMA.d * LLAMA.d) / (bound * 1e9)) * 1e6 };
}

export function h100Chart(): string {
  const a = AXES.h100;
  const out = frame(a);
  const att = decodeAttentionIntensity(LLAMA.group, 2);
  out.push(ridgeMark(a, H100.peak, H100.bw));
  out.push(roofPath(a, H100.peak, H100.bw, "rl-roof"));
  out.push(flatLabel(a, H100.peak, `BF16 tensor ${rate(H100.peak, a)} TFLOP/s`, "rl-label rl-strong"));
  out.push(diagLabel(a, H100.bw, 1, `HBM3 ${num(H100.bw / 1e3, 2)} TB/s`, "rl-label rl-strong"));
  const pts = H100_M.map(h100Row);
  out.push(`<g class="rl-series rl-c0">`);
  for (const p of pts) out.push(`<circle cx="${f1(sx(a, p.intensity))}" cy="${f1(sy(a, p.bound))}" r="3.4"/>`);
  out.push(`</g>`);
  for (const p of pts.filter((q) => H100_LABELLED.includes(q.M)))
    out.push(`<text class="rl-label" x="${f1(sx(a, p.intensity))}" y="${f1(sy(a, p.bound) + 18)}" text-anchor="middle">M = ${p.M}</text>`);
  const ax = f1(sx(a, att));
  const ay = f1(sy(a, roof(att, H100.peak, H100.bw)));
  out.push(`<g class="rl-series rl-c1"><rect x="${(+ax - 4).toFixed(1)}" y="${(+ay - 4).toFixed(1)}" width="8" height="8"/></g>`);
  out.push(`<text class="rl-label" x="${(+ax + 8).toFixed(1)}" y="${(+ay + 16).toFixed(1)}">decode attention</text>`);
  const label =
    `H100 roofline model: ${rate(H100.peak, a)} TFLOP/s and ${num(H100.bw / 1e3, 2)} TB/s, ridge ${num(ridge(H100.peak, H100.bw), 0)} FLOP/byte. ` +
    `A Llama 2 70B projection at M = ${H100_M[0]} to ${H100_M[H100_M.length - 1]} sits on the roof at intensity 8192M / (2M + 8192); decode attention stays at ${att} FLOP/byte.`;
  return svg(label, out);
}

export function h100Table(): string {
  const rows = H100_ROWS.map(h100Row)
    .map((r) => {
      const frac = r.bound / H100.peak;
      return `<tr><th scope="row">${r.M}</th><td>${num(r.intensity, r.intensity < 10 ? 2 : 0)}</td><td>${rate(r.bound, AXES.h100)} <span class="rl-pct">${num(frac * 100, frac < 0.1 ? 1 : 0)}%</span></td><td>${num(r.us, r.us < 10 ? 1 : 0)}</td></tr>`;
    })
    .join("");
  return `<table class="rl-table"><caption>Bound in TFLOP/s, with the share of peak, and the shortest possible time of one projection</caption><thead><tr><th scope="col">M</th><th scope="col">FLOP/byte</th><th scope="col">Bound</th><th scope="col">Time, µs</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ---------- figure ----------

export interface Props {
  preset?: unknown;
}

function legend(p: Preset): string {
  if (p.id === "gemm")
    return `<div class="rl-legend" aria-hidden="true"><span class="rl-key rl-key-c0">● OpenBLAS</span><span class="rl-key rl-key-c1">● skinny.c</span><span class="rl-key">— roof</span></div>`;
  if (p.id === "h100")
    return `<div class="rl-legend" aria-hidden="true"><span class="rl-key rl-key-c0">● projection GEMM, M = 1 to 4096</span><span class="rl-key rl-key-c1">■ decode attention</span><span class="rl-key">— roof (model)</span></div>`;
  const peak = CPU.peaks.avx512.median;
  const keys = LEVELS.map(
    (lv) => `<span class="rl-key rl-key-${LEVEL_CLASS[lv].slice(3)}">● ${lv} ${rate(CPU.bandwidth[lv])} GB/s, ridge ${num(ridge(peak, CPU.bandwidth[lv]), 1)}</span>`,
  ).join("");
  return `<div class="rl-legend" aria-hidden="true">${keys}<span class="rl-key">- - lower compute ceilings</span></div>`;
}

export function render(props: Props = {}): string {
  const p = presetById(props.preset);
  const chart = p.id === "levels" ? levelsChart() : p.id === "gemm" ? gemmChart() : h100Chart();
  const table = p.id === "gemm" ? gemmTable() : p.id === "h100" ? h100Table() : "";
  return `<figure class="rflab" data-preset="${p.id}">
${legend(p)}
<div class="rl-plot">${chart}</div>
${table ? `<div class="rl-scroll">${table}</div>` : ""}
<figcaption>${esc(p.caption)}</figcaption>
</figure>`;
}
