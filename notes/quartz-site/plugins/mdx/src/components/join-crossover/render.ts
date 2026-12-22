// Markup for the join crossover figures, drawn entirely at build time from the
// recorded summary. "measured": one small log-log chart per table (three
// sizes, two physical orders) of the three forced join methods' median times,
// with the measured nested loop to hash join crossover marked. "planner": for
// the same six tables, a strip per row of the measured-fastest method at each
// k and of the planner's pick at random_page_cost 4 and 1.1, with picks that
// differ from the fastest outlined and each row's crossover marked.

import { esc, num } from "../../shared/format";
import {
  costOf,
  crossover,
  fastest,
  ks,
  LABELS,
  LAYOUTS,
  matches,
  METHODS,
  pick,
  presetKey,
  SCALES,
  timed,
  timeOf,
  type Layout,
  type Method,
  type Preset,
  type Rpc,
} from "./model";

export interface Props {
  preset?: unknown;
}

const log = Math.log10;
const f1 = (v: number) => v.toFixed(1);

export function short(v: number): string {
  if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${+(v / 1e3).toFixed(1)}k`;
  return `${+v.toFixed(v < 10 ? 1 : 0)}`;
}

export function ms(v: number): string {
  if (v >= 1000) return `${num(v / 1000, v >= 10000 ? 1 : 2)} s`;
  if (v >= 10) return `${num(v, 0)} ms`;
  return `${num(v, v >= 1 ? 1 : 2)} ms`;
}

export const SCALE_LABEL = (s: string) => `${short(+s)} orders`;
export const LAYOUT_LABEL: Record<Layout, string> = { rand: "random order", clu: "clustered by cust_id" };

/** Font sizes of the SVG text classes in viewBox units: desktop, phone (style.scss). */
export const FONT = { "jx-tick": [11, 11], "jx-note": [11, 11], "jx-row": [11, 17], "jx-head": [11.5, 17], "jx-ptick": [10, 16] } as const;

// ---- measured: one small chart per table ----------------------------------

export const PW = 320;
export const PH = 190;
export const PM = { left: 46, right: 10, top: 16, bottom: 30 };

/** The k at which hash join's measured time falls below nested loop's, or undefined. */
export const measuredSwitch = (scale: string, layout: Layout) => crossover(ks(scale, layout), timeOf(scale, layout), "nestloop", "hash");

export function panelScales(scale: string, layout: Layout) {
  const pts = ks(scale, layout);
  const kmin = pts[0];
  const kmax = pts[pts.length - 1];
  const x = (k: number) => PM.left + 4 + ((log(k) - log(kmin)) / (log(kmax) - log(kmin))) * (PW - PM.left - PM.right - 8);
  const vals: number[] = [];
  for (const m of METHODS) for (const k of pts) {
    const p = timed(scale, layout, m, k);
    if (p) vals.push(p.min, p.max);
  }
  const lo = Math.floor(log(Math.min(...vals)));
  const hi = Math.ceil(log(Math.max(...vals)));
  const y = (v: number) => PM.top + (1 - (log(v) - lo) / Math.max(1, hi - lo)) * (PH - PM.top - PM.bottom);
  const yTicks: number[] = [];
  for (let e = lo; e <= hi; e++) yTicks.push(10 ** e);
  const xTicks = pts.filter((k) => Number.isInteger(log(k)));
  return { x, y, yTicks, xTicks, pts };
}

const yTick = (t: number) => (t >= 1000 ? `${short(t / 1000)} s` : `${t >= 1 ? t : t.toFixed(t >= 0.1 ? 1 : 2)} ms`);

export function panel(scale: string, layout: Layout): string {
  const { x, y, yTicks, xTicks, pts } = panelScales(scale, layout);
  const bottom = PH - PM.bottom;
  const out: string[] = [
    `<svg viewBox="0 0 ${PW} ${PH}" class="jx-chart" role="img" aria-label="${esc(
      `Measured time of each join method against k, ${SCALE_LABEL(scale)}, ${LAYOUT_LABEL[layout]}`,
    )}">`,
  ];
  for (const t of yTicks) {
    const yy = f1(y(t));
    out.push(`<line class="jx-grid" x1="${PM.left}" x2="${PW - PM.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="jx-tick" x="${PM.left - 5}" y="${f1(y(t) + 3.5)}" text-anchor="end">${yTick(t)}</text>`);
  }
  for (const k of xTicks) out.push(`<text class="jx-tick" x="${f1(x(k))}" y="${bottom + 14}" text-anchor="middle">${short(k)}</text>`);
  out.push(`<text class="jx-tick" x="${f1((PM.left + PW - PM.right) / 2)}" y="${PH - 3}" text-anchor="middle">k, customers kept</text>`);
  const sw = measuredSwitch(scale, layout);
  if (sw !== undefined) {
    const sx = f1(x(sw));
    out.push(`<line class="jx-switch" x1="${sx}" x2="${sx}" y1="${PM.top - 4}" y2="${bottom}"/>`);
    const right = x(sw) > PW - 80;
    out.push(`<text class="jx-note" x="${f1(x(sw) + (right ? -4 : 4))}" y="${PM.top + 4}" text-anchor="${right ? "end" : "start"}">k ≈ ${short(sw)}</text>`);
  } else {
    out.push(`<text class="jx-note" x="${PW - PM.right}" y="${PM.top + 4}" text-anchor="end">no crossover</text>`);
  }
  for (const m of METHODS) {
    const drawn = pts.flatMap((k) => {
      const p = timed(scale, layout, m, k);
      return p ? [p] : [];
    });
    const whiskers = drawn
      .filter((p) => p.max / p.min > 1.05)
      .map((p) => `<line class="jx-whisker" x1="${f1(x(p.k))}" x2="${f1(x(p.k))}" y1="${f1(y(p.min))}" y2="${f1(y(p.max))}"/>`);
    out.push(
      `<g class="jx-series jx-${m}">${whiskers.join("")}<polyline points="${drawn.map((p) => `${f1(x(p.k))},${f1(y(p.median))}`).join(" ")}"/>${drawn
        .map((p) => `<circle cx="${f1(x(p.k))}" cy="${f1(y(p.median))}" r="2.2"/>`)
        .join("")}</g>`,
    );
  }
  out.push(`</svg>`);
  return out.join("");
}

