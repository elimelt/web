// Markup for the two-tower logQ figure, shared by the build (render.ts) and the
// browser (client.ts). Pure functions of the decoded data and the settings; the
// data file is not imported here, so the browser bundle stays small.

import { esc, num } from "../../shared/format";
import { BATCHES, BUCKETS, configStats, type ConfigStats, heldShare, type Loss, recallTop, type Settings, type TwoTowerData } from "./model";

const int = (v: number) => Math.round(v).toLocaleString("en-US");
/** A percentage with one decimal, as in the prose. */
export const pct = (v: number) => `${num(v * 100, 1)}%`;
const tickPct = (v: number) => `${num(v * 100, Number.isInteger(Math.round(v * 1000) / 10) ? 0 : 1)}%`;

const LOSSES: { id: Loss; label: string }[] = [
  { id: "full", label: "Full softmax" },
  { id: "inbatch", label: "In-batch" },
  { id: "logq", label: "In-batch + logQ" },
];

export const CAPTION =
  "Recorded results of 21 of the 24 training runs of a numpy two-tower model on goodbooks-10k: the 7 configurations without the streaming estimator, 3 seeds each. " +
  "The figure recomputes recall@K by popularity bucket from every run's per-user ranks of the held-out book, for all 5,997 evaluation users. " +
  "Bars show the mean over seeds; whiskers span the lowest and highest seed.";

export function lossName(s: Pick<Settings, "loss" | "batch">): string {
  if (s.loss === "full") return "Full softmax";
  return `In-batch${s.loss === "logq" ? " + logQ" : ""}, B = ${s.batch}`;
}

export function status(s: Settings): string {
  if (s.loss === "full") return "Negatives: all 10,000 books (batch 512, independent of B).";
  const base = `Negatives: the other ${int(s.batch - 1)} positives in the batch`;
  return s.loss === "logq" ? `${base}; each logit minus log p<sub>j</sub>.` : `${base}, uncorrected.`;
}

export function controls(d: TwoTowerData, s: Settings): string {
  const btn = (name: string, value: string | number, label: string, on: boolean, extra = "") =>
    `<button type="button" name="${name}" value="${value}" aria-pressed="${on}"${extra} disabled>${label}</button>`;
  return [
    `<div class="twtw-controls">`,
    `<div class="twtw-group" role="group" aria-label="Training loss"><span class="twtw-glabel">Loss</span>`,
    LOSSES.map((l) => btn("loss", l.id, l.label, l.id === s.loss)).join(""),
    `</div>`,
    `<div class="twtw-row">`,
    `<div class="twtw-group" role="group" aria-label="Batch size B"><span class="twtw-glabel">Batch B</span>`,
    BATCHES.map((b) => btn("batch", b, String(b), b === s.batch)).join(""),
    `</div>`,
    `<div class="twtw-group" role="group" aria-label="Cutoff K"><span class="twtw-glabel">Top K</span>`,
    d.ks.map((k, i) => btn("k", i, String(k), i === s.k)).join(""),
    `</div>`,
    `</div>`,
    `</div>`,
  ].join("");
}

const W = 640;
const H = 250;
const L = 50;
const R = 6;
const TOP = 26;
const PH = 176;
const Y0 = TOP + PH;

