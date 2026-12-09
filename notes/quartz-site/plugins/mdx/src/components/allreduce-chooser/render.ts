// Markup for the AllReduce chooser: time against message size for ring and
// tree AllReduce on a log-log chart, the crossover between them, and a strip
// that marks the faster algorithm at each size. The build draws the starting
// preset; the client redraws when the reader picks a system or moves the
// slider.

import { esc } from "../../shared/format";
import {
  GPUS_PER_NODE,
  PRESETS,
  measuredGroup,
  pairFor,
  presetKey,
  timeUs,
  verdict,
  yBounds,
  type Pair,
  type PresetKey,
} from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 640;
export const H = 300;
export const M = { left: 72, right: 16, top: 14, bottom: 62 };
const STRIP = 9;
const log = Math.log10;

/** 3 significant figures at most, no trailing zeros (axis ticks, sizes). */
const sig = (v: number) => String(+v.toPrecision(3));
/** exactly 3 significant figures for values below 1000 (readout numbers): 23.0, 25.4, 91.0, 176 */
const fix3 = (v: number) => (v >= 100 ? String(Math.round(v)) : v.toPrecision(3));

/** Size with binary unit; `fixed` keeps trailing zeros (crossover, readout), otherwise they are dropped (ticks). */
export function fmtBytes(b: number, fixed = false): string {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  while (b >= 1024 && i < units.length - 1) {
    b /= 1024;
    i += 1;
  }
  return `${(fixed ? fix3 : sig)(b)} ${units[i]}`;
}

/** Time with unit; `fixed` keeps trailing zeros (readout), otherwise they are dropped (ticks). */
export function fmtTime(us: number, fixed = false): string {
  const f = fixed ? fix3 : sig;
  if (us >= 1e6) return `${f(us / 1e6)} s`;
  if (us >= 1e3) return `${f(us / 1e3)} ms`;
  return `${f(us)} µs`;
}

export function fmtBw(gbps: number): string {
  return gbps >= 1 ? `${fix3(gbps)} GB/s` : `${fix3(gbps * 1000)} MB/s`;
}

export function countLabel(key: PresetKey, count: number): string {
  if (key === "loopback") return `${count} processes`;
  const gpus = count * GPUS_PER_NODE[key];
  const nodes = `${count.toLocaleString("en-US")} node${count === 1 ? "" : "s"}`;
  return GPUS_PER_NODE[key] === 1 ? nodes : `${nodes} (${gpus.toLocaleString("en-US")} GPUs)`;
}

export function scales(key: PresetKey) {
  const [s0, s1] = PRESETS[key].sizeRange;
  const [t0, t1] = yBounds(key);
  const x = (b: number) => M.left + ((log(b) - log(s0)) / (log(s1) - log(s0))) * (W - M.left - M.right);
  const y = (us: number) => M.top + (1 - (log(us) - log(t0)) / (log(t1) - log(t0))) * (H - M.top - M.bottom);
  const yTicks: number[] = [];
  for (let e = Math.round(log(t0)); e <= Math.round(log(t1)); e++) yTicks.push(10 ** e);
  const doublings = Math.round(Math.log2(s1 / s0));
  const step = Math.ceil(doublings / 4);
  const xTicks: number[] = [];
  for (let k = 0; k <= doublings; k += step) xTicks.push(s0 * 2 ** k);
  return { x, y, yTicks, xTicks, s0, s1 };
}

function line(key: PresetKey, pair: Pair, which: "ring" | "tree"): string {
  const { x, y, s0, s1 } = scales(key);
  const pts: string[] = [];
  const n = 64;
  for (let i = 0; i <= n; i++) {
    const b = s0 * (s1 / s0) ** (i / n);
    pts.push(`${x(b).toFixed(1)},${y(timeUs(pair[which], b)).toFixed(1)}`);
  }
  return `<polyline class="rcoll-line rcoll-${which}" points="${pts.join(" ")}"/>`;
}

