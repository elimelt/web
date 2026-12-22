// Markup for the prefetch distance figure, drawn whole at build time from the
// recorded medians. Several work values give one small chart each; one work
// value with several hints gives one chart with a line per hint, a marked
// distance and a table of each hint's time there.

import { esc } from "../../shared/format";
import {
  best,
  bufferFloor,
  curve,
  derive,
  HINT_INSN,
  hot,
  LATENCY,
  mowry,
  preset,
  workList,
  type Preset,
} from "./model";

export interface Props {
  pages?: unknown;
  /** One work value, or several separated by commas for small multiples. */
  work?: unknown;
  hints?: unknown;
  /** A distance to mark on a single chart. */
  distance?: unknown;
}

export interface Geo {
  W: number;
  H: number;
  M: { left: number; right: number; top: number; bottom: number };
  small: boolean;
}
export const WIDE: Geo = { W: 640, H: 250, M: { left: 52, right: 14, top: 12, bottom: 38 }, small: false };
export const SMALL: Geo = { W: 320, H: 210, M: { left: 40, right: 8, top: 12, bottom: 34 }, small: true };
export const W = WIDE.W;

const f = (x: number): string => x.toFixed(1);
export const ns = (x: number): string => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));

// x is log2 of the distance; "none" (D = 0) sits one and a half steps left of 1.
const NONE = -1.5;
const X_HI = 12.4;
export const xAt = (g: Geo, d: number): number => {
  const v = d === 0 ? NONE : Math.log2(d);
  return g.M.left + 6 + ((v - NONE) / (X_HI - NONE)) * (g.W - g.M.left - g.M.right - 12);
};
export const xPos = (d: number): number => xAt(WIDE, d);

const Y_TICKS = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];

export function yRange(p: Preset): [number, number] {
  const vals = p.hints.flatMap((h) => curve(p, h).rows.flatMap((r) => [r[2], r[3]]));
  const lo = Math.min(...vals, bufferFloor(p), hot(p)) * 0.8;
  const hi = Math.max(...vals) * 1.15;
  return [lo, hi];
}

