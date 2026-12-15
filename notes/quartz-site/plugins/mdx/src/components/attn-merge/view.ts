// Markup for the online-softmax figure, shared by render.ts (build) and
// client.ts (browser), so both draw the same thing from the same state.

import { esc, num } from "../../shared/format";
import { TAU, splitKV, stream, type Row, type Step } from "./model";

export type Mode = "stream" | "fa4" | "split";
export const BLOCKS = [16, 32, 64];
export const SPLITS = [1, 2, 4, 8, 16];

export interface ViewState {
  mode: Mode;
  rowKey: string;
  block: number;
  step: number;
  splits: number;
}

const W = 640;
const H = 236;
const L = 52;
const R = 10;
const T = 26;
const B = 44;

function sci(x: number): string {
  if (x === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(x)));
  const m = x / 10 ** e;
  return `${m.toFixed(1)} × 10<sup>${e < 0 ? "−" : ""}${Math.abs(e)}</sup>`;
}

function scales(row: Row) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of row.logits) {
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  lo = Math.floor(lo / 5) * 5;
  hi = Math.ceil(hi / 5) * 5;
  const x = (j: number) => L + (j * (W - L - R)) / row.keys;
  const y = (s: number) => T + ((hi - s) * (H - T - B)) / (hi - lo);
  return { lo, hi, x, y, bw: (W - L - R) / row.keys };
}

function axes(row: Row, sc: ReturnType<typeof scales>): string {
  const out: string[] = [];
  for (let v = sc.lo; v <= sc.hi; v += 10) {
    out.push(`<line class="am-grid" x1="${L}" x2="${W - R}" y1="${sc.y(v)}" y2="${sc.y(v)}"/>`);
    out.push(`<text class="am-tick" x="${L - 6}" y="${sc.y(v) + 4}" text-anchor="end">${num(v, 0)}</text>`);
  }
  for (let j = 0; j <= row.keys; j += 64) {
    out.push(`<text class="am-tick" x="${sc.x(j)}" y="${H - B + 20}" text-anchor="middle">${j}</text>`);
  }
  out.push(`<text class="am-axis" x="${(L + W - R) / 2}" y="${H - 3}" text-anchor="middle">key position</text>`);
  out.push(`<text class="am-axis" x="4" y="3" dominant-baseline="hanging">logit</text>`);
  return out.join("");
}

function bars(row: Row, sc: ReturnType<typeof scales>, cls: (j: number) => string): string {
  const base = sc.y(sc.lo);
  return row.logits
    .map((s, j) => `<rect class="${cls(j)}" x="${(sc.x(j) + 0.15).toFixed(2)}" y="${sc.y(s).toFixed(2)}" width="${Math.max(0.6, sc.bw - 0.3).toFixed(2)}" height="${Math.max(0.5, base - sc.y(s)).toFixed(2)}"/>`)
    .join("");
}

/** The logits chart for the streaming modes at the selected step. */
export function streamChart(row: Row, steps: Step[], st: ViewState): string {
  const sc = scales(row);
  const cur = steps[st.step];
  const parts = [axes(row, sc)];
  parts.push(bars(row, sc, (j) => (j >= cur.lo && j < cur.hi ? "am-bar am-cur" : j < cur.lo ? "am-bar am-done" : "am-bar am-todo")));
  for (let lo = st.block; lo < row.keys; lo += st.block) {
    parts.push(`<line class="am-blk" x1="${sc.x(lo)}" x2="${sc.x(lo)}" y1="${T}" y2="${H - B}"/>`);
  }
  // The reference point m used for each processed block, as a step line.
  let d = "";
  for (const s of steps.slice(0, st.step + 1)) {
    const y = sc.y(s.m).toFixed(2);
    d += `${d ? "L" : "M"}${sc.x(s.lo).toFixed(2)},${y}L${sc.x(s.hi).toFixed(2)},${y}`;
  }
  parts.push(`<path class="am-m" d="${d}"/>`);
  if (st.mode === "fa4") {
    let t = "";
    for (const s of steps.slice(0, st.step + 1)) {
      const y = sc.y(s.trueMax).toFixed(2);
      t += `${t ? "L" : "M"}${sc.x(s.lo).toFixed(2)},${y}L${sc.x(s.hi).toFixed(2)},${y}`;
    }
    parts.push(`<path class="am-true" d="${t}"/>`);
  }
  return `<svg class="am-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Attention logits of one query against ${row.keys} keys, with the running maximum">${parts.join("")}</svg>`;
}

/** The logits chart for split-KV: chunk bands and each chunk's own max. */
export function splitChart(row: Row, st: ViewState): string {
  const sc = scales(row);
  const sp = splitKV(row, st.splits);
  const parts = [axes(row, sc)];
  sp.chunks.forEach((c, i) => {
    parts.push(`<rect class="am-band${i % 2 ? " am-band-alt" : ""}" x="${sc.x(c.lo)}" y="${T}" width="${sc.x(c.hi) - sc.x(c.lo)}" height="${H - T - B}"/>`);
  });
  parts.push(bars(row, sc, () => "am-bar am-done"));
  for (const c of sp.chunks) {
    parts.push(`<line class="am-cmax" x1="${sc.x(c.lo)}" x2="${sc.x(c.hi)}" y1="${sc.y(c.m)}" y2="${sc.y(c.m)}"/>`);
  }
  return `<svg class="am-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Attention logits split into ${sp.chunks.length} chunks, each with its own maximum">${parts.join("")}</svg>`;
}

