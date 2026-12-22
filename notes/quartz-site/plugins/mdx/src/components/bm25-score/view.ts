// Markup for the BM25 figure, shared by render.ts (build time) and client.ts
// (redraws when the reader picks a claim or moves the point on the map).
// The map shades every (k1, b) on the grid by the rank BM25 gives the claim's
// relevant abstract there; the point on it sets the ranking listed below.

import { esc, num } from "../../shared/format";
import { B_STEPS, bAt, idf, K1_STEPS, k1At, rankAll, relRank, type Data, type Preset, type Scored } from "./model";

export const SHOW = 5;

/** Term colors: the five series colors, then the same with a lighter fill. */
const swatch = (j: number) => `bm-t${j % 10}`;

export const ordinal = (n: number): string => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n.toLocaleString("en-US")}${suffix}`;
};

const shorten = (t: string, n = 110) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

// ---- the claim and its terms ---------------------------------------------------
export function picker(data: Data, qid: string): string {
  const buttons = Object.keys(data.presets)
    .map((q) => `<button type="button" name="query" value="${esc(q)}" aria-pressed="${q === qid}" disabled>${esc(q)}</button>`)
    .join("");
  return `<div class="bm-picker" role="group" aria-label="Claim"><span class="bm-label">Claim</span>${buttons}</div>`;
}

export function queryHtml(data: Data, p: Preset): string {
  const rows = p.terms
    .map((t, j) => {
      const rep = p.qtf[j] > 1 ? ` ×${p.qtf[j]}` : "";
      return `<tr><td><span class="bm-key ${swatch(j)}" aria-hidden="true"></span>${esc(t)}${rep}</td><td>${esc(p.words[j])}</td><td>${p.df[j].toLocaleString("en-US")}</td><td>${num(idf(data.N, p.df[j]), 2)}</td></tr>`;
    })
    .join("");
  return `<p class="bm-query">${esc(p.query)}</p><table class="bm-terms"><thead><tr><th>Term</th><th>From</th><th>df</th><th>idf</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ---- the (k1, b) map -----------------------------------------------------------
export const W = 640;
export const H = 236;
export const M = { left: 70, right: 12, top: 10, bottom: 44 };
export const CW = (W - M.left - M.right) / K1_STEPS;
export const CH = (H - M.top - M.bottom) / B_STEPS;
export const cx = (i: number) => M.left + (i + 0.5) * CW;
export const cy = (j: number) => M.top + (B_STEPS - 1 - j + 0.5) * CH;

/** Grid indices under a point in the map's viewBox, clamped to the grid. */
export function cellAt(x: number, y: number): [number, number] {
  const i = Math.floor((x - M.left) / CW);
  const j = B_STEPS - 1 - Math.floor((y - M.top) / CH);
  return [Math.min(K1_STEPS - 1, Math.max(0, i)), Math.min(B_STEPS - 1, Math.max(0, j))];
}

/** Rank bands of the shading: 1, 2-3, 4-10, 11-50, 51 and below. */
export const BANDS: [number, string][] = [
  [1, "1st"],
  [3, "2nd–3rd"],
  [10, "4th–10th"],
  [50, "11th–50th"],
  [Infinity, "51st or lower"],
];
export const band = (rank: number): number => (rank <= 0 ? -1 : BANDS.findIndex(([hi]) => rank <= hi));

export function cells(ranks: Int32Array): string {
  let out = "";
  for (let j = 0; j < B_STEPS; j++)
    for (let i = 0; i < K1_STEPS; i++) {
      const k = band(ranks[j * K1_STEPS + i]);
      out += `<rect class="bm-r${k < 0 ? "x" : k}" x="${(M.left + i * CW).toFixed(2)}" y="${(M.top + (B_STEPS - 1 - j) * CH).toFixed(2)}" width="${(CW + 0.3).toFixed(2)}" height="${(CH + 0.3).toFixed(2)}"/>`;
    }
  return out;
}

const PRESETS: [string, number, number][] = [
  ["Lucene", 12, 15],
  ["Pyserini", 9, 8],
];

export const markerText = (i: number, j: number, rank: number | null): string =>
  `k1 ${num(k1At(i), 1)}, b ${num(bAt(j), 2)}: relevant abstract ${rank === null ? "scores 0" : `ranked ${ordinal(rank)}`}`;

export function marker(i: number, j: number, rank: number | null): string {
  return `<g class="bm-marker" data-part="marker" transform="translate(${cx(i).toFixed(2)} ${cy(j).toFixed(2)})" tabindex="-1" role="slider" aria-disabled="true" aria-roledescription="two-way slider" aria-label="k1 and b. Left and right arrows change k1, up and down change b." aria-valuemin="0" aria-valuemax="3" aria-valuenow="${num(k1At(i), 1)}" aria-valuetext="${esc(markerText(i, j, rank))}"><circle class="bm-halo" r="12"/><circle class="bm-ring" r="7.5"/></g>`;
}

