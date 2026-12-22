// Markup for the slowdown-by-size chart, a static figure. One copy shows a few
// policies at the loads its paragraph discusses, one panel per load, all on
// the same y axis. The legend sits under the panels so long policy names wrap
// without moving the plots. Each point's tooltip gives the bucket's sizes.

import { esc } from "../../shared/format";
import { BUCKETS, ceiling, LOADS, NAMES, POLICIES, series } from "./model";

export interface Props {
  policies?: string;
  /** The loads to draw, one panel each: "0.5,0.9". */
  loads?: string;
  /** A single load; used when loads is absent. */
  rho?: number;
  caption?: string;
}

export interface State {
  policies: string[];
  loads: string[];
  top: number;
}

export function stateFrom(props: Props): State {
  const policies = (props.policies ?? "fifo,ps,srpt")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => POLICIES.includes(p))
    .slice(0, 5);
  const asked = props.loads !== undefined ? props.loads.split(",").map((l) => l.trim()) : typeof props.rho === "number" ? [String(props.rho)] : [];
  const loads = LOADS.filter((l) => asked.includes(l));
  const list = policies.length ? policies : ["ps"];
  return { policies: list, loads: loads.length ? loads : [LOADS[LOADS.length - 1]], top: ceiling(list) };
}

/** Chart geometry: one wide panel, or narrow panels side by side. */
export interface Frame {
  W: number;
  H: number;
  M: { left: number; right: number; top: number; bottom: number };
  narrow: boolean;
}

// The left margin holds "100k" and the rotated axis title side by side at the
// phone font sizes (17 and 15 units).
export const WIDE: Frame = { W: 640, H: 270, M: { left: 60, right: 12, top: 26, bottom: 44 }, narrow: false };
// A narrow panel is drawn at about its own width in viewBox units on a page
// and on a phone (where the panels stack), so it needs no phone font sizes.
export const NARROW: Frame = { W: 320, H: 250, M: { left: 50, right: 8, top: 26, bottom: 44 }, narrow: true };
const Y_TITLE_X = 14;
// Bucket labels kept when space is short: 10, 30, 50, 70, 90, 99, 99.9.
const KEEP = [0, 2, 4, 6, 8, 10, 11];
const COLORS = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)", "var(--fig-red)"];

const sig = (v: number): string => (v >= 100 ? Math.round(v).toLocaleString("en-US") : v >= 10 ? v.toFixed(1) : v.toFixed(2));
const secs = (v: number): string => (v < 1 ? `${+(v * 1000).toPrecision(2)} ms` : `${+v.toPrecision(2)} s`);
const short = (v: number): string => (v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(v));

export function chartSvg(s: State, load: string, f: Frame = WIDE): string {
  const { W, H, M } = f;
  const n = BUCKETS.length;
  const x = (i: number) => M.left + ((i + 0.5) / n) * (W - M.left - M.right);
  const y = (v: number) => M.top + (1 - Math.log10(Math.max(v, 1)) / Math.log10(s.top)) * (H - M.top - M.bottom);
  const parts: string[] = [];
  parts.push(`<text class="sbs-title" x="${M.left}" y="15">load ρ = ${load}</text>`);
  // Grid and y labels at powers of ten.
  for (let e = 0; 10 ** e <= s.top; e++) {
    const v = 10 ** e;
    parts.push(`<line class="sbs-grid" x1="${M.left}" x2="${W - M.right}" y1="${y(v)}" y2="${y(v)}"/>`);
    parts.push(`<text class="sbs-ylab" x="${M.left - 6}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`);
  }
  // x labels: the bucket's upper size percentile. A wide chart drops every
  // other label on phones; a narrow one keeps only those from the start.
  BUCKETS.forEach((b, i) => {
    const keep = [1, 3, 5, 7, 9, 11, 12].includes(i);
    if (f.narrow && !KEEP.includes(i)) return;
    const thin = !f.narrow && !keep ? " sbs-thin" : "";
    parts.push(`<text class="sbs-xlab${thin}" x="${x(i)}" y="${H - M.bottom + 16}" text-anchor="middle">${b.pct[1]}</text>`);
  });
  const xTitle = f.narrow ? "job size percentile (larger jobs right)" : "job size percentile (bucket's upper edge; larger jobs to the right)";
  parts.push(`<text class="sbs-axis" x="${(M.left + W - M.right) / 2}" y="${H - 6}" text-anchor="middle">${xTitle}</text>`);
  parts.push(`<text class="sbs-axis" transform="translate(${Y_TITLE_X} ${(M.top + H - M.bottom) / 2}) rotate(-90)" text-anchor="middle">mean slowdown</text>`);
  // The processor-sharing reference: every size has slowdown 1/(1 - rho).
  const fair = 1 / (1 - Number(load));
  parts.push(`<line class="sbs-fair" x1="${M.left}" x2="${W - M.right}" y1="${y(fair)}" y2="${y(fair)}"/>`);
  parts.push(`<text class="sbs-fairlab" x="${W - M.right - 4}" y="${y(fair) - 5}" text-anchor="end">1/(1−ρ) = ${sig(fair)}</text>`);
  s.policies.forEach((p, k) => {
    const d = series(load, p)!;
    const pts = d.map(([m], i) => `${x(i).toFixed(1)},${y(m).toFixed(1)}`).join(" ");
    const bars = d
      .map(([, lo, hi], i) => (hi / lo > 1.05 ? `<line x1="${x(i)}" x2="${x(i)}" y1="${y(lo)}" y2="${y(hi)}"/>` : ""))
      .join("");
    const dots = d
      .map(([m, lo, hi], i) => {
        const b = BUCKETS[i];
        const t = `${NAMES[p]} at load ${load}: jobs ${secs(b.size[0])} to ${secs(b.size[1])} (size percentile ${b.pct[0]} to ${b.pct[1]}), mean slowdown ${sig(m)} (seeds ${sig(lo)} to ${sig(hi)})`;
        return `<circle cx="${x(i).toFixed(1)}" cy="${y(m).toFixed(1)}" r="${f.narrow ? 2.6 : 3.2}"><title>${esc(t)}</title></circle>`;
      })
      .join("");
    parts.push(`<g class="sbs-series" style="--c:${COLORS[k]}"><polyline points="${pts}"/><g class="sbs-err">${bars}</g>${dots}</g>`);
  });
  const cls = f.narrow ? "sbs-chart sbs-narrow" : "sbs-chart";
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mean slowdown by job size at load ${load}">${parts.join("")}</svg>`;
}

export function legendHtml(s: State): string {
  return s.policies
    .map((p, k) => `<span class="sbs-key"><i style="background:${COLORS[k]}"></i>${esc(NAMES[p])}</span>`)
    .join("");
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const f = s.loads.length > 1 ? NARROW : WIDE;
  const panels = s.loads.map((l) => `<div class="sbs-panel">${chartSvg(s, l, f)}</div>`).join("");
  return `<figure class="sbs">
<div class="sbs-panels" style="--n:${s.loads.length}">${panels}</div>
<div class="sbs-legend">${legendHtml(s)}<span class="sbs-key sbs-key-fair"><i></i>PS: 1/(1−ρ) for every size</span></div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