/** The 64-dimensional output so far (bars) against the final exact output (ticks). */
export function outputStrip(row: Row, out: number[], label: string): string {
  const w = W;
  const h = 78;
  const lim = Math.max(...row.ref.map(Math.abs), ...out.map(Math.abs)) || 1;
  const cw = (w - L - R) / row.dh;
  const mid = h / 2;
  const y = (v: number) => mid - (v / lim) * (mid - 6);
  const parts: string[] = [`<line class="am-grid" x1="${L}" x2="${w - R}" y1="${mid}" y2="${mid}"/>`];
  out.forEach((v, c) => {
    const x = L + c * cw;
    parts.push(`<rect class="am-out" x="${(x + 1).toFixed(2)}" y="${Math.min(mid, y(v)).toFixed(2)}" width="${(cw - 2).toFixed(2)}" height="${Math.abs(y(v) - mid).toFixed(2)}"/>`);
    parts.push(`<line class="am-ref" x1="${(x + 0.5).toFixed(2)}" x2="${(x + cw - 0.5).toFixed(2)}" y1="${y(row.ref[c]).toFixed(2)}" y2="${y(row.ref[c]).toFixed(2)}"/>`);
  });
  parts.push(`<text class="am-axis" x="4" y="${mid + 4}">${esc(label)}</text>`);
  return `<svg class="am-strip" viewBox="0 0 ${w} ${h}" role="img" aria-label="The output vector so far and the final output">${parts.join("")}</svg>`;
}

export function streamReadout(row: Row, steps: Step[], st: ViewState): string {
  const s = steps[st.step];
  const n = steps.length;
  const done = steps.slice(1, st.step + 1);
  const rescales = done.filter((x) => x.rescaled).length;
  const skipped = done.filter((x) => x.skipped).length;
  let mLine: string;
  if (s.block === 0) mLine = `The first block sets the reference point m = ${num(s.m, 2)}.`;
  else if (s.rescaled) mLine = `The block max ${num(s.blockMax, 2)} exceeds m = ${num(s.mBefore, 2)}, so m moves to ${num(s.m, 2)} and the sum and output so far are multiplied by e<sup>${num(s.mBefore - s.m, 2)}</sup> = ${s.scale < 1e-3 ? sci(s.scale) : num(s.scale, 4)}.`;
  else if (s.skipped)
    mLine = `The block max ${num(s.blockMax, 2)} exceeds m = ${num(s.m, 2)} by ${num(s.blockMax - s.m, 2)}, less than τ = ${num(TAU, 2)}, so the rescale is skipped; this block's largest weight is e<sup>${num(s.blockMax - s.m, 2)}</sup> = ${num(Math.exp(s.blockMax - s.m), 1)} instead of 1.`;
  else mLine = `The block max ${num(s.blockMax, 2)} does not exceed m = ${num(s.m, 2)}, so nothing is rescaled.`;
  const tally = st.mode === "fa4" ? `${rescales} rescale${rescales === 1 ? "" : "s"} done, ${skipped} skipped` : `${rescales} rescale${rescales === 1 ? "" : "s"} so far`;
  return [
    `<p><b>Block ${s.block + 1} of ${n}</b>, keys ${s.lo} to ${s.hi - 1}. ${mLine}</p>`,
    `<p>Sum l = ${num(s.l, 3)}. The output so far equals exact attention over keys 0 to ${s.hi - 1} (relative difference ${sci(s.err)}). ${tally}.</p>`,
  ].join("");
}

export function splitReadout(row: Row, st: ViewState): string {
  const sp = splitKV(row, st.splits);
  const rows = sp.chunks
    .map((c, i) => `<tr><td>${i + 1}</td><td>${c.lo} to ${c.hi - 1}</td><td>${num(c.m, 2)}</td><td>${num(c.m + Math.log(c.l), 2)}</td><td>${(100 * sp.share[i]).toFixed(1)}%</td></tr>`)
    .join("");
  return [
    `<table class="am-table"><thead><tr><th>Chunk</th><th>Keys</th><th>max m<sub>i</sub></th><th>lse<sub>i</sub></th><th>Weight</th></tr></thead><tbody>${rows}</tbody></table>`,
    `<p>Each chunk is reduced independently to (output, m<sub>i</sub>, l<sub>i</sub>); the merge rescales each by e<sup>m<sub>i</sub> − m</sup> and divides by the merged sum. Merged output against exact attention over all ${row.keys} keys: relative difference ${sci(sp.err)}.</p>`,
  ].join("");
}

export interface Rendered {
  chart: string;
  strip: string;
  readout: string;
}

export function draw(row: Row, st: ViewState): Rendered {
  if (st.mode === "split") {
    const sp = splitKV(row, st.splits);
    return { chart: splitChart(row, st), strip: outputStrip(row, sp.merged, "merged"), readout: splitReadout(row, st) };
  }
  const steps = stream(row, st.block, st.mode === "fa4" ? TAU : null);
  const step = Math.min(st.step, steps.length - 1);
  const s = { ...st, step };
  return { chart: streamChart(row, steps, s), strip: outputStrip(row, steps[step].out, "output"), readout: streamReadout(row, steps, s) };
}

export const rowLabel = (row: Row) => `layer ${row.layer + 1}, head ${row.head + 1}`;
