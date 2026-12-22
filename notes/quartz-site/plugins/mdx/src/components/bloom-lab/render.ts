// Markup for the Bloom filter figure, a static figure: one panel per layout.
// Each panel plots the false-positive rate measured on a simulated filter of
// 2^20 bits at 10 bits per key for every k from 1 to 16, against the standard
// formula (and the exact blocked formula for the blocked layouts), and below
// it draws a 2048-bit filter of the same layout with the probes of one absent
// key circled. The measured points come from data.ts, which
// test/bloom-lab.gen.mjs writes with sweep() from model.ts and the tests check
// against a fresh run; the small filters are built here.

import { esc, num } from "../../shared/format";
import { SWEEPS } from "./data";
import { build, FIGURE_B, FIGURE_SEED, fprStandard, has, KMAX, LAYOUTS, M, probes, Q, theory, wilson, type Filter, type Layout, type Point } from "./model";

/** The k marked in every panel and used for the probe map. */
export const MARK_K = 7;
/** The small filter drawn bit by bit: 32 words of 64 bits. */
export const SMALL = 2048;

const W = 300;
/** The rate axis, log scale: 0.5% to 12%. */
export const YLO = 0.005;
export const YHI = 0.12;
const TICKS = [0.005, 0.01, 0.02, 0.05, 0.1];

const pctf = (p: number) => (p >= 0.1 ? `${num(p * 100, 1)}%` : `${num(p * 100, 2)}%`);
const label = (l: Layout) => LAYOUTS.find((x) => x.id === l)!.label;
const blockOf = (l: Layout) => LAYOUTS.find((x) => x.id === l)!.block;

const CH = { left: 48, right: 8, top: 46, h: 150, bottom: 30 };

export function chart(layout: Layout, pts: Point[], b = FIGURE_B): string[] {
  const pw = W - CH.left - CH.right;
  const x = (kk: number) => CH.left + ((kk - 0.5) / KMAX) * pw;
  const y = (p: number) => CH.top + ((Math.log(YHI) - Math.log(Math.min(YHI, Math.max(p, YLO)))) / (Math.log(YHI) - Math.log(YLO))) * CH.h;
  const parts: string[] = [];
  for (const t of TICKS) {
    parts.push(`<line class="bl-grid" x1="${CH.left}" x2="${W - CH.right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>`);
    parts.push(`<text class="bl-tick" x="${CH.left - 4}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${num(t * 100, t < 0.01 ? 1 : 0)}%</text>`);
  }
  const bottom = CH.top + CH.h;
  parts.push(`<rect class="bl-sel" x="${(x(MARK_K) - pw / KMAX / 2).toFixed(1)}" y="${CH.top}" width="${(pw / KMAX).toFixed(1)}" height="${CH.h}"/>`);
  for (const kk of [1, 4, MARK_K, 10, 13, 16]) {
    parts.push(`<text class="bl-tick${kk === MARK_K ? " bl-cur" : ""}" x="${x(kk).toFixed(1)}" y="${bottom + 15}" text-anchor="middle">${kk}</text>`);
  }
  const path = (f: (kk: number) => number) => {
    const d: string[] = [];
    for (let kk = 1; kk <= KMAX; kk++) d.push(`${kk === 1 ? "M" : "L"}${x(kk).toFixed(1)},${y(f(kk)).toFixed(1)}`);
    return d.join("");
  };
  parts.push(`<path class="bl-std" d="${path((kk) => fprStandard(b, kk))}"/>`);
  if (blockOf(layout)) parts.push(`<path class="bl-blk" d="${path((kk) => theory(layout, b, kk))}"/>`);
  for (const p of pts) {
    const [lo, hi] = wilson(p.fp, p.q);
    const cx = x(p.k).toFixed(1);
    parts.push(`<line class="bl-ci" x1="${cx}" x2="${cx}" y1="${y(hi).toFixed(1)}" y2="${y(lo).toFixed(1)}"/>`);
    parts.push(`<circle class="bl-dot" cx="${cx}" cy="${y(p.fp / p.q).toFixed(1)}" r="2.8"/>`);
  }
  return parts;
}

export interface Probe {
  pos: number;
  set: boolean;
  checked: boolean;
}

export interface Small {
  f: Filter;
  probes: Probe[];
  hit: boolean;
}

/** The small filter and the probes of the query-th absent key. */
export function smallFilter(layout: Layout, b: number, k: number, seed: number, query: number): Small {
  const n = Math.round(SMALL / b);
  const f = build(layout, SMALL, n, k, (seed * 7919 + 17) >>> 0);
  const p = new Int32Array(KMAX);
  const x = n + query;
  const hit = has(f, x, p);
  probes(layout, SMALL, k, f.sd, x, p);
  const out: Probe[] = [];
  let open = true;
  for (let i = 0; i < k; i++) {
    const set = ((f.bits[p[i] >>> 5] >>> (p[i] & 31)) & 1) === 1;
    out.push({ pos: p[i], set, checked: open });
    if (!set) open = false;
  }
  return { f, probes: out, hit };
}

const MAP_C = 4;
const MAP_TOP = CH.top + CH.h + CH.bottom + 16;

