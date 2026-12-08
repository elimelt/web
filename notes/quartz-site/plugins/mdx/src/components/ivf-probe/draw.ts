// Markup for the IVF probe figure, shared by the build (render.ts) and the
// browser (client.ts). Pure functions of the decoded data and the settings; the
// data file is not imported here, so the browser bundle stays small.

import { esc, num } from "../../shared/format";
import { type Aggregate, curve, type IvfData, NPROBES, queryUser, type Settings, type UserResult } from "./model";

const int = (v: number) => Math.round(v).toLocaleString("en-US");
const pct = (v: number) => `${num(v * 100, v < 0.1 && v > 0 ? 1 : 0)}%`;

function niceMax(v: number): number {
  const e = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  for (const s of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (s * e >= v) return s * e;
  return 10 * e;
}

export function controls(d: IvfData, s: Settings): string {
  const kb = d.ks
    .map((k) => `<button type="button" name="k" value="${k}" aria-pressed="${k === s.k}" disabled>${k}</button>`)
    .join("");
  const p = NPROBES[s.p];
  return [
    `<div class="ivf-controls">`,
    `<label class="ivf-slider"><span>Lists probed, nprobe <output name="p-out">${p} of ${d.nlist}</output></span>`,
    `<input type="range" name="p" min="0" max="${NPROBES.length - 1}" step="1" value="${s.p}" aria-valuetext="${p} of ${d.nlist} lists" disabled></label>`,
    `<div class="ivf-row">`,
    `<div class="ivf-group" role="group" aria-label="Candidates k"><span class="ivf-glabel">Candidates k</span>${kb}</div>`,
    `<div class="ivf-group" role="group" aria-label="Query user"><span class="ivf-glabel">User</span>`,
    `<button type="button" name="user" value="-1" aria-label="Previous user" disabled>‹</button>`,
    `<output name="u-out" class="ivf-uout">${s.user + 1} of ${d.users}</output>`,
    `<button type="button" name="user" value="1" aria-label="Next user" disabled>›</button></div>`,
    `</div>`,
    `</div>`,
  ].join("");
}

export function readout(d: IvfData, s: Settings, r: UserResult, all: Aggregate): string {
  const row = (label: string, value: string) => `<dt>${label}</dt><dd>${value}</dd>`;
  const yes = (b: boolean) => (b ? "yes" : "no");
  return [
    `<p class="ivf-book">Held-out book: <cite>${esc(d.titles[s.user])}</cite></p>`,
    `<dl class="ivf-stats">`,
    row(`Vectors scanned, of ${int(d.nItems)}`, `<strong>${int(r.scanned)}</strong> (${pct(r.scanned / d.nItems)})`),
    row("Exact top-k found", `<strong>${r.found}</strong> of ${s.k} (${num(r.found / s.k, 2)})`),
    row("Held-out book retrieved", `<strong>${yes(r.held)}</strong> (exact: ${yes(r.exactHeld)})`),
    row(`Mean recall@k, ${d.users} users`, `<strong>${num(all.recall, 2)}</strong>`),
    row(`Held-out retrieved, ${d.users} users`, `<strong>${pct(all.held)}</strong> (exact: ${pct(all.exactHeld)})`),
    `</dl>`,
  ].join("");
}

const W = 640;
// whole-number axis tops for the top-k counts (the figure data peaks at 118 in one list, at k = 200)
const HIT_STEPS = [2, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200];

export function listsChart(d: IvfData, s: Settings, r: UserResult): string {
  const H = 250;
  const L = 52;
  const R = 8;
  const top = 14;
  const upH = 96;
  const y0 = top + upH;
  const dn0 = y0 + 3;
  const dnH = 74;
  const pw = W - L - R;
  const slot = pw / d.nlist;
  const bw = slot * 0.76;
  const sMax = niceMax(Math.max(...d.sizes));
  // scaled to this user's fullest list, so found and missed stay readable at large k
  const hTop = Math.max(...r.bars.map((b) => b.hits));
  const hMax = HIT_STEPS.find((v) => v >= hTop) ?? niceMax(hTop);
  const yu = (v: number) => y0 - (v / sMax) * upH;
  const yd = (v: number) => dn0 + Math.max(v > 0 ? 1.5 : 0, (v / hMax) * dnH);
  let upOn = "";
  let upOff = "";
  let found = "";
  let missed = "";
  let heldX = -1;
  r.bars.forEach((b, i) => {
    const x = (L + i * slot + (slot - bw) / 2).toFixed(2);
    const rect = (y1: number, y2: number) => `M${x} ${y1.toFixed(1)}h${bw.toFixed(2)}V${y2.toFixed(1)}h${(-bw).toFixed(2)}Z`;
    if (b.probed) upOn += rect(yu(b.size), y0);
    else upOff += rect(yu(b.size), y0);
    if (b.hits > 0) {
      if (b.probed) found += rect(dn0, yd(b.hits));
      else missed += rect(dn0, yd(b.hits));
    }
    if (b.heldOut) heldX = L + i * slot + slot / 2;
  });
  const p = NPROBES[s.p];
  const parts: string[] = [];
  const tick = (y: number, t: string) => parts.push(`<text class="ivf-tick" x="${L - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end">${t}</text>`);
  for (const v of [sMax / 2, sMax]) {
    parts.push(`<line class="ivf-grid" x1="${L}" x2="${W - R}" y1="${yu(v).toFixed(1)}" y2="${yu(v).toFixed(1)}"/>`);
    tick(yu(v), int(v));
  }
  tick(y0 - 2, "0");
  parts.push(`<line class="ivf-grid" x1="${L}" x2="${W - R}" y1="${(dn0 + dnH).toFixed(1)}" y2="${(dn0 + dnH).toFixed(1)}"/>`);
  tick(dn0 + dnH - 2, int(hMax));
  parts.push(`<text class="ivf-axis" transform="translate(13 ${(top + upH / 2).toFixed(1)}) rotate(-90)" text-anchor="middle">list size</text>`);
  parts.push(`<text class="ivf-axis" transform="translate(13 ${(dn0 + dnH / 2).toFixed(1)}) rotate(-90)" text-anchor="middle">in top-k</text>`);
  parts.push(`<path class="ivf-up-off" d="${upOff}"/>`, `<path class="ivf-up-on" d="${upOn}"/>`);
  parts.push(`<path class="ivf-missed" d="${missed}"/>`, `<path class="ivf-found" d="${found}"/>`);
  parts.push(`<line class="ivf-base" x1="${L}" x2="${W - R}" y1="${y0 + 1.5}" y2="${y0 + 1.5}"/>`);
  if (heldX >= 0) {
    const yt = dn0 + dnH + 3;
    parts.push(`<path class="ivf-held" d="M${heldX.toFixed(1)} ${yt}l5 9h-10Z"/>`);
  }
  const xb = L + p * slot;
  parts.push(`<line class="ivf-cut" x1="${xb.toFixed(1)}" x2="${xb.toFixed(1)}" y1="${top - 6}" y2="${dn0 + dnH}"/>`);
  for (const t of [1, 25, 50, 75, 100]) {
    const x = L + (t - 0.5) * slot;
    parts.push(`<text class="ivf-tick" x="${x.toFixed(1)}" y="${H - 26}" text-anchor="middle">${t}</text>`);
  }
  parts.push(`<text class="ivf-axis" x="${L + pw / 2}" y="${H - 5}" text-anchor="middle">lists in this user's probe order</text>`);
  const label = `${d.nlist} inverted lists in the order IVF probes them for user ${s.user + 1}; the first ${p} are scanned, covering ${int(r.scanned)} vectors and ${r.found} of the exact top ${s.k}`;
  return `<svg class="ivf-lists" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function curveChart(d: IvfData, s: Settings, c: Aggregate[]): string {
  const H = 196;
  const L = 52;
  const R = 14;
  const top = 12;
  const ph = 132;
  const pw = W - L - R;
  const x = (p: number) => L + (Math.log10(p) / Math.log10(d.nlist)) * pw;
  const y = (v: number) => top + ph - v * ph;
  const parts: string[] = [];
  for (const v of [0, 0.5, 1]) {
    parts.push(`<line class="ivf-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`);
    parts.push(`<text class="ivf-tick" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v === 0.5 ? "0.5" : v}</text>`);
  }
  for (const t of [1, 2, 4, 8, 16, 32, 64, 100])
    parts.push(`<text class="ivf-tick" x="${x(t).toFixed(1)}" y="${top + ph + 20}" text-anchor="middle">${t}</text>`);
  parts.push(`<text class="ivf-axis" x="${L + pw / 2}" y="${H - 6}" text-anchor="middle">lists probed (nprobe)</text>`);
  const line = (f: (a: Aggregate) => number) => c.map((a, i) => `${i ? "L" : "M"}${x(a.nprobe).toFixed(1)} ${y(f(a)).toFixed(1)}`).join("");
  const ex = y(c[c.length - 1].exactHeld).toFixed(1);
  parts.push(`<line class="ivf-exact" x1="${L}" x2="${W - R}" y1="${ex}" y2="${ex}"/>`);
  parts.push(`<path class="ivf-recall" d="${line((a) => a.recall)}"/>`, `<path class="ivf-heldline" d="${line((a) => a.held)}"/>`);
  const cur = c[s.p];
  const xc = x(cur.nprobe).toFixed(1);
  parts.push(`<line class="ivf-cur" x1="${xc}" x2="${xc}" y1="${top}" y2="${top + ph}"/>`);
  parts.push(`<circle class="ivf-recall-dot" cx="${xc}" cy="${y(cur.recall).toFixed(1)}" r="4.5"/>`);
  parts.push(`<circle class="ivf-held-dot" cx="${xc}" cy="${y(cur.held).toFixed(1)}" r="4.5"/>`);
  const label = `Over ${d.users} users at k = ${s.k}: mean recall against exact search and share of held-out books retrieved, for nprobe from 1 to ${d.nlist}; at nprobe ${cur.nprobe}, recall ${num(cur.recall, 2)} and ${pct(cur.held)} retrieved against ${pct(cur.exactHeld)} for exact search`;
  return `<svg class="ivf-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export const LEGEND_LISTS =
  `<p class="ivf-legend"><span class="ivf-item"><span class="ivf-key ivf-key-on"></span>list scanned</span> <span class="ivf-item"><span class="ivf-key ivf-key-off"></span>list skipped</span> <span class="ivf-item"><span class="ivf-key ivf-key-found"></span>exact top-k items found</span> <span class="ivf-item"><span class="ivf-key ivf-key-missed"></span>exact top-k items missed</span> <span class="ivf-item"><span class="ivf-key ivf-key-held"></span>held-out book's list</span></p>`;

export const LEGEND_CURVE =
  `<p class="ivf-legend"><span class="ivf-item"><span class="ivf-key ivf-key-recall"></span>recall@k against exact search</span> <span class="ivf-item"><span class="ivf-key ivf-key-heldline"></span>held-out book retrieved</span> <span class="ivf-item"><span class="ivf-key ivf-key-exact"></span>same, exact search</span></p>`;

export const CAPTION =
  "Item vectors from implicit ALS (64 dimensions) trained on goodbooks-10k ratings, split into 100 inverted lists by k-means (faiss IVFFlat, inner product). For each of 128 users drawn from the evaluation set, your browser probes the lists in order of centroid score, scores every vector in the probed lists exactly, and compares the result with exact search over all 10,000 books (books the user already rated are excluded from both). The held-out book is the user's last rating of 4 or 5, which training never saw. Prose figures average 10,000 users over 9 runs, so they differ slightly from the 128 users here.";

/** everything inside the figure except the caption, in a fixed order the client fills by part */
export function figureBody(d: IvfData, s: Settings): string {
  const r = queryUser(d, s.user, NPROBES[s.p], s.k);
  const c = curve(d, s.k);
  return [
    controls(d, s),
    `<div class="ivf-readout" data-part="readout" aria-live="polite">${readout(d, s, r, c[s.p])}</div>`,
    `<div data-part="lists">${listsChart(d, s, r)}</div>`,
    LEGEND_LISTS,
    `<div data-part="curve">${curveChart(d, s, c)}</div>`,
    LEGEND_CURVE,
  ].join("");
}