function measuredFigure(): string {
  const cells = SCALES.flatMap((scale) =>
    LAYOUTS.map(
      (layout) =>
        `<div class="jx-panel"><p class="jx-ptitle"><b>${esc(SCALE_LABEL(scale))}</b>, ${esc(LAYOUT_LABEL[layout])}</p>${panel(scale, layout)}</div>`,
    ),
  );
  const keys = METHODS.map((m) => `<li><span class="jx-swatch jx-${m}"></span>${esc(LABELS[m])}</li>`).join("");
  return `<ul class="jx-legend">${keys}<li><span class="jx-dash"></span>hash join overtakes nested loop</li></ul><div class="jx-grid-panels">${cells.join("")}</div>
<figcaption>Measured: execution time of one join, customers ⋈ orders on cust_id, against the number of customers the filter keeps (k), on PostgreSQL 16. Each method was forced by turning the other two off; points are medians of 5 warm-cache runs (3 above 2 s), and whiskers span the fastest and slowest run. The dashed line is the crossover, interpolated on log k. Log-log; each chart has its own time axis.</figcaption>`;
}

// ---- planner: picks against the fastest method -----------------------------

export const W = 640;
export const LEFT = 64;
const RIGHT = 6;
const COLGAP = 14;
const STRIP = 15;
const STRIP_GAP = 4;
const HEAD = 22;
const BLOCK_GAP = 10;
const TOP = 20;
export const K_MAX = 1e6;

/** The planner chart is drawn twice: at page width with the two table
 * layouts side by side, and narrow for a phone with them stacked, so that
 * its strips and labels keep a readable size there. CSS shows one. */