function dots(key: PresetKey, count: number): string {
  if (key !== "loopback") return "";
  const { x, y } = scales(key);
  const g = measuredGroup(count);
  const out: string[] = [];
  for (const which of ["ring", "tree"] as const) {
    out.push(`<g class="rcoll-dots rcoll-${which}">`);
    g.sizes.forEach((b, i) => {
      const cx = x(b).toFixed(1);
      const lo = y(g[which].min[i] * 1e6).toFixed(1);
      const hi = y(g[which].max[i] * 1e6).toFixed(1);
      out.push(`<line x1="${cx}" x2="${cx}" y1="${lo}" y2="${hi}"/>`);
      out.push(`<circle cx="${cx}" cy="${y(g[which].median[i] * 1e6).toFixed(1)}" r="3.2"/>`);
    });
    out.push(`</g>`);
  }
  return out.join("");
}

export function chart(key: PresetKey, count: number): string {
  const { x, y, yTicks, xTicks, s0, s1 } = scales(key);
  const pair = pairFor(key, count);
  const v = verdict(pair);
  const bottom = H - M.bottom;
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="rcoll-chart" role="img" aria-label="${esc(ariaLabel(key, count, pair))}">`,
  ];
  for (const t of yTicks) {
    const yy = y(t).toFixed(1);
    out.push(`<line class="rcoll-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="rcoll-tick" x="${M.left - 7}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${fmtTime(t)}</text>`);
  }
  for (const b of xTicks) {
    const xx = x(b).toFixed(1);
    out.push(`<line class="rcoll-grid rcoll-vgrid" x1="${xx}" x2="${xx}" y1="${M.top}" y2="${bottom}"/>`);
    out.push(`<text class="rcoll-tick" x="${xx}" y="${bottom + STRIP + 26}" text-anchor="middle">${fmtBytes(b)}</text>`);
  }
  out.push(
    `<text class="rcoll-axis" x="${(M.left + W - M.right) / 2}" y="${H - 4}" text-anchor="middle">AllReduce size per rank</text>`,
  );
  // The strip under the plot: which algorithm the model says is faster.
  const sy = bottom + 6;
  const cut = v.kind === "tree-below" || v.kind === "ring-below" ? Math.min(Math.max(v.bytes, s0), s1) : null;
  const first = v.kind === "tree-below" || v.kind === "tree-always" ? "tree" : "ring";
  const second = first === "tree" ? "ring" : "tree";
  const xa = x(s0);
  const xb = x(s1);
  const xc = cut === null ? xb : x(cut);
  if (xc > xa) out.push(`<rect class="rcoll-cell rcoll-${first}" x="${xa.toFixed(1)}" y="${sy}" width="${(xc - xa).toFixed(1)}" height="${STRIP}"/>`);
  if (xb > xc) out.push(`<rect class="rcoll-cell rcoll-${second}" x="${xc.toFixed(1)}" y="${sy}" width="${(xb - xc).toFixed(1)}" height="${STRIP}"/>`);
  out.push(`<g class="rcoll-plotarea">`);
  out.push(line(key, pair, "tree"), line(key, pair, "ring"), dots(key, count));
  out.push(`</g>`);
  if (v.kind === "tree-below" || v.kind === "ring-below") {
    // The label sits wholly to one side of the dashed line (it is about 200
    // viewBox units wide at the phone font size); a crossover outside the
    // plotted sizes gets an arrow note at that edge instead of a line.
    const text = `crossover ${fmtBytes(v.bytes, true)}`;
    const ly = M.top + 16;
    const wide = 200;
    if (v.bytes >= s0 && v.bytes <= s1) {
      const cx = x(v.bytes);
      out.push(`<line class="rcoll-cross" x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${M.top}" y2="${sy + STRIP}"/>`);
      const right = cx + 6 + wide <= W - M.right;
      const tx = right ? cx + 6 : cx - 6;
      out.push(`<text class="rcoll-crosslabel" x="${tx.toFixed(1)}" y="${ly}" text-anchor="${right ? "start" : "end"}">${esc(text)}</text>`);
    } else if (v.bytes > s1) {
      out.push(`<text class="rcoll-crosslabel" x="${W - M.right - 2}" y="${ly}" text-anchor="end">${esc(text)} →</text>`);
    } else {
      out.push(`<text class="rcoll-crosslabel" x="${M.left + 4}" y="${ly}" text-anchor="start">← ${esc(text)}</text>`);
    }
  }
  out.push(`</svg>`);
  return out.join("");
}