export function chartSvg(p: Preset, g: Geo = WIDE, mark?: number): string {
  const [lo, hi] = yRange(p);
  const plotH = g.H - g.M.top - g.M.bottom;
  const x = (d: number) => xAt(g, d);
  const y = (v: number) => g.M.top + (1 - (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * plotH;
  const label = `Nanoseconds per element against prefetch distance, ${p.work} rounds of work per element, ${p.pages === "2m" ? "2 MB" : "4 KB"} pages`;
  const out: string[] = [`<svg viewBox="0 0 ${g.W} ${g.H}" class="pd-chart${g.small ? " pd-small" : ""}" role="img" aria-label="${esc(label)}">`];
  for (const v of Y_TICKS) {
    if (v < lo || v > hi) continue;
    const yy = f(y(v));
    out.push(`<line class="pd-grid" x1="${g.M.left}" x2="${g.W - g.M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="pd-tick" x="${g.M.left - 5}" y="${f(y(v) + 4)}" text-anchor="end">${v}</text>`);
  }
  for (const t of g.small ? [0, 1, 16, 256, 4096] : [0, 1, 4, 16, 64, 256, 1024, 4096]) {
    const minor = t === 4 || t === 256 ? " pd-minor" : "";
    out.push(`<text class="pd-tick${g.small ? "" : minor}" x="${f(x(t))}" y="${g.H - g.M.bottom + 16}" text-anchor="middle">${t === 0 ? "none" : t}</text>`);
  }
  out.push(`<text class="pd-axis" x="${g.M.left + (g.W - g.M.left - g.M.right) / 2}" y="${g.H - 3}" text-anchor="middle">${g.small ? "distance D" : "prefetch distance D (elements ahead)"}</text>`);
  const ym = g.M.top + plotH / 2;
  out.push(`<text class="pd-axis" x="12" y="${f(ym)}" text-anchor="middle" transform="rotate(-90 12 ${f(ym)})">ns per element</text>`);

  // Floors: the compute time with the data in L1, and L / C.
  const floors: [number, string, string][] = [
    [hot(p), "pd-floor-hot", `data in L1 ${ns(hot(p))}`],
    [bufferFloor(p), "pd-floor-fb", `L / 16 = ${ns(bufferFloor(p))}`],
  ];
  // When the two floors are close, the lower one's label goes under its line.
  const lower = floors[0][0] <= floors[1][0] ? 0 : 1;
  const close = Math.abs(y(floors[0][0]) - y(floors[1][0])) < 16;
  floors.forEach(([v, cls, text], i) => {
    if (v < lo || v > hi) return;
    const below = close && i === lower;
    out.push(`<line class="pd-floor ${cls}" x1="${g.M.left}" x2="${g.W - g.M.right}" y1="${f(y(v))}" y2="${f(y(v))}"/>`);
    out.push(`<text class="pd-note" x="${g.W - g.M.right - 2}" y="${f(below ? y(v) + 12 : y(v) - 4)}" text-anchor="end">${esc(text)}</text>`);
  });
  // Mowry's distance, where the lead time first covers L.
  const dm = mowry(p);
  if (dm <= 4096) {
    const xx = x(dm);
    const left = xx > (g.M.left + g.W - g.M.right) / 2;
    out.push(`<line class="pd-mowry" x1="${f(xx)}" x2="${f(xx)}" y1="${g.M.top}" y2="${g.H - g.M.bottom}"/>`);
    out.push(`<text class="pd-note" x="${f(xx + (left ? -4 : 4))}" y="${g.M.top + 11}" text-anchor="${left ? "end" : "start"}">D* = ${dm}</text>`);
  }
  if (mark !== undefined) {
    const xx = f(x(mark));
    out.push(`<line class="pd-mark" x1="${xx}" x2="${xx}" y1="${g.M.top}" y2="${g.H - g.M.bottom}"/>`);
  }

  // Series, the primary hint drawn last so it sits on top.
  for (const h of [...p.hints].reverse()) {
    const rows = curve(p, h).rows;
    out.push(`<g class="pd-series pd-h${h}">`);
    if (h === p.hints[0]) {
      for (const r of rows) out.push(`<line class="pd-range" x1="${f(x(r[0]))}" x2="${f(x(r[0]))}" y1="${f(y(r[2]))}" y2="${f(y(r[3]))}"/>`);
    }
    out.push(`<polyline points="${rows.map((r) => `${f(x(r[0]))},${f(y(r[1]))}`).join(" ")}"/>`);
    for (const r of rows) out.push(`<circle cx="${f(x(r[0]))}" cy="${f(y(r[1]))}" r="${g.small ? 2.4 : 3}"/>`);
    out.push(`</g>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

/** One line under a small chart: the compute floor, Mowry's distance and the best measured distance. */
export function summary(p: Preset): string {
  const h = p.hints[0];
  const [d, t] = best(p, h);
  const x = derive(p, h, d);
  const base = curve(p, h).rows[0][1];
  return `c = ${ns(hot(p))} ns, D* = ${mowry(p)}; no prefetch ${ns(base)} ns, best D = ${d} at <b>${ns(t)} ns</b> (${x ? x.speedup.toFixed(2) : "?"}×)`;
}

/** Each hint's time at one distance, its speedup over no prefetch, and its own best distance. */
export function hintTable(p: Preset, d: number): string {
  const L = LATENCY[p.pages];
  const rows = p.hints
    .map((h) => {
      const x = derive(p, h, d);
      const [bd, bt] = best(p, h);
      const at = x ? `${ns(x.t)} (${ns(x.lo)} to ${ns(x.hi)})` : "not measured";
      return `<tr><th scope="row"><i class="pd-key pd-h${h}"></i><code>${HINT_INSN[h]}</code></th><td>${at}</td><td>${x ? `${x.speedup.toFixed(2)}×` : ""}</td><td>${x ? (L / x.t).toFixed(1) : ""}</td><td>${bd}, ${ns(bt)}</td></tr>`;
    })
    .join("");
  return `<table class="pd-table"><thead><tr><th scope="col">Hint</th><th scope="col">ns at D = ${d}</th><th scope="col">vs. none</th><th scope="col">L / t</th><th scope="col">Best D, ns</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function render(props: Props = {}): string {
  const works = workList(props.work);
  const presets = works.map((w) => preset({ pages: props.pages, work: w, hints: props.hints }));
  const p0 = presets[0];
  const pagesText = p0.pages === "2m" ? "2 MB pages" : "4 KB pages";
  const multi = presets.length > 1;
  let key =
    p0.hints.map((h) => `<span><i class="pd-key pd-h${h}"></i>${HINT_INSN[h]}${h === p0.hints[0] ? ", median and range" : ""}</span>`).join("") +
    `<span><i class="pd-key pd-key-floor"></i>floors: data in L1 (c) and L / C</span><span><i class="pd-key pd-key-mowry"></i>D* = ⌈L / c⌉</span>`;
  let body: string;
  if (multi) {
    body = `<div class="pd-panels">${presets
      .map((p) => `<section class="pd-panel" data-work="${p.work}"><p class="pd-title"><b>W = ${p.work}</b>: ${summary(p)}</p>${chartSvg(p, SMALL)}</section>`)
      .join("")}</div>`;
  } else {
    const ds = curve(p0, p0.hints[0]).rows.map((r) => r[0]);
    const asked = Number(props.distance);
    const d = ds.includes(asked) && asked > 0 ? asked : best(p0, p0.hints[0])[0];
    key += `<span><i class="pd-key pd-key-mark"></i>D = ${d}</span>`;
    body = chartSvg(p0, WIDE, d) + (p0.hints.length > 1 ? hintTable(p0, d) : `<p class="pd-title"><b>W = ${p0.work}</b>: ${summary(p0)}</p>`);
  }
  return `<figure class="pd">
<p class="pd-keys">${key}</p>
${body}
<figcaption>Measured, not simulated: sum += mix(a[idx[i]], W) with W rounds of multiply and shift per element and a prefetch of a[idx[i + D]], on a 4 GiB array with ${pagesText} in a KVM guest on an Emerald Rapids Xeon. Each point is the median of 12 runs. L = ${f(LATENCY[p0.pages])} ns is the single-chain miss latency measured on the same VM; c is the time per element when the array fits in L1, and C = 16 fill buffers.${multi ? " Each panel has its own vertical scale." : ""}</figcaption>
</figure>`;
}