export interface PlannerGeom {
  name: "wide" | "narrow";
  w: number;
  cols: 1 | 2;
}
export const PLANNER_WIDE: PlannerGeom = { name: "wide", w: W, cols: 2 };
export const PLANNER_NARROW: PlannerGeom = { name: "narrow", w: 360, cols: 1 };
/** Font sizes of the narrow chart's text classes in viewBox units (style.scss). */
export const FONT_NARROW = { "jx-row": 12, "jx-head": 12.5, "jx-ptick": 11.5 } as const;

const colW = (g: PlannerGeom) => (g.w - LEFT - RIGHT - (g.cols - 1) * COLGAP) / g.cols;
const colX = (g: PlannerGeom, c: number) => LEFT + (g.cols === 1 ? 0 : c * (colW(g) + COLGAP));
/** x of k in column c, on a log axis from 1 to a million customers. */
export const kx = (c: number, k: number, g: PlannerGeom = PLANNER_WIDE) => colX(g, c) + 3 + (log(k) / log(K_MAX)) * (colW(g) - 6);

export const ROWS: { key: "fastest" | Rpc; label: string }[] = [
  { key: "fastest", label: "fastest" },
  { key: "4", label: "rpc 4" },
  { key: "1.1", label: "rpc 1.1" },
];

const blockH = HEAD + ROWS.length * STRIP + (ROWS.length - 1) * STRIP_GAP + BLOCK_GAP;
export const PLANNER_H = TOP + SCALES.length * blockH + 40;
/** In the narrow chart each layout gets a heading line and its own run of blocks. */
const LAYOUT_HEAD = 20;
const plannerH = (g: PlannerGeom) => (g.cols === 2 ? PLANNER_H : LAYOUTS.length * (LAYOUT_HEAD + SCALES.length * blockH) + 40);

/** The method a row shows at k, and the crossover it implies. */
export function rowMethod(key: "fastest" | Rpc, scale: string, layout: Layout, k: number): Method {
  return key === "fastest" ? fastest(scale, layout, k).method : pick(key, scale, layout, k).method;
}

export function rowSwitch(key: "fastest" | Rpc, scale: string, layout: Layout): number | undefined {
  const pts = ks(scale, layout);
  return key === "fastest" ? crossover(pts, timeOf(scale, layout), "nestloop", "hash") : crossover(pts, costOf(key, scale, layout), "nestloop", "hash");
}

