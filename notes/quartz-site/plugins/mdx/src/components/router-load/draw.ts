// Markup for the router load figure, shared by the build (render.ts) and the
// browser (client.ts): two drop-rate grids (batch size across, capacity factor
// down; independent tokens and whole sequences), and a strip of sampled
// batches for the selected cell. Pure functions; the data are not imported
// here, so the browser bundle stays small.

import { esc, num } from "../../shared/format";
import { BATCHES, CFS, MODES, STRIP, capacity, dropped, type Grid, type Mode, type Traffic } from "./model";

export const TRAFFIC: [Traffic, string][] = [
  ["mixed", "all four texts"],
  ["prose", "Go blog prose"],
  ["code", "Go source code"],
  ["shakespeare", "Shakespeare"],
  ["math", "math notes"],
];

export const MODE_LABEL: Record<Mode, [string, string]> = {
  tokens: ["Independent tokens", "decode: one token from each of B requests"],
  sequences: ["Whole sequences", "prefill: B consecutive tokens of real text"],
};

/** The selected cell: which grid, which batch size (column) and capacity factor (row). */
export interface Cell {
  mode: Mode;
  b: number;
  c: number;
}

export const DEFAULT_CELL: Cell = { mode: "tokens", b: 2, c: 1 };

export const pct = (v: number): string => (v <= 0 ? "0%" : v < 0.001 ? "<0.1%" : `${num(v * 100, v < 0.1 ? 1 : 0)}%`);

/** Fill strength of a cell, 0 to 1: square root of the drop rate, full at 36%. */
export const shade = (v: number): number => Math.min(1, Math.sqrt(Math.max(0, v) / 0.36));

export function trafficSelect(t: Traffic): string {
  return `<select name="traffic" disabled>${TRAFFIC.map(([v, l]) => `<option value="${v}"${v === t ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
}

/**
 * One grid as a table of buttons. Only the selected cell is a tab stop once
 * the script runs (`live`); the arrow keys move between cells of both grids.
 */
export function gridTable(mode: Mode, g: Grid, sel: Cell, live: boolean): string {
  const [title, sub] = MODE_LABEL[mode];
  const head = BATCHES.map((B) => `<th scope="col">${B}</th>`).join("");
  const rows = CFS.map((c, i) => {
    const cells = BATCHES.map((B, j) => {
      const v = g[i][j];
      const on = sel.mode === mode && sel.b === j && sel.c === i;
      const tab = live ? ` tabindex="${on ? 0 : -1}"` : " disabled";
      return `<td><button type="button" class="rl-cell" data-mode="${mode}" data-b="${j}" data-c="${i}" aria-pressed="${on}"${tab} style="--s:${shade(v).toFixed(3)}" aria-label="${esc(`${title}, B = ${B}, c = ${num(c, 2)}: ${pct(v)} dropped`)}">${pct(v)}</button></td>`;
    }).join("");
    return `<tr><th scope="row">${num(c, 2)}</th>${cells}</tr>`;
  }).join("");
  return [
    `<div class="rl-grid" data-mode="${mode}">`,
    `<p class="rl-gtitle"><strong>${title}</strong> <span>${sub}</span></p>`,
    `<table><thead><tr><th scope="col" class="rl-corner"><abbr title="capacity factor c down, tokens per batch B across">c↓ B→</abbr></th>${head}</tr></thead><tbody>${rows}</tbody></table>`,
    `</div>`,
  ].join("");
}

export function grids(g: Record<Mode, Grid>, sel: Cell, live: boolean): string {
  return MODES.map((m) => gridTable(m, g[m], sel, live)).join("");
}

/** What the selected cell means, with the spread of the strip's batches. */
export function readout(N: number, sel: Cell, g: Record<Mode, Grid>, batches: Int32Array[]): string {
  const B = BATCHES[sel.b];
  const c = CFS[sel.c];
  const C = capacity(c, B, N);
  const v = g[sel.mode][sel.c][sel.b];
  const rates = batches.map((n) => dropped(n, C) / B).sort((a, b) => a - b);
  const mean =
    sel.mode === "tokens"
      ? `<strong>${pct(v)}</strong> of independent tokens dropped in expectation (exact)`
      : `<strong>${pct(v)}</strong> of tokens in whole-sequence batches dropped, the mean over 2,000 sampled batches`;
  return `B = ${B}, c = ${num(c, 2)}: each of the ${N} experts holds ⌈cB/N⌉ = ${C} tokens. ${mean}. The ${STRIP} batches below drop ${pct(rates[0])} to ${pct(rates[rates.length - 1])}.`;
}

const PW = 64;
const PH = 56;

/** One sampled batch: tokens per expert, the kept part and the overflow, with the capacity line. */
function panel(n: Int32Array, C: number, ymax: number): string {
  const N = n.length;
  const slot = (PW - 4) / N;
  const bw = Math.max(1, slot * 0.72);
  const y = (v: number) => PH - (v / ymax) * (PH - 2);
  let kept = "";
  let over = "";
  for (let i = 0; i < N; i++) {
    const x = (2 + i * slot + (slot - bw) / 2).toFixed(2);
    const k = Math.min(n[i], C);
    if (k > 0) kept += `M${x} ${y(k).toFixed(2)}h${bw.toFixed(2)}V${PH}h${(-bw).toFixed(2)}Z`;
    if (n[i] > C) over += `M${x} ${y(n[i]).toFixed(2)}h${bw.toFixed(2)}V${y(C).toFixed(2)}h${(-bw).toFixed(2)}Z`;
  }
  const yc = y(C).toFixed(2);
  return `<svg viewBox="0 0 ${PW} ${PH}" aria-hidden="true"><path class="rl-kept" d="${kept}"/><path class="rl-over" d="${over}"/><line class="rl-cap" x1="0" x2="${PW}" y1="${yc}" y2="${yc}"/><line class="rl-base" x1="0" x2="${PW}" y1="${PH}" y2="${PH}"/></svg>`;
}

/** The strip: every batch on one y scale, so their peaks compare against the same capacity line. */
export function stripHtml(batches: Int32Array[], B: number, c: number): string {
  const N = batches[0].length;
  const C = capacity(c, B, N);
  const ymax = Math.max(C, ...batches.map((n) => Math.max(...n))) * 1.05;
  const cells = batches
    .map((n, k) => {
      const d = dropped(n, C);
      return `<li>${panel(n, C, ymax)}<span${d ? "" : ` class="rl-none"`}>${pct(d / B)}</span><span class="rl-sr">Batch ${k + 1}: ${d} of ${B} tokens over capacity.</span></li>`;
    })
    .join("");
  return `<ol class="rl-strip" aria-label="${STRIP} sampled batches of ${B} tokens; bars are tokens per expert">${cells}</ol>`;
}

export const LEGEND = `<p class="rl-legend"><span class="rl-item"><span class="rl-key rl-key-kept"></span>processed</span> <span class="rl-item"><span class="rl-key rl-key-over"></span>over capacity, dropped</span> <span class="rl-item"><span class="rl-key rl-key-cap"></span>capacity ⌈cB/N⌉</span></p>`;