function ariaLabel(key: PresetKey, count: number, pair: Pair): string {
  const v = verdict(pair);
  const where =
    v.kind === "tree-below"
      ? `tree is faster below ${fmtBytes(v.bytes, true)} and ring above`
      : v.kind === "ring-below"
        ? `ring is faster below ${fmtBytes(v.bytes, true)} and tree above`
        : v.kind === "ring-always"
          ? "ring is faster at every size"
          : "tree is faster at every size";
  return `AllReduce time against message size, log-log, for ${countLabel(key, count)}: ${where}.`;
}

export function readout(key: PresetKey, count: number): string {
  const pair = pairFor(key, count);
  const v = verdict(pair);
  const row = (which: "ring" | "tree", name: string) =>
    `<li><span class="rcoll-swatch rcoll-${which}"></span><span class="rcoll-name">${name}</span><span>latency term <b>${fmtTime(
      pair[which].lat,
      true,
    )}</b>, algorithm bandwidth <b>${fmtBw(pair[which].algbw)}</b></span></li>`;
  let text =
    v.kind === "tree-below"
      ? `Tree is faster below ${fmtBytes(v.bytes, true)}, ring above.`
      : v.kind === "ring-below"
        ? `Ring is faster below ${fmtBytes(v.bytes, true)}, tree above.`
        : v.kind === "ring-always"
          ? "Ring is faster at every size."
          : "Tree is faster at every size.";
  if (key === "loopback") {
    const g = measuredGroup(count);
    text += g.measuredCrossover === null ? " The measured medians never cross." : ` The measured medians cross at ${fmtBytes(g.measuredCrossover, true)}.`;
  }
  return `<ul class="rcoll-rows">${row("ring", "Ring")}${row("tree", "Tree")}</ul><p class="rcoll-verdict">${esc(text)}</p>`;
}

export function controls(key: PresetKey, count: number): string {
  const p = PRESETS[key];
  const buttons = (Object.keys(PRESETS) as PresetKey[])
    .map(
      (k) =>
        `<button type="button" name="preset" value="${k}" aria-pressed="${k === key}" disabled>${esc(PRESETS[k].label)}</button>`,
    )
    .join("");
  const idx = p.counts.indexOf(count);
  const what = key === "loopback" ? "Processes" : "Nodes";
  return `<div class="rcoll-seg" role="group" aria-label="System">${buttons}</div>
<label class="rcoll-slider"><span><span data-part="what">${what}</span><output name="count">${esc(countLabel(key, count))}</output></span><input type="range" name="count" min="0" max="${
    p.counts.length - 1
  }" step="1" value="${idx}" aria-valuetext="${esc(countLabel(key, count))}" autocomplete="off" disabled></label>`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const count = PRESETS[key].start;
  return `<figure class="rcoll" data-preset="${key}">
<div class="rcoll-bar">${controls(key, count)}</div>
<div class="rcoll-plot" data-part="plot">${chart(key, count)}</div>
<div class="rcoll-legend"><span><span class="rcoll-swatch rcoll-ring"></span>Ring</span><span><span class="rcoll-swatch rcoll-tree"></span>Tree</span><span class="rcoll-dotkey" data-part="dotkey"${
    key === "loopback" ? "" : ' aria-hidden="true" style="visibility:hidden"'
  }><svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><line x1="5" x2="5" y1="1" y2="15"/><circle cx="5" cy="8" r="3.2"/></svg>Measured median, min to max</span></div>
<p class="rcoll-note" data-part="note">${esc(PRESETS[key].note)}</p>
<div class="rcoll-readout" data-part="readout" aria-live="polite">${readout(key, count)}</div>
<figcaption>The α–β cost model T = latency + S ÷ bandwidth for ring and tree AllReduce, computed in the page. The bar under the plot marks the faster algorithm at each size. NCCL itself also weighs the LL and LL128 protocols, scales tree bandwidth by a size-dependent correction and ring latency by 1.4 across nodes, and measures link bandwidths, so its switch points differ.</figcaption>
</figure>`;
}

