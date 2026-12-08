// Markup for the ranking-metrics and lambda figure, shared by render.ts (build
// time) and client.ts (redraws after every move).

import { esc, num } from "../../shared/format";
import { K_OPTIONS, PRESETS, REL_MIN, gradients, metrics, shareBelow, type Doc } from "./model";

const signed = (x: number, d: number): string => {
  const s = num(x, d);
  return Number(s.replace("−", "-")) === 0 ? num(0, d) : x > 0 ? `+${s}` : s;
};
const pct = (x: number): string => `${num(100 * x, x > 0 && x < 0.1 ? 1 : 0)}%`;

function bar(value: number, max: number, label: string, which: "rn" | "lr", digits: number): string {
  const w = max > 0 ? (50 * Math.abs(value)) / max : 0;
  const side = value >= 0 ? `left:50%` : `right:50%`;
  const cls = value >= 0 ? "rlam-up" : "rlam-down";
  return `<span class="rlam-cell rlam-cell-${which}"><span class="rlam-bar" aria-hidden="true"><span class="rlam-fill ${cls}" style="${side};width:${w.toFixed(2)}%"></span></span><span class="rlam-val" title="${esc(label)}">${signed(value, digits)}</span></span>`;
}

export function rows(order: Doc[], k: number, live: boolean): string {
  const g = gradients(order.map((d) => d.grade));
  const maxRn = Math.max(...g.ranknet.map(Math.abs));
  const maxLr = Math.max(...g.lambdarank.map(Math.abs));
  const n = order.length;
  return order
    .map((d, i) => {
      const up = live && i > 0 ? "" : " disabled";
      const down = live && i < n - 1 ? "" : " disabled";
      const cut = i === k - 1 && k < n ? " rlam-cut" : "";
      const aria = `Rank ${i + 1}: ${d.id}, grade ${d.grade}. RankNet push ${signed(g.ranknet[i], 2)}, LambdaRank push ${signed(g.lambdarank[i], 3)}.`;
      return `<li class="rlam-row${cut}" aria-label="${esc(aria)}"><span class="rlam-rank">${i + 1}</span><span class="rlam-doc"><b>${d.id}</b><span class="rlam-grade rlam-g${d.grade}" title="grade ${d.grade}">${d.grade}</span></span>${bar(g.ranknet[i], maxRn, `RankNet push on ${d.id}`, "rn", 2)}${bar(g.lambdarank[i], maxLr, `LambdaRank push on ${d.id}`, "lr", 3)}<span class="rlam-move"><button type="button" data-move="-1" data-doc="${d.id}" aria-label="Move ${d.id} up"${up}>▲</button><button type="button" data-move="1" data-doc="${d.id}" aria-label="Move ${d.id} down"${down}>▼</button></span></li>`;
    })
    .join("");
}

function tile(label: string, value: string): string {
  return `<div class="rlam-tile"><span class="rlam-tile-label">${label}</span><span class="rlam-tile-value">${value}</span></div>`;
}

export function metricTiles(order: Doc[], k: number): string {
  const m = metrics(order.map((d) => d.grade), k);
  const at = `<span class="rlam-at">@${k}</span>`;
  return [
    tile(`DCG${at}`, num(m.dcg, 2)),
    tile(`NDCG${at}`, m.ndcg === null ? "–" : num(m.ndcg, 3)),
    tile(`P${at}`, num(m.precision, 2)),
    tile("RR", num(m.rr, 2)),
    tile("AUC", m.pairAccuracy === null ? "–" : pct(m.pairAccuracy)),
  ].join("");
}

export function readout(order: Doc[], k: number): string {
  const g = gradients(order.map((d) => d.grade));
  const s = shareBelow(g.pairs, k);
  const total = g.pairs.length;
  const biggest = (xs: number[]) => xs.reduce((best, x, i) => (Math.abs(x) > Math.abs(xs[best]) ? i : best), 0);
  const rn = biggest(g.ranknet);
  const lr = biggest(g.lambdarank);
  const first =
    s.pairs === 0
      ? `No graded pair lies entirely below rank ${k}.`
      : `${s.pairs} of the ${total} graded pairs lie entirely below rank ${k} and carry ${pct(s.ranknet)} of RankNet's pair weight, ${pct(s.lambdarank)} of LambdaRank's.`;
  const where = (i: number) => `${order[i].id} (rank ${i + 1})`;
  const second = rn === lr ? `The largest push is on ${where(rn)} under both.` : `The largest push is on ${where(rn)} under RankNet and on ${where(lr)} under LambdaRank.`;
  return `${first} ${second}`;
}

export const pressed = (on: boolean) => (on ? ` aria-pressed="true"` : ` aria-pressed="false"`);

export function figureHtml(order: Doc[], presetKey: string, k: number, caption: string): string {
  const presets = Object.entries(PRESETS)
    .map(([key, p]) => `<button type="button" data-preset="${key}"${pressed(key === presetKey)} disabled>${esc(p.label)}</button>`)
    .join("");
  const ks = K_OPTIONS.map((x) => `<button type="button" data-k="${x}"${pressed(x === k)} aria-label="k = ${x}" disabled>${x}</button>`).join("");
  const orderStr = order.map((d) => d.id).join("");
  return `<figure class="rlam" data-order="${orderStr}" data-k="${k}" data-preset="${esc(presetKey)}">
<div class="rlam-controls"><div class="rlam-group" role="group" aria-label="Starting order"><span class="rlam-glabel">Order</span>${presets}</div><div class="rlam-group" role="group" aria-label="Cutoff k"><span class="rlam-glabel">k</span>${ks}</div></div>
<div class="rlam-metrics" data-part="metrics" aria-live="polite">${metricTiles(order, k)}</div>
<div class="rlam-head" aria-hidden="true"><span class="rlam-h-rank">#</span><span class="rlam-h-doc">Doc</span><span class="rlam-h-rn">RankNet<span class="rlam-h-push"> push</span></span><span class="rlam-h-lr">LambdaRank<span class="rlam-h-push"> push</span></span><span class="rlam-h-move"></span></div>
<ol class="rlam-list" data-part="list">${rows(order, k, false)}</ol>
<p class="rlam-legend"><span class="rlam-key rlam-up" aria-hidden="true"></span>raises the score <span class="rlam-key rlam-down" aria-hidden="true"></span>lowers it; each column scaled to its largest bar</p>
<p class="rlam-readout" data-part="readout" aria-live="polite">${readout(order, k)}</p>
<figcaption>Computed in the browser for eight documents with grades 0 to 3 (the small number beside each letter). Gain 2<sup>grade</sup> − 1, discount 1/log<sub>2</sub>(rank + 1); P@k and RR count grade ≥ ${REL_MIN} as relevant. Model scores are spaced 1 apart in rank order and σ = 1, so a pair's RankNet weight is σ(s<sub>j</sub> − s<sub>i</sub>) and its LambdaRank weight is that times |ΔNDCG| over the whole list. A graded pair is two documents with different grades; AUC is the fraction of graded pairs in the right order. A push is −∂C/∂s summed over the document's pairs. The dashed rule marks the cutoff k. ${esc(caption)}</figcaption>
</figure>`;
}
