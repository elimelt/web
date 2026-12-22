// Build-time markup for the two-tower logQ figure, a static figure. One table
// gives recall@50 by popularity bucket of the held-out book for all seven
// configurations (mean of three seeds, the seed range, and the full softmax as
// a reference mark), and stacked bars give the bucket shares of the top-50
// slots. Every number is recomputed from the recorded per-user ranks.

import { esc, num } from "../../shared/format";
import data from "../../../../../../content/ml/recommender-systems/two-tower-retrieval-experiments/twotower-figure.json";
import { BUCKETS, CONFIGS, configStats, type Config, type ConfigStats, decode, heldShare, type RawData, recallTop, type TwoTowerData } from "./model";

/** The cutoff the figure and the prose use. */
export const K = 50;

const int = (v: number) => Math.round(v).toLocaleString("en-US");
/** A percentage with one decimal, as in the prose. */
export const pct = (v: number) => `${num(v * 100, 1)}%`;

export const CAPTION =
  "Recorded results of 21 of the 24 training runs of a numpy two-tower model on goodbooks-10k: the 7 configurations without the streaming estimator, 3 seeds each. " +
  "Recall@50 and the slot shares are recomputed from every run's per-user rank of the held-out book, for all 5,997 evaluation users. " +
  "Bars and shares are means over seeds; the thin line spans the lowest and highest seed, and the tick marks the full softmax.";

const GROUPS: { loss: Config["loss"]; label: string }[] = [
  { loss: "full", label: "Full softmax" },
  { loss: "inbatch", label: "In-batch" },
  { loss: "logq", label: "In-batch + logQ" },
];

/** The row label of a configuration inside its group. */
export function rowLabel(c: Config): string {
  return c.loss === "full" ? "B = 512" : `B = ${int(c.batch)}`;
}

/** The full name of a configuration, for accessible text. */
export function configLabel(c: Config): string {
  const g = GROUPS.find((x) => x.loss === c.loss)!.label;
  return `${g}, ${rowLabel(c)}`;
}

export interface Row {
  config: Config;
  stats: ConfigStats;
}

export function rows(d: TwoTowerData, k: number): Row[] {
  return CONFIGS.map((config) => ({ config, stats: configStats(d, config, k) }));
}

const w = (v: number, top: number) => `${((Math.min(v, top) / top) * 100).toFixed(2)}%`;

function cell(r: Row, j: number, ref: ConfigStats, top: number): string {
  const s = r.stats.recall;
  const title = `${configLabel(r.config)}, ${j < 3 ? BUCKETS[j].toLowerCase() : "all users"}: ${pct(s.mean[j])}, seeds ${pct(s.min[j])} to ${pct(s.max[j])}`;
  const mark = r.config.loss === "full" ? "" : `<span class="twtw-ref" style="left:${w(ref.recall.mean[j], top)}"></span>`;
  return (
    `<td title="${esc(title)}"><span class="twtw-v">${pct(s.mean[j])}</span>` +
    `<span class="twtw-track" aria-hidden="true"><span class="twtw-bar" style="width:${w(s.mean[j], top)}"></span>` +
    `<span class="twtw-whisk" style="left:${w(s.min[j], top)};width:calc(${w(s.max[j], top)} - ${w(s.min[j], top)})"></span>${mark}</span></td>`
  );
}

export function recallTable(d: TwoTowerData, all: Row[], k: number): string {
  const top = recallTop(d, k);
  const ref = all[0].stats;
  const head = [...BUCKETS.map((b, j) => `<th scope="col">${b}<small>${int(d.bucketBooks[j])} books</small></th>`), `<th scope="col">All<small>${int(d.users)} users</small></th>`];
  const body: string[] = [];
  for (const g of GROUPS) {
    const members = all.filter((r) => r.config.loss === g.loss);
    body.push(`<tr class="twtw-group"><th colspan="5" scope="colgroup">${g.label}</th></tr>`);
    for (const r of members)
      body.push(`<tr><th scope="row">${rowLabel(r.config)}</th>${[0, 1, 2, 3].map((j) => cell(r, j, ref, top)).join("")}</tr>`);
  }
  return (
    `<table class="twtw-table"><thead><tr><th scope="col">Batch</th>${head.join("")}</tr></thead>` +
    `<tbody>${body.join("")}</tbody></table>`
  );
}

function shareRow(label: string, share: number[], cls = ""): string {
  const segs = share
    .map((v, j) => `<span class="twtw-seg twtw-b${j}${v < 0.16 ? " twtw-thin" : ""}" style="width:${(v * 100).toFixed(2)}%">${v >= 0.12 ? pct(v) : ""}</span>`)
    .join("");
  const aria = `${label}: ` + share.map((v, j) => `${BUCKETS[j].toLowerCase()} ${pct(v)}`).join(", ");
  return `<div class="twtw-srow${cls}"><span class="twtw-slabel">${esc(label)}</span><span class="twtw-sbar" role="img" aria-label="${esc(aria)}">${segs}</span></div>`;
}

export function shares(d: TwoTowerData, all: Row[], k: number): string {
  return [
    `<p class="twtw-shead">Bucket shares of the held-out books, and of all users' top-${d.ks[k]} slots</p>`,
    `<div class="twtw-shares">`,
    shareRow("Held-out books", heldShare(d), " twtw-held"),
    ...all.map((r) => shareRow(r.config.loss === "full" ? "Full softmax" : `${r.config.loss === "logq" ? "+ logQ" : "In-batch"}, ${rowLabel(r.config)}`, r.stats.share.mean)),
    `</div>`,
    `<p class="twtw-legend">`,
    BUCKETS.map((b, j) => `<span class="twtw-key"><i class="twtw-sw twtw-b${j}"></i>${b}</span>`).join(""),
    `</p>`,
  ].join("");
}

export function figureFor(d: TwoTowerData): string {
  const k = d.ks.indexOf(K);
  if (k < 0) throw new Error(`no K = ${K} in the data`);
  const all = rows(d, k);
  return [
    `<figure class="twtw">`,
    `<p class="twtw-shead">Recall@${K} by popularity bucket of the held-out book</p>`,
    `<div class="twtw-scroll">${recallTable(d, all, k)}</div>`,
    shares(d, all, k),
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}

export function render(): string {
  return figureFor(decode(data as RawData));
}