export function mapSvg(ranks: Int32Array, i: number, j: number, rank: number | null): string {
  const out: string[] = [`<g data-part="cells">${cells(ranks)}</g>`];
  const bottom = H - M.bottom;
  out.push(`<rect class="bm-edge" x="${M.left}" y="${M.top}" width="${W - M.left - M.right}" height="${bottom - M.top}"/>`);
  for (let k = 0; k <= 30; k += 5) out.push(`<text class="bm-tick" x="${cx(k).toFixed(1)}" y="${bottom + 16}" text-anchor="middle">${num(k / 10, 1)}</text>`);
  for (let k = 0; k <= 20; k += 5) out.push(`<text class="bm-tick" x="${M.left - 6}" y="${(cy(k) + 4).toFixed(1)}" text-anchor="end">${num(k / 20, 2)}</text>`);
  out.push(
    `<text class="bm-axis" x="${M.left + (W - M.left - M.right) / 2}" y="${H - 6}" text-anchor="middle"><tspan font-style="italic">k</tspan><tspan class="bm-sub" dy="4">1</tspan></text>`,
    `<text class="bm-axis" x="10" y="${(M.top + (bottom - M.top) / 2 + 5).toFixed(1)}" text-anchor="middle" font-style="italic">b</text>`,
  );
  // labels clear the marker's halo (r 12), which starts on the Pyserini preset
  for (const [name, pi, pj] of PRESETS) {
    const x = cx(pi);
    const y = cy(pj);
    out.push(`<path class="bm-preset" d="M${x.toFixed(1)} ${(y - 4).toFixed(1)}l4 4l-4 4l-4 -4z"/><text class="bm-plabel" x="${(x + 15).toFixed(1)}" y="${(y + 4).toFixed(1)}">${name}</text>`);
  }
  out.push(marker(i, j, rank));
  return `<svg class="bm-map" viewBox="0 0 ${W} ${H}" role="group" aria-label="Rank of the relevant abstract at every k1 from 0 to 3 and b from 0 to 1">${out.join("")}</svg>`;
}

export function legend(): string {
  const keys = BANDS.map(([, label], k) => `<span><i class="bm-swatch bm-r${k}"></i>${label}</span>`).join("");
  return `<p class="bm-legend" aria-hidden="true"><span class="bm-label">Relevant abstract ranked</span>${keys}</p>`;
}

// ---- the ranking at the chosen point --------------------------------------------
function bar(p: Preset, s: Scored, max: number): string {
  const segs = s.parts
    .map((x, j) => (x > 0 ? `<span class="bm-seg ${swatch(j)}" style="width:${((100 * x) / max).toFixed(2)}%" title="${esc(p.terms[j])}: ${num(x, 2)}"></span>` : ""))
    .join("");
  return `<span class="bm-bar" aria-hidden="true">${segs}</span>`;
}

function row(p: Preset, s: Scored, r: number, max: number, rel: Set<number>): string {
  const isRel = rel.has(s.i);
  const title = p.titles[String(s.i)] ?? `document ${p.ids[s.i]}`;
  const mark = isRel ? `<span class="bm-rel" title="judged relevant">relevant</span>` : "";
  const parts = s.parts
    .map((x, j) => (x > 0 ? `${esc(p.terms[j])} ${num(x, 2)}` : ""))
    .filter(Boolean)
    .join(" + ");
  return `<li class="bm-row${isRel ? " bm-is-rel" : ""}"><span class="bm-rank">${r}</span><span class="bm-title">${esc(shorten(title))} ${mark}</span>${bar(p, s, max)}<span class="bm-score" title="${parts}">${num(s.score, 2)}</span></li>`;
}

export function ranking(data: Data, p: Preset, k1: number, b: number): { html: string; rank: number | null } {
  const ranked = rankAll(data, p, k1, b);
  const rel = new Set(p.rel.filter((x) => x >= 0));
  const rr = relRank(p, ranked);
  const shown = ranked.slice(0, SHOW);
  const extra = rr !== null && rr > SHOW ? ranked[rr - 1] : null;
  const max = Math.max(1e-9, ...shown.map((s) => s.score), extra ? extra.score : 0);
  let html = `<ol class="bm-list">${shown.map((s, i) => row(p, s, i + 1, max, rel)).join("")}`;
  if (extra) html += `<li class="bm-gap" aria-hidden="true">⋮</li>${row(p, extra, rr!, max, rel)}`;
  html += `</ol>`;
  return { html, rank: rr };
}

export function readout(data: Data, p: Preset, k1: number, b: number, rank: number | null): string {
  const n = data.N.toLocaleString("en-US");
  const at = `At <i>k</i><sub>1</sub> = ${num(k1, 1)}, <i>b</i> = ${num(b, 2)}`;
  const bm = rank === null ? `BM25 gives the relevant abstract a score of 0 (it contains no query term)` : `BM25 ranks the relevant abstract ${ordinal(rank)} of ${n}`;
  const dense = `the dense model (all-MiniLM-L6-v2, recorded) ranks it ${ordinal(p.dense.rank)}, at cosine ${num(p.dense.cos, 3)}`;
  return `${at}, ${bm}; ${dense}. ${p.docs.length.toLocaleString("en-US")} of the ${n} abstracts contain at least one query term; the rest score 0.`;
}
