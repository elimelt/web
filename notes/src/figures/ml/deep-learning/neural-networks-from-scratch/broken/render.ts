// Markup for the mistakes figure: lines to plant in the backward pass, the
// test score of ten training runs with each, and the gradient check of all
// 4,810 derivatives as a map. The build renders the opening mistake whole.

import { esc } from "#lib/format.ts";
import { NAMES, SHAPE, blank, checkAll, load, wrong, type Marks, type Mistake, type Name, type NetJson } from "./model.ts";
import net from "./net.json" with { type: "json" };
import runs from "./runs.json" with { type: "json" };

export const NET = net as NetJson;
/** Test images right, of 450, before training and after each of 30 epochs, for ten seeds. */
export const RUNS = runs as unknown as Record<Mistake, number[][]>;
export const OPENING: Mistake = "mask";

/** The planted line, with the part that is wrong between bars. */
export const CHOICES: [Mistake, string, string][] = [
  ["mask", 'd1 = d2 @ p["W2"]|', "ReLU mask missing"],
  ["transpose", '"W1": |X.T @ d1|', "transposed; the shape still fits because W1 is square"],
  ["axis", '"b1": d1.sum(||)', "summed over all 64 units"],
  ["extra", "d2 = d2 |* P * (1 - P)| / len(y)", "extra factor, as in squared error"],
  ["sign", 'd1 = |-|(d2 @ p["W2"]) * (z1 > 0)', "wrong sign"],
  ["none", "", "correct code"],
];

const W = 330;
const H = 176;
const BOX = { l: 38, r: 4, t: 8, b: 34 };
const px = (epoch: number) => BOX.l + (epoch / 30) * (W - BOX.l - BOX.r);
/** The scale is logarithmic in the share that is wrong, from 100% down to 1%, so that 96 and 97 stand apart. */
const py = (pct: number) => H - BOX.b - ((2 - Math.log10(Math.max(1, 100 - pct))) / 2) * (H - BOX.t - BOX.b);
const lines = (m: Mistake, cls: string) => RUNS[m].map((r) => `<polyline class="${cls}" points="${r.map((v, e) => `${px(e).toFixed(1)},${py(v / 4.5).toFixed(1)}`).join(" ")}"></polyline>`).join("");

export const mean = (m: Mistake): number => RUNS[m].reduce((s, r) => s + r[r.length - 1], 0) / RUNS[m].length / 4.5;

export function score(m: Mistake): string {
  const grid = [99, 97, 90, 50, 0].map((v) => `<line class="br-grid" x1="${BOX.l}" x2="${W - BOX.r}" y1="${py(v)}" y2="${py(v)}"></line><text x="${BOX.l - 6}" y="${py(v) + 4}" text-anchor="end">${v}%</text>`).join("");
  const xs = [0, 10, 20, 30].map((e) => `<text x="${px(e)}" y="${H - BOX.b + 16}" text-anchor="${e === 30 ? "end" : "middle"}">${e}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Test accuracy after each pass over the training images, ten runs">${grid}${xs}<text x="${(BOX.l + W) / 2}" y="${H - 2}" text-anchor="middle">passes over the training images</text>${lines("none", "br-right")}${m === "none" ? "" : lines(m, "br-planted")}</svg>`;
}

export const scoreText = (m: Mistake): string => (m === "none" ? `Mean accuracy after 30 passes: <b>${mean(m).toFixed(1)}%</b>` : `Mean accuracy after 30 passes: <b>${mean(m).toFixed(1)}%</b>. Correct code, in grey: ${mean("none").toFixed(1)}%`);

/** One path per kind of cell, joining neighbours in a row. */
function cells(marks: Uint8Array, rows: number, cols: number, kind: number): string {
  let d = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (marks[r * cols + c] !== kind) continue;
      const from = c;
      while (c + 1 < cols && marks[r * cols + c + 1] === kind) c++;
      d += `M${from} ${r}h${c + 1 - from}v1h${from - c - 1}z`;
    }
  }
  return d;
}

export function map(name: Name, m: Marks): string {
  const [rows, cols] = SHAPE[name];
  const paths = [1, 2].map((k) => `<path class="br-m${k}" d="${cells(m[name], rows, cols, k)}"></path>`).join("");
  return `<svg class="br-${name}" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`;
}

const count = (n: number) => n.toLocaleString("en-US");
/** `done` is false while the check still runs, when finding no error so far doesn't mean that there is none. */
export function mapsHtml(m: Marks, done = true): string {
  const bad = wrong(m);
  const label = (n: Name) => `<span class="br-l br-l${n}"><b>${n}</b> ${bad[n] ? `<em>${count(bad[n])} wrong</em>` : done ? "all correct" : ""}</span>`;
  return NAMES.map((n) => label(n) + map(n, m)).join("");
}

export function choicesHtml(on: Mistake, live: boolean): string {
  return CHOICES.map(([m, code, why]) => {
    const [a, b = "", c = ""] = code.split("|");
    const line = m === "none" ? "" : `<code>${esc(a)}${b ? `<mark>${esc(b)}</mark>` : ""}${esc(c)}</code>`;
    return `<button type="button" name="mistake" value="${m}" aria-pressed="${m === on}"${live ? "" : " disabled"}>${line}<span>${why}</span></button>`;
  }).join("");
}

export function render(): string {
  const marks = checkAll(load(NET), OPENING) ?? blank();
  return `<div class="br-pick" role="group" aria-label="Error in the backward pass">${choicesHtml(OPENING, false)}</div>
<div class="br-score"><h4>Test accuracy, ten runs <small>(log scale of the error)</small></h4><div data-part="score">${score(OPENING)}</div><p data-part="scoretext">${scoreText(OPENING)}</p></div>
<div class="br-check"><h4>Gradient check</h4><div class="br-maps" data-part="maps">${mapsHtml(marks)}</div>
<p class="br-key"><i class="br-k1"></i> agrees <i class="br-k2"></i> differs <i class="br-k0"></i> both zero</p>
<label class="br-single"><input type="checkbox" name="single" disabled> use 32-bit numbers</label></div>`;
}
