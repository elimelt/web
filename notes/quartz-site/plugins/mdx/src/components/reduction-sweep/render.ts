// Markup for the reductions size-sweep figure, drawn whole at build time from
// the recorded medians: one chart per panel, each with its variants' lines
// and run-to-run spread over the cache levels. The thread panel adds the
// dispatch model at the measured thread-creation cost and the break-even
// sizes the model gives. Each chart is drawn at two widths and CSS shows the
// one that fits.

import { esc } from "../../shared/format";
import {
  bestSingleSeries,
  breakEven,
  DISPATCH_US,
  gbs,
  GiB,
  KiB,
  LEVELS,
  MiB,
  ns,
  nsMax,
  nsMin,
  predicted,
  PRESET_IDS,
  PRESETS,
  series,
  SIZES,
  sizeLabel,
  usLabel,
  VARIANTS,
  type PresetId,
} from "./model";

export interface Props {
  /** Comma-separated panel ids: chain, compilers, threads. */
  panels?: unknown;
}

interface Geo {
  W: number;
  H: number;
  M: { left: number; right: number; top: number; bottom: number };
}
export const WIDE: Geo = { W: 640, H: 270, M: { left: 46, right: 12, top: 24, bottom: 38 } };
export const NARROW: Geo = { W: 400, H: 320, M: { left: 34, right: 8, top: 24, bottom: 38 } };
const Y_LO = 0.15;
const Y_HI = 450;
const Y_TICKS = [0.3, 1, 3, 10, 30, 100, 300];
const X_TICKS = [16 * KiB, 256 * KiB, 4 * MiB, 64 * MiB, 1 * GiB];
const f = (x: number): string => x.toFixed(1);

export const xPos = (g: Geo, bytes: number): number => {
  const lo = Math.log2(SIZES[0]);
  const hi = Math.log2(SIZES[SIZES.length - 1]);
  return g.M.left + 4 + ((Math.log2(bytes) - lo) / (hi - lo)) * (g.W - g.M.left - g.M.right - 8);
};
export const yPos = (g: Geo, gb: number): number => {
  const v = Math.min(Math.max(gb, Y_LO), Y_HI);
  return g.M.top + (1 - (Math.log10(v) - Math.log10(Y_LO)) / (Math.log10(Y_HI) - Math.log10(Y_LO))) * (g.H - g.M.top - g.M.bottom);
};

/** The dispatch-model curve: predicted all_pool time with dispatch cost dUs. */
export function modelPoints(dUs: number): number[] {
  return SIZES.map((b, i) => predicted(ns("all_pool", i), b, dUs));
}

/** Where four pooled threads overtake the fastest single thread, for each measured dispatch cost. */
export function breakEvens(): { key: keyof typeof DISPATCH_US; label: string; us: number; bytes: number | null }[] {
  const single = bestSingleSeries();
  const pool = series("all_pool");
  const rows = [
    ["poolHot", "spinning pool"],
    ["spawn", "pthread_create and join"],
    ["poolCold", "sleeping pool"],
  ] as const;
  return rows.map(([key, label]) => ({ key, label, us: DISPATCH_US[key], bytes: breakEven(single, pool, SIZES, DISPATCH_US[key]) }));
}