export function plannerSvg(g: PlannerGeom = PLANNER_WIDE): string {
  const H = plannerH(g);
  const out: string[] = [
    `<svg viewBox="0 0 ${g.w} ${H}" class="jx-picks jx-picks-${g.name}" style="aspect-ratio: ${g.w} / ${H}" role="img" aria-label="For each table and each k, the measured-fastest join method and the planner's pick at random_page_cost 4 and 1.1">`,
  ];
  // where each (layout, scale) block starts: side by side, or stacked by layout
  const blockTop = (li: number, b: number) => (g.cols === 2 ? TOP + b * blockH : TOP + li * (LAYOUT_HEAD + SCALES.length * blockH) + b * blockH);
  const col = (li: number) => (g.cols === 2 ? li : 0);
  LAYOUTS.forEach((layout, li) => {
    if (g.cols === 2) out.push(`<text class="jx-head" x="${f1(colX(g, li) + colW(g) / 2)}" y="${TOP - 6}" text-anchor="middle">${esc(LAYOUT_LABEL[layout])}</text>`);
    else out.push(`<text class="jx-head" x="${f1(colX(g, 0) + colW(g) / 2)}" y="${blockTop(li, 0) - 6}" text-anchor="middle">${esc(LAYOUT_LABEL[layout])}</text>`);
  });
  LAYOUTS.forEach((layout, li) => {
    const c = col(li);
    SCALES.forEach((scale, b) => {
      const top = blockTop(li, b);
      if (li === 0 || g.cols === 1) out.push(`<text class="jx-head" x="0" y="${top + HEAD - 6}">${esc(SCALE_LABEL(scale))}</text>`);
      ROWS.forEach((row, ri) => {
        const ry = top + HEAD + ri * (STRIP + STRIP_GAP);
        if (li === 0 || g.cols === 1) out.push(`<text class="jx-row" x="${LEFT - 6}" y="${ry + STRIP - 3}" text-anchor="end">${esc(row.label)}</text>`);
        const pts = ks(scale, layout);
        const edges = pts.map((k, i) => [
          i === 0 ? kx(c, k, g) - 6 : (kx(c, pts[i - 1], g) + kx(c, k, g)) / 2,
          i === pts.length - 1 ? kx(c, k, g) + 6 : (kx(c, k, g) + kx(c, pts[i + 1], g)) / 2,
        ]);
        pts.forEach((k, i) => {
          const m = rowMethod(row.key, scale, layout, k);
          const miss = row.key !== "fastest" && m !== fastest(scale, layout, k).method;
          const [a, z] = edges[i];
          out.push(
            `<rect class="jx-cell jx-${m}${miss ? " jx-miss" : ""}" x="${f1(a + 0.5)}" y="${ry}" width="${f1(z - a - 1)}" height="${STRIP}"><title>${esc(
              `${SCALE_LABEL(scale)}, ${LAYOUT_LABEL[layout]}, k = ${k.toLocaleString("en-US")}: ${row.key === "fastest" ? "fastest is" : `random_page_cost ${row.key} picks`} ${LABELS[m]}${miss ? `, ${ms(pick(row.key as Rpc, scale, layout, k).ms)} against ${ms(fastest(scale, layout, k).ms)}` : ""}`,
            )}</title></rect>`,
          );
        });
        const sw = rowSwitch(row.key, scale, layout);
        if (sw !== undefined) {
          const sx = kx(c, sw, g);
          out.push(`<path class="jx-mark" d="M${f1(sx)},${f1(ry - 2.5)}V${f1(ry + STRIP + 2.5)}"/>`);
        }
      });
    });
  });
  const axisY = H - 34;
  for (let c = 0; c < g.cols; c++) {
    for (const k of [1, 100, 1e4, 1e6]) {
      const anchor = k === 1 ? "start" : k === K_MAX ? "end" : "middle";
      const dx = k === 1 ? -3 : k === K_MAX ? 3 : 0;
      out.push(`<text class="jx-ptick" x="${f1(kx(c, k, g) + dx)}" y="${axisY + 8}" text-anchor="${anchor}">${short(k)}</text>`);
    }
  }
  out.push(`<text class="jx-ptick" x="${f1(g.w / 2 + LEFT / 2)}" y="${H - 5}" text-anchor="middle">k, customers kept</text>`);
  out.push(`</svg>`);
  return out.join("");
}

export function plannerSummary(): string {
  const d = matches("4");
  const t = matches("1.1");
  return `The planner picks the measured-fastest method at ${d.hit} of ${d.of} points with random_page_cost 4 and at ${t.hit} of ${t.of} with 1.1.`;
}

function plannerFigure(): string {
  const keys = METHODS.map((m) => `<li><span class="jx-swatch jx-${m}"></span>${esc(LABELS[m])}</li>`).join("");
  return `<ul class="jx-legend">${keys}<li><span class="jx-missbox"></span>pick slower than the fastest</li><li><span class="jx-tickkey"></span>nested loop to hash join switch</li></ul>
${plannerSvg(PLANNER_WIDE)}${plannerSvg(PLANNER_NARROW)}
<p class="jx-summary">${esc(plannerSummary())}</p>
<figcaption>Each cell is one measured k. The row "fastest" is the forced method with the lowest median time; "rpc 4" and "rpc 1.1" are the plans PostgreSQL chose with random_page_cost at its default of 4 and at 1.1, from EXPLAIN on the same queries. The tick in each row is where that row switches from nested loop to hash join: measured times for "fastest", the planner's estimated costs for the other two, interpolated on log k.</figcaption>`;
}

export function render(props: Props = {}): string {
  const key: Preset = presetKey(props.preset);
  return `<figure class="jx" data-preset="${key}">${key === "planner" ? plannerFigure() : measuredFigure()}</figure>`;
}