export function recallChart(d: TwoTowerData, s: Settings, c: ConfigStats, ref: ConfigStats): string {
  const K = d.ks[s.k];
  const top = recallTop(d, s.k);
  const y = (v: number) => Y0 - (v / top) * PH;
  const slot = (W - L - R) / 4;
  const bw = slot * 0.3;
  const parts: string[] = [];
  for (const f of [0, 0.5, 1]) {
    const yy = y(top * f).toFixed(1);
    parts.push(`<line class="twtw-grid" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/>`);
    parts.push(`<text class="twtw-tick" x="${L - 6}" y="${(Number(yy) + 4).toFixed(1)}" text-anchor="end">${tickPct(top * f)}</text>`);
  }
  const names = [...BUCKETS, "All"];
  const books = [...d.bucketBooks, d.bucketBooks.reduce((a, v) => a + v, 0)];
  for (let j = 0; j < 4; j++) {
    const cx = L + slot * j + slot / 2;
    const xs = cx - bw - 5;
    const xr = cx + 5;
    const m = c.recall.mean[j];
    parts.push(`<rect class="twtw-bar" x="${xs.toFixed(1)}" y="${y(m).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y0 - y(m)).toFixed(1)}"/>`);
    const rm = ref.recall.mean[j];
    if (s.loss !== "full") parts.push(`<rect class="twtw-ref" x="${(xr + 0.75).toFixed(1)}" y="${y(rm).toFixed(1)}" width="${(bw - 1.5).toFixed(1)}" height="${Math.max(0, Y0 - y(rm)).toFixed(1)}"/>`);
    const wx = (xs + bw / 2).toFixed(1);
    const y1 = y(c.recall.min[j]).toFixed(1);
    const y2 = y(c.recall.max[j]).toFixed(1);
    parts.push(`<path class="twtw-whisk" d="M${wx} ${y1}V${y2}M${(Number(wx) - 4).toFixed(1)} ${y1}h8M${(Number(wx) - 4).toFixed(1)} ${y2}h8"/>`);
    const ty = Math.min(y(c.recall.max[j]), y(m)) - 6;
    parts.push(`<text class="twtw-val" x="${wx}" y="${ty.toFixed(1)}" text-anchor="middle">${pct(m)}</text>`);
    parts.push(`<text class="twtw-glab" x="${cx.toFixed(1)}" y="${Y0 + 21}" text-anchor="middle">${names[j]}</text>`);
    parts.push(`<text class="twtw-gsub" x="${cx.toFixed(1)}" y="${Y0 + 42}" text-anchor="middle">${int(books[j])} books</text>`);
  }
  parts.push(`<line class="twtw-base" x1="${L}" x2="${W - R}" y1="${Y0}" y2="${Y0}"/>`);
  const label =
    `Recall at ${K} by popularity bucket of the held-out book, ${lossName(s)}: ` +
    names.map((n, j) => `${n.toLowerCase()} ${pct(c.recall.mean[j])}`).join(", ") +
    (s.loss === "full" ? "." : `. Full softmax: ` + names.map((n, j) => `${n.toLowerCase()} ${pct(ref.recall.mean[j])}`).join(", ") + ".");
  return `<svg class="twtw-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

function shareRow(label: string, share: number[], cls = ""): string {
  const segs = share
    .map((v, j) => `<span class="twtw-seg twtw-b${j}" style="width:${(v * 100).toFixed(2)}%">${v >= 0.14 ? pct(v) : ""}</span>`)
    .join("");
  const aria = `${label}: ` + share.map((v, j) => `${BUCKETS[j].toLowerCase()} ${pct(v)}`).join(", ");
  return `<div class="twtw-srow${cls}"><span class="twtw-slabel">${esc(label)}</span><span class="twtw-sbar" role="img" aria-label="${esc(aria)}">${segs}</span></div>`;
}

export function shares(d: TwoTowerData, s: Settings, c: ConfigStats, ref: ConfigStats): string {
  const K = d.ks[s.k];
  return [
    `<p class="twtw-shead">Bucket shares: held-out books, top-${K} slots</p>`,
    shareRow("Held-out books", heldShare(d)),
    shareRow("Full softmax", ref.share.mean, s.loss === "full" ? " twtw-sel" : ""),
    // With the full softmax selected the third row would repeat the second; it
    // stays in the layout, hidden, so the figure keeps its height.
    s.loss === "full" ? shareRow("", ref.share.mean, " twtw-same") : shareRow(lossName(s), c.share.mean, " twtw-sel"),
    `<p class="twtw-legend">`,
    BUCKETS.map((b, j) => `<span class="twtw-key"><i class="twtw-sw twtw-b${j}"></i><span>${b}: ${int(d.bucketBooks[j])} books</span></span>`).join(""),
    `</p>`,
  ].join("");
}

export function readout(d: TwoTowerData, s: Settings, c: ConfigStats, ref: ConfigStats): string {
  const K = d.ks[s.k];
  const r = c.recall;
  const sh = c.share.mean;
  return [
    `<p>Recall@${K}, all users: <strong>${pct(r.mean[3])}</strong> (seeds ${pct(r.min[3])} to ${pct(r.max[3])})${s.loss === "full" ? "" : `; full softmax ${pct(ref.recall.mean[3])}`}.</p>`,
    `<p>Top-${K} slots: ${pct(sh[0])} head, ${pct(sh[1])} torso, ${pct(sh[2])} tail.</p>`,
  ].join("");
}

export function figureBody(d: TwoTowerData, s: Settings): string {
  const c = configStats(d, s, s.k);
  const ref = configStats(d, { loss: "full", batch: 0 }, s.k);
  return [
    controls(d, s),
    `<p class="twtw-status" data-part="status">${status(s)}</p>`,
    `<div class="twtw-legend twtw-legend-top"><span class="twtw-key"><i class="twtw-sw twtw-sel-sw"></i><span>Selected loss</span></span><span class="twtw-key"><i class="twtw-sw twtw-ref-sw"></i><span>Full softmax</span></span><span class="twtw-loading" data-part="loading" role="status"></span></div>`,
    `<div data-part="chart">${recallChart(d, s, c, ref)}</div>`,
    `<div class="twtw-readout" data-part="readout">${readout(d, s, c, ref)}</div>`,
    `<div class="twtw-shares" data-part="shares">${shares(d, s, c, ref)}</div>`,
  ].join("");
}