export function chartSvg(id: PresetId, narrow: boolean): string {
  const g = narrow ? NARROW : WIDE;
  const preset = PRESETS[id];
  const plotB = g.H - g.M.bottom;
  const shown = VARIANTS.filter((v) => preset.shown.includes(v.id));
  const label = `Measured throughput in GB/s against array size for ${shown.map((v) => v.label).join(", ")}${preset.model ? `, with the dispatch model at ${usLabel(DISPATCH_US.spawn)}` : ""}`;
  const out: string[] = [`<svg viewBox="0 0 ${g.W} ${g.H}" class="rsw-chart ${narrow ? "rsw-narrow" : "rsw-wide"}" role="img" aria-label="${esc(label)}">`];

  // Cache levels as bands, labelled at the top.
  const edges = [SIZES[0], ...LEVELS.map((l) => l.bytes), SIZES[SIZES.length - 1]];
  const names = ["L1", "L2", "L3", "DRAM"];
  for (let k = 0; k < 4; k++) {
    const x0 = Math.max(xPos(g, edges[k]), g.M.left);
    const x1 = xPos(g, edges[k + 1]);
    if (k % 2 === 1) out.push(`<rect class="rsw-band" x="${f(x0)}" y="${g.M.top}" width="${f(x1 - x0)}" height="${f(plotB - g.M.top)}"/>`);
    out.push(`<text class="rsw-level" x="${f((x0 + x1) / 2)}" y="${g.M.top - 8}" text-anchor="middle">${names[k]}</text>`);
  }
  for (const v of Y_TICKS) {
    const yy = f(yPos(g, v));
    out.push(`<line class="rsw-grid" x1="${g.M.left}" x2="${g.W - g.M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="rsw-tick" x="${g.M.left - 5}" y="${f(yPos(g, v) + 4)}" text-anchor="end">${v}</text>`);
  }
  for (const b of X_TICKS) {
    if (narrow && (b === 256 * KiB || b === 64 * MiB)) continue;
    out.push(`<text class="rsw-tick" x="${f(xPos(g, b))}" y="${plotB + 16}" text-anchor="middle">${sizeLabel(b)}</text>`);
  }
  out.push(`<text class="rsw-axis" x="${f(g.M.left + (g.W - g.M.left - g.M.right) / 2)}" y="${g.H - 4}" text-anchor="middle">array size</text>`);
  const ym = (g.M.top + plotB) / 2;
  out.push(`<text class="rsw-axis" x="11" y="${f(ym)}" text-anchor="middle" transform="rotate(-90 11 ${f(ym)})">GB/s</text>`);

  // Spread bands first, then lines, so every line sits above every band.
  for (const v of shown) {
    const top = SIZES.map((b, i) => `${f(xPos(g, b))},${f(yPos(g, gbs(nsMin(v.id, i))))}`);
    const bot = SIZES.map((b, i) => `${f(xPos(g, b))},${f(yPos(g, gbs(nsMax(v.id, i))))}`).reverse();
    out.push(`<polygon class="rsw-spread rsw-v-${v.id}" points="${[...top, ...bot].join(" ")}"/>`);
  }
  for (const v of shown) {
    const pts = SIZES.map((b, i) => `${f(xPos(g, b))},${f(yPos(g, gbs(ns(v.id, i))))}`).join(" ");
    out.push(`<polyline class="rsw-line rsw-v-${v.id}" points="${pts}"/>`);
  }

  if (preset.model) {
    const m = modelPoints(DISPATCH_US.spawn);
    const pts = SIZES.map((b, i) => `${f(xPos(g, b))},${f(yPos(g, gbs(m[i])))}`).join(" ");
    out.push(`<polyline class="rsw-model" points="${pts}"/>`);
    for (const be of breakEvens()) {
      if (be.bytes === null || be.key === "poolCold") continue;
      const xx = f(xPos(g, be.bytes));
      out.push(`<line class="rsw-even" x1="${xx}" x2="${xx}" y1="${g.M.top}" y2="${plotB}"/>`);
    }
  }
  out.push(`</svg>`);
  return out.join("");
}

function keys(id: PresetId): string {
  const preset = PRESETS[id];
  const ks = VARIANTS.filter((v) => preset.shown.includes(v.id)).map((v) => `<span><i class="rsw-key rsw-v-${v.id}"></i>${esc(v.label)}</span>`);
  if (preset.model) {
    ks.push(`<span><i class="rsw-key rsw-key-model"></i>model: all, pool + ${usLabel(DISPATCH_US.spawn)} per call</span>`);
    ks.push(`<span><i class="rsw-key rsw-key-even"></i>break-even</span>`);
  }
  return ks.join("");
}

function evenText(): string {
  const parts = breakEvens().map((be) => `${be.label} (${usLabel(be.us)} per call) ${be.bytes === null ? "never, up to 4 GiB" : `about ${sizeLabel(be.bytes)}`}`);
  return `Four pooled threads plus the dispatch cost overtake the fastest single-thread variant at: ${parts.join("; ")}. The pool's own ${usLabel(DISPATCH_US.poolHot)} hand-off is removed from the pooled curve before the cost is added.`;
}

export function panelIds(prop: unknown): PresetId[] {
  const ids = String(prop ?? "chain,compilers")
    .split(",")
    .map((s) => s.trim())
    .filter((s, i, a): s is PresetId => (PRESET_IDS as string[]).includes(s) && a.indexOf(s) === i);
  return ids.length ? ids : ["chain", "compilers"];
}

export function render(props: Props = {}): string {
  const ids = panelIds(props.panels);
  const panels = ids
    .map(
      (id) => `<section class="rsw-panel" data-panel="${id}">
<p class="rsw-title">${esc(PRESETS[id].label)}</p>
<p class="rsw-keys">${keys(id)}</p>
${chartSvg(id, false)}${chartSvg(id, true)}
${PRESETS[id].model ? `<p class="rsw-note">${esc(evenText())}</p>` : ""}
</section>`,
    )
    .join("\n");
  const model = ids.some((id) => PRESETS[id].model);
  return `<figure class="rsw">
${panels}
<figcaption>Medians of five runs on a 4-vCPU Emerald Rapids KVM guest (gcc 13.3 and clang 18, 2 MiB pages); shading spans the slowest and fastest run.${
    model
      ? ` The dashed model curve takes the measured pooled curve (all, pool), removes the pool's own ${usLabel(DISPATCH_US.poolHot)} hand-off and adds ${usLabel(DISPATCH_US.spawn)}, the measured cost of creating and joining four threads; it is computed, not measured, and lands close to the measured spawn curve.`
      : ""
  }</figcaption>
</figure>`;
}
