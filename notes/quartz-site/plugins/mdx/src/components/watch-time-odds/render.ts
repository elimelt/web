// Markup for the watch-time odds figure. The build renders the opening logs
// with every number computed by the model, so the page shows the finished
// figure before the script runs; the client redraws the same parts from these
// functions after each edit.

import { esc, num } from "../../shared/format";
import { fit, IMPRESSIONS, opening, rank, stats, T_MAX, type Fit, type Impression } from "./model";

export const NAMES = ["Video A", "Video B"];
const COLORS = ["blue", "orange"];

// ---- Strip geometry: ten impressions per row, two rows per video.
export const COLS = 10;
export const W = 300;
const L = 34;
const COL_W = (W - L - 2) / COLS;
const CELL_W = 21;
const CELL_H = 16;
export const BAR = 58;
const ROW_H = 96;
const TOP = 12;
export const H = ROW_H * Math.ceil(IMPRESSIONS / COLS);

const colX = (i: number) => L + (i % COLS) * COL_W + (COL_W - CELL_W) / 2;
/** y of the bar baseline (top of the cell) for impression i. */
export const baseY = (i: number) => Math.floor(i / COLS) * ROW_H + TOP + BAR;
/** Watch time for a pointer at height y over impression i's column. */
export const timeAt = (i: number, y: number) => ((baseY(i) - y) / BAR) * T_MAX;

const secs = (t: number): string => (t === Infinity ? "∞" : num(t, 1));
const pct = (p: number): string => `${num(100 * p, 1)}%`;

export function describe(v: number, i: number, t: Impression): string {
  return `${NAMES[v]}, impression ${i + 1}: ${t === null ? "not clicked" : `clicked, watched ${t} s`}`;
}

export function strip(v: number, log: Impression[], live: boolean): string {
  const parts: string[] = [];
  for (let row = 0; row < Math.ceil(log.length / COLS); row++) {
    const base = row * ROW_H + TOP + BAR;
    for (const t of [200, 400, 600]) {
      const y = base - (t / T_MAX) * BAR;
      parts.push(
        `<line class="wto-grid" x1="${L - 3}" x2="${W - 2}" y1="${y}" y2="${y}"/>`,
        `<text class="wto-tick" x="${L - 6}" y="${y + 3.5}" text-anchor="end">${t === 600 ? "600 s" : t}</text>`,
      );
    }
    parts.push(`<line class="wto-base" x1="${L - 3}" x2="${W - 2}" y1="${base}" y2="${base}"/>`);
  }
  log.forEach((t, i) => {
    const x = colX(i);
    const base = baseY(i);
    const h = t === null ? 0 : (t / T_MAX) * BAR;
    const attrs = live ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`;
    parts.push(
      `<g class="wto-col${t === null ? "" : " wto-on"}" data-i="${i}" role="slider" ${attrs} aria-label="${esc(describe(v, i, t))}" aria-valuemin="0" aria-valuemax="${T_MAX}" aria-valuenow="${t ?? 0}" aria-valuetext="${t === null ? "not clicked" : `${t} seconds`}">`,
      `<rect class="wto-hit" x="${x - (COL_W - CELL_W) / 2}" y="${base - BAR - 8}" width="${COL_W}" height="${BAR + CELL_H + 10}"/>`,
      t === null ? "" : `<rect class="wto-bar" x="${x + 3}" y="${base - h}" width="${CELL_W - 6}" height="${h}"/>`,
      t === null ? "" : `<text class="wto-val" x="${x + CELL_W / 2}" y="${Math.max(base - h - 3, base - BAR + 2)}" text-anchor="middle">${t}</text>`,
      `<rect class="wto-cell" x="${x}" y="${base + 2}" width="${CELL_W}" height="${CELL_H}" rx="2.5"/>`,
      `</g>`,
    );
  });
  return `<svg class="wto-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(NAMES[v])} impressions">${parts.join("")}</svg>`;
}

export function summary(log: Impression[]): string {
  const s = stats(log);
  return `${s.k} of ${s.n} clicked`;
}

export function table(logs: Impression[][], f: Fit = fit(logs)): string {
  const rows = logs.map((log, v) => {
    const s = stats(log);
    const ratio = f.odds[v] === Infinity ? "∞" : s.et > 0 ? num(f.odds[v] / s.et, 3) : "–";
    return `<tr><th scope="row"><span class="wto-key wto-key-${COLORS[v]}"></span>${esc(NAMES[v].slice(-1))}</th><td>${pct(s.ctr)}</td><td>${secs(s.et)}</td><td>${secs(s.approx)}</td><td class="wto-odds">${secs(f.odds[v])}</td><td>${ratio}</td></tr>`;
  });
  return `<table class="wto-table"><thead><tr><th scope="col">Video</th><th scope="col">CTR <i>P</i></th><th scope="col"><i>E</i>[<i>T</i>] (s)</th><th scope="col"><i>E</i>[<i>T</i>](1+<i>P</i>) (s)</th><th scope="col">Fitted odds (s)</th><th scope="col">Odds ÷ <i>E</i>[<i>T</i>]</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function order(scores: number[]): string {
  const [first, second] = rank(scores);
  if (scores[first] === scores[second]) return "tied";
  return `${NAMES[first].slice(-1)}, then ${NAMES[second].slice(-1)}`;
}

export function ranking(logs: Impression[][], f: Fit = fit(logs)): string {
  const ctr = logs.map((log) => stats(log).ctr);
  return `Ranked by CTR: <strong>${order(ctr)}</strong>. Ranked by fitted odds: <strong>${order(f.odds)}</strong>.`;
}

export function status(logs: Impression[][], f: Fit = fit(logs)): string {
  const notes: string[] = [];
  logs.forEach((log, v) => {
    const s = stats(log);
    if (s.k === s.n) notes.push(`Every impression of ${NAMES[v].slice(-1)} is clicked, so there is no unit-weight negative and the odds are unbounded.`);
    else if (s.k === 0) notes.push(`${NAMES[v].slice(-1)} has no clicks, so its odds are 0.`);
  });
  const fitted = f.iterations ? `Newton's method converged in ${f.iterations} iterations.` : "";
  return [fitted, ...notes].join(" ");
}

export function render(_props: Record<string, unknown> = {}): string {
  const logs = opening();
  const f = fit(logs);
  const videos = logs
    .map(
      (log, v) =>
        `<div class="wto-video wto-${COLORS[v]}" data-video="${v}"><div class="wto-head"><strong>${NAMES[v]}</strong> <span data-part="sum${v}">${summary(log)}</span></div><div data-part="strip${v}">${strip(v, log, false)}</div></div>`,
    )
    .join("");
  return `<figure class="watch-time-odds">
<div class="wto-videos">${videos}</div>
<div class="wto-readout" data-part="table">${table(logs, f)}</div>
<p class="wto-rank" data-part="rank">${ranking(logs, f)}</p>
<div class="wto-foot"><p class="wto-status" data-part="status" aria-live="polite">${status(logs, f)}</p><button type="button" name="reset" disabled>Reset</button></div>
<figcaption>Each cell is one impression. Click a cell to mark it clicked, and drag up from it to set the watch time, up to ${T_MAX} s; on a focused cell, Enter toggles the click and the arrow keys change the time. Clicked impressions carry weight equal to their watch time and unclicked ones weight 1; the fitted odds come from that weighted logistic regression, run in the browser.</figcaption>
</figure>`;
}