export function bitmap(layout: Layout, s: Small): string[] {
  const cols = 64;
  const rows = SMALL / cols;
  const c = MAP_C;
  const L = { left: Math.round((W - cols * c) / 2), top: MAP_TOP };
  const parts: string[] = [];
  parts.push(`<rect class="bl-bg" x="${L.left.toFixed(1)}" y="${L.top}" width="${(cols * c).toFixed(1)}" height="${(rows * c).toFixed(1)}"/>`);
  // the set bits as one path, a run of adjacent set bits in a row as one rectangle
  const bit = (i: number) => (s.f.bits[i >>> 5] >>> (i & 31)) & 1;
  const d: string[] = [];
  for (let row = 0; row < rows; row++) {
    for (let j = 0; j < cols; ) {
      if (!bit(row * cols + j)) {
        j++;
        continue;
      }
      let k = j;
      while (k < cols && bit(row * cols + k)) k++;
      d.push(`M${L.left + j * c} ${L.top + row * c}h${(k - j) * c}v${c}h${-(k - j) * c}z`);
      j = k;
    }
  }
  parts.push(`<path class="bl-one" d="${d.join("")}"/>`);
  const lineEvery = layout === "blocked512" ? 8 : layout === "blocked64" ? 1 : 0;
  if (lineEvery) {
    for (let r = lineEvery; r < rows; r += lineEvery) {
      parts.push(`<line class="bl-blockline" x1="${L.left.toFixed(1)}" x2="${(L.left + cols * c).toFixed(1)}" y1="${(L.top + r * c).toFixed(1)}" y2="${(L.top + r * c).toFixed(1)}"/>`);
    }
  }
  if (layout === "partitioned") {
    const w = Math.floor(SMALL / s.probes.length);
    for (let i = 1; i < s.probes.length; i++) {
      const pos = i * w;
      const xx = L.left + (pos % cols) * c;
      const yy = L.top + Math.floor(pos / cols) * c;
      parts.push(`<path class="bl-blockline" d="M${xx.toFixed(1)},${(yy + c).toFixed(1)}V${yy.toFixed(1)}H${(L.left + cols * c).toFixed(1)}M${L.left.toFixed(1)},${(yy + c).toFixed(1)}H${xx.toFixed(1)}"/>`);
    }
  }
  for (const p of s.probes) {
    const cx = L.left + (p.pos % cols) * c + c / 2;
    const cy = L.top + Math.floor(p.pos / cols) * c + c / 2;
    const cls = !p.checked ? "bl-probe-skip" : p.set ? "bl-probe-hit" : "bl-probe-miss";
    parts.push(`<circle class="${cls}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(c * 1.05).toFixed(1)}"/>`);
  }
  return parts;
}

/** Where one absent key's probes land: distinct 64-bit words and 512-bit lines. */
export function spread(s: Small): { words: number; lines: number } {
  return { words: new Set(s.probes.map((p) => p.pos >>> 6)).size, lines: new Set(s.probes.map((p) => p.pos >>> 9)).size };
}

export function panel(layout: Layout, pts: Point[] = SWEEPS[layout]): string {
  const at = pts[MARK_K - 1];
  const rate = at.fp / at.q;
  const ratio = rate / fprStandard(FIGURE_B, MARK_K);
  const s = smallFilter(layout, FIGURE_B, MARK_K, FIGURE_SEED, 0);
  const { words, lines } = spread(s);
  const H = MAP_TOP + (SMALL / 64) * MAP_C + 4;
  const parts = [
    `<text class="bl-title" x="0" y="17">${esc(label(layout))}</text>`,
    `<text class="bl-note" x="0" y="35">k = ${MARK_K}: ${pctf(rate)}, ${num(ratio, 2)} × standard</text>`,
    ...chart(layout, pts),
    `<text class="bl-note" x="${W / 2}" y="${MAP_TOP - 6}" text-anchor="middle">one absent key: ${words} word${words === 1 ? "" : "s"}, ${lines} line${lines === 1 ? "" : "s"}</text>`,
    ...bitmap(layout, s),
  ];
  const minK = pts.reduce((a, p) => (p.fp < a.fp ? p : a)).k;
  const aria = `${label(layout)}: measured false-positive rate against k at ${FIGURE_B} bits per key, lowest at k = ${minK}; at k = ${MARK_K} it is ${pctf(rate)}, ${num(ratio, 2)} times the standard formula. Below, a ${SMALL}-bit filter of this layout, one 64-bit word per row, in which one absent key's ${MARK_K} probes fall in ${words} of 32 words and ${lines} of 4 cache lines${s.hit ? " and all find a 1, a false positive" : ""}.`;
  return `<svg class="bl-chart" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

export interface Props {
  seed?: number;
}

export function render(_props: Props = {}): string {
  return [
    `<figure class="bl">`,
    `<div class="bl-legend" aria-hidden="true"><span class="bl-key bl-key-dot">measured, with 95% interval</span><span class="bl-key bl-key-std">(1 − e<sup>−k/b</sup>)<sup>k</sup></span><span class="bl-key bl-key-blk">blocked formula</span><span class="bl-key bl-key-one">bit set to 1</span><span class="bl-key bl-key-hit">probe finds 1</span><span class="bl-key bl-key-miss">probe finds 0</span><span class="bl-key bl-key-skip">not read</span></div>`,
    `<div class="bl-panels">${LAYOUTS.map((l) => panel(l.id)).join("")}</div>`,
    `<p class="bl-axisnote">Upper plots: false-positive rate (log scale) against the number of hash functions k, at ${FIGURE_B} bits per key. Lower maps: a ${SMALL}-bit filter of the same layout, one 64-bit word per row, a 512-bit cache line every 8 rows.</p>`,
    `<figcaption>Simulation. Each measured point builds a filter of 2<sup>20</sup> bits holding ${Math.round(M / FIGURE_B).toLocaleString("en-US")} integer keys and queries ${Q.toLocaleString("en-US")} integers that were not inserted; the hashes are seeded 32-bit mixing functions, not the pageview data. The blocked formula is the Poisson-weighted rate of Putze, Sanders and Singler with each block's fill treated exactly. Every map circles the ${MARK_K} probes of the same absent key; a lookup stops at the first probe that finds 0.</figcaption>`,
    `</figure>`,
  ].join("");
}
