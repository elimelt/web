// The HyperLogLog error-curve figure, drawn once at build time: the same
// simulation at two precisions, one panel each, on a common axis of n/m so
// the 5m/2 switch and the small-range bias line up across the panels, and a
// table of the values the note cites from the curves.

import { num } from "../../shared/format";
import { simulate, TRIALS, type Curves } from "./model";

/** Precisions drawn, one panel each. */
export const PANEL_PS = [6, 10];

const W = 640;
const H = 210;
const M = { left: 52, right: 14, top: 22, bottom: 38 };
/** The x axis is n/m on a log scale, from 1/64 to 32. */
const X0 = Math.log10(1 / 64);
const X1 = Math.log10(32);

const pct = (x: number, digits = 1) => `${num(x * 100, digits)}%`;

export function yMax(m: number): number {
  const s = 4 * (1.04 / Math.sqrt(m));
  const steps = [0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1, 1.5];
  return steps.find((v) => v >= s) ?? 1.5;
}

/** One panel: median and 5-95% curves of the three estimators against n/m. */
export function chart(c: Curves): string {
  const { m, n } = c;
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const ym = yMax(m);
  const x = (v: number) => M.left + ((Math.log10(v / m) - X0) / (X1 - X0)) * pw;
  const y = (v: number) => M.top + (1 - (Math.max(-ym, Math.min(ym, v)) + ym) / (2 * ym)) * ph;
  // Only the checkpoints inside the common range n/m >= 1/64 are drawn.
  const first = n.findIndex((v) => v / m >= 1 / 64 - 1e-12);
  const idx = n.map((_, i) => i).filter((i) => i >= first);
  const parts: string[] = [];
  parts.push(`<text class="hle-panel" x="${M.left}" y="13">p = ${c.p}, m = ${m.toLocaleString("en-US")} registers</text>`);
  for (const t of [-ym, -ym / 2, 0, ym / 2, ym]) {
    parts.push(`<line class="hle-grid${t === 0 ? " hle-zero" : ""}" x1="${M.left}" x2="${W - M.right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>`);
    parts.push(`<text class="hle-tick" x="${M.left - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${t > 0 ? "+" : ""}${num(t * 100, 0)}%</text>`);
  }
  for (const [f, label] of [[0.1, "m/10"], [1, "m"], [10, "10m"]] as const) {
    const xv = x(f * m);
    parts.push(`<line class="hle-grid" x1="${xv.toFixed(1)}" x2="${xv.toFixed(1)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    parts.push(`<text class="hle-tick" x="${xv.toFixed(1)}" y="${H - M.bottom + 15}" text-anchor="middle">${label} = ${(f * m).toLocaleString("en-US")}</text>`);
  }
  parts.push(`<text class="hle-axis" x="${M.left + pw / 2}" y="${H - 5}" text-anchor="middle">distinct keys inserted, n (log scale)</text>`);
  for (const [f, label] of [[2.5, "5m/2"], [5, "5m"]] as const) {
    const xv = x(f * m);
    parts.push(`<line class="hle-mark" x1="${xv.toFixed(1)}" x2="${xv.toFixed(1)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    parts.push(`<text class="hle-mark-label" x="${(xv + 3).toFixed(1)}" y="${M.top + 11}">${label}</text>`);
  }
  const s = 1.04 / Math.sqrt(m);
  for (const v of [s, -s]) parts.push(`<line class="hle-theory" x1="${M.left}" x2="${W - M.right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`);
  const path = (vals: number[]) => idx.map((i, j) => `${j ? "L" : "M"}${x(n[i]).toFixed(1)} ${y(vals[i]).toFixed(1)}`).join("");
  const e = c.q.ertl;
  const back = idx.slice().reverse().map((i) => `L${x(n[i]).toFixed(1)} ${y(e.lo[i]).toFixed(1)}`).join("");
  parts.push(`<path class="hle-band" d="${path(e.hi)}${back}Z"/>`);
  parts.push(`<path class="hle-orig hle-orig-q" d="${path(c.q.orig.lo)}"/><path class="hle-orig hle-orig-q" d="${path(c.q.orig.hi)}"/>`);
  parts.push(`<path class="hle-raw" d="${path(c.q.raw.mid)}"/>`);
  parts.push(`<path class="hle-orig" d="${path(c.q.orig.mid)}"/>`);
  parts.push(`<path class="hle-ertl" d="${path(e.mid)}"/>`);
  const label = `Relative error of three HyperLogLog estimators against n for p = ${c.p}, m = ${m} registers, ${c.trials} trials.`;
  return `<svg class="hle-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${parts.join("")}</svg>`;
}

const nearest = (c: Curves, target: number) => {
  let best = 0;
  for (let i = 0; i < c.n.length; i++) if (Math.abs(Math.log(c.n[i] / target)) < Math.abs(Math.log(c.n[best] / target))) best = i;
  return best;
};

/** The values read off each panel's curves. */
export interface Row {
  p: number;
  m: number;
  half: { n: number; raw: number };
  switch: { n: number; orig: [number, number]; ertl: [number, number] };
  far: { n: number; sd: number };
  theory: number;
}

export function rowOf(c: Curves): Row {
  const z = nearest(c, 0.5 * c.m);
  const k = nearest(c, 2.5 * c.m);
  const f = c.n.length - 1;
  return {
    p: c.p,
    m: c.m,
    half: { n: c.n[z], raw: c.q.raw.mid[z] },
    switch: { n: c.n[k], orig: [c.q.orig.lo[k], c.q.orig.hi[k]], ertl: [c.q.ertl.lo[k], c.q.ertl.hi[k]] },
    far: { n: c.n[f], sd: c.sd[f] },
    theory: 1.04 / Math.sqrt(c.m),
  };
}

export function table(rows: Row[]): string {
  const range = ([lo, hi]: [number, number]) => `${pct(lo)} to ${pct(hi)}`;
  const body = rows
    .map(
      (r) =>
        `<tr><td>${r.p}</td><td>${pct(r.half.raw, 0)} <span class="hle-n">(n = ${r.half.n.toLocaleString("en-US")})</span></td><td>${range(r.switch.orig)} <span class="hle-n">(n = ${r.switch.n.toLocaleString("en-US")})</span></td><td>${range(r.switch.ertl)}</td><td>${pct(r.far.sd, 2)} <span class="hle-n">(n = ${r.far.n.toLocaleString("en-US")})</span></td><td>${pct(r.theory, 2)}</td></tr>`,
    )
    .join("");
  return (
    `<table class="hle-table"><thead><tr><th><i>p</i></th><th>Raw estimate, median error at <i>m</i>/2</th><th>2007 algorithm, 90% of estimates at 5<i>m</i>/2</th><th>Ertl, 90% of estimates at 5<i>m</i>/2</th><th>Ertl, standard error at the largest <i>n</i></th><th>1.04/√<i>m</i></th></tr></thead>` +
    `<tbody>${body}</tbody></table>`
  );
}

export interface Props {
  seed?: number;
}

export function render(props: Props): string {
  const seed = typeof props.seed === "number" ? props.seed : 1;
  const curves = PANEL_PS.map((p) => simulate(p, TRIALS, seed));
  return [
    `<figure class="hle">`,
    `<div class="hle-legend" aria-hidden="true"><span class="hle-key hle-key-raw">raw estimate, median</span><span class="hle-key hle-key-orig">2007 algorithm, median and 5–95%</span><span class="hle-key hle-key-ertl">Ertl's estimator, median and 5–95%</span><span class="hle-key hle-key-theory">±1.04/√m</span></div>`,
    ...curves.map((c) => `<div class="hle-plot">${chart(c)}</div>`),
    table(curves.map(rowOf)),
    `<figcaption>Simulation, computed when the page is built: each of ${TRIALS} trials per precision inserts n distinct keys whose 64-bit hash values come from a seeded generator, which is the input HyperLogLog sees from any key set under a good hash. Both panels span n = m/64 to 32m, so the regime marks line up. The 2007 algorithm switches to linear counting below 5m/2 (Flajolet et al. 2007, Fig. 3); the improved estimator is that of Ertl (2017).</figcaption>`,
    `</figure>`,
  ].join("");
}
