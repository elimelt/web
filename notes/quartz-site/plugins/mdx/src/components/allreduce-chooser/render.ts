// Markup for the AllReduce figure, a static figure: the crossover size S*
// below which tree AllReduce finishes before ring AllReduce, against the
// number of ranks, on log-log axes. Each GPU system is the alpha-beta model of
// NCCL's tuner at every node count; the loopback runs add the crossover of
// their fitted model and the one their medians showed. Everything is computed
// at build time from model.ts and data.ts.

import { esc } from "../../shared/format";
import { PRESETS, crossovers, measuredGroup, type CrossPoint, type PresetKey } from "./model";

export const W = 640;
export const H = 300;
export const M = { left: 76, right: 16, top: 14, bottom: 54 };
const log2 = Math.log2;

/** Ranks and sizes drawn, as powers of two. */
export const X_RANGE: [number, number] = [1, 13];
export const Y_RANGE: [number, number] = [10, 40];

/** 3 significant figures at most, no trailing zeros (axis ticks, sizes). */
const sig = (v: number) => String(+v.toPrecision(3));
/** exactly 3 significant figures for values below 1000: 23.0, 25.4, 91.0, 176 */
const fix3 = (v: number) => (v >= 100 ? String(Math.round(v)) : v.toPrecision(3));

/** Size with binary unit; `fixed` keeps trailing zeros (labels), otherwise they are dropped (ticks). */
export function fmtBytes(b: number, fixed = false): string {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  while (b >= 1024 && i < units.length - 1) {
    b /= 1024;
    i += 1;
  }
  return `${(fixed ? fix3 : sig)(b)} ${units[i]}`;
}

export const x = (ranks: number) => M.left + ((log2(ranks) - X_RANGE[0]) / (X_RANGE[1] - X_RANGE[0])) * (W - M.left - M.right);
export const y = (bytes: number) => M.top + (1 - (log2(bytes) - Y_RANGE[0]) / (Y_RANGE[1] - Y_RANGE[0])) * (H - M.top - M.bottom);

export const COLOR: Record<PresetKey, string> = { h100: "blue", pernode: "orange", loopback: "green" };

const crossing = (p: CrossPoint): number | null => (p.verdict.kind === "tree-below" || p.verdict.kind === "ring-below" ? p.verdict.bytes : null);

/** The labelled point the note quotes: 16 H100 nodes, 128 GPUs. */
export const QUOTED = { key: "h100" as PresetKey, count: 16 };

export function chart(): string {
  const out: string[] = [];
  for (let e = Y_RANGE[0]; e <= Y_RANGE[1]; e += 5) {
    const yy = y(2 ** e).toFixed(1);
    out.push(`<line class="rcoll-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="rcoll-tick" x="${M.left - 7}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${fmtBytes(2 ** e)}</text>`);
  }
  const bottom = H - M.bottom;
  for (let e = X_RANGE[0]; e <= X_RANGE[1]; e += 2) {
    const xx = x(2 ** e).toFixed(1);
    out.push(`<line class="rcoll-grid rcoll-vgrid" x1="${xx}" x2="${xx}" y1="${M.top}" y2="${bottom}"/>`);
    const anchor = e === X_RANGE[1] ? "end" : "middle";
    out.push(`<text class="rcoll-tick" x="${anchor === "end" ? W - M.right + 4 : xx}" y="${bottom + 23}" text-anchor="${anchor}">${(2 ** e).toLocaleString("en-US")}</text>`);
  }
  out.push(`<text class="rcoll-axis" x="${W - M.right}" y="${H - 6}" text-anchor="end">ranks (GPUs or processes) →</text>`);
  for (const key of ["h100", "pernode", "loopback"] as PresetKey[]) {
    const pts = crossovers(key).filter((p) => crossing(p) !== null);
    const xy = pts.map((p) => `${x(p.ranks).toFixed(1)},${y(crossing(p)!).toFixed(1)}`);
    out.push(`<polyline class="rcoll-line rcoll-${COLOR[key]}" points="${xy.join(" ")}"/>`);
    for (const p of pts) {
      const cls = key === "loopback" ? "rcoll-fit" : "rcoll-pt";
      out.push(`<circle class="${cls} rcoll-${COLOR[key]}" cx="${x(p.ranks).toFixed(1)}" cy="${y(crossing(p)!).toFixed(1)}" r="3.2"/>`);
    }
    if (key === "loopback") {
      for (const p of pts) {
        const meas = measuredGroup(p.count).measuredCrossover;
        if (meas !== null) out.push(`<rect class="rcoll-meas rcoll-${COLOR[key]}" x="${(x(p.ranks) - 3.2).toFixed(1)}" y="${(y(meas) - 3.2).toFixed(1)}" width="6.4" height="6.4"/>`);
      }
    }
  }
  const q = crossovers(QUOTED.key).find((p) => p.count === QUOTED.count)!;
  const qx = x(q.ranks);
  const qy = y(crossing(q)!);
  out.push(`<text class="rcoll-note" x="${(qx - 8).toFixed(1)}" y="${(qy - 8).toFixed(1)}" text-anchor="end">${esc(fmtBytes(crossing(q)!, true))} at ${q.ranks} GPUs</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" class="rcoll-chart" role="img" aria-label="${esc(ariaLabel())}">${out.join("")}</svg>`;
}

function seriesText(key: PresetKey): string {
  const pts = crossovers(key).filter((p) => crossing(p) !== null);
  const a = pts[0];
  const b = pts[pts.length - 1];
  return `${PRESETS[key].label}, from ${fmtBytes(crossing(a)!, true)} at ${a.ranks} ranks to ${fmtBytes(crossing(b)!, true)} at ${b.ranks}`;
}

function ariaLabel(): string {
  return `Crossover size below which tree AllReduce is faster than ring AllReduce, against the number of ranks, log-log. ${(["h100", "pernode", "loopback"] as PresetKey[]).map(seriesText).join("; ")}.`;
}

/** The systems and sizes at which the model has no crossover. */
export function alwaysText(): string {
  const parts: string[] = [];
  for (const key of ["h100", "pernode"] as PresetKey[]) {
    for (const p of crossovers(key)) {
      if (p.verdict.kind === "ring-always") parts.push(`${p.count} ${key === "h100" ? "H100" : "single-GPU"} node${p.count === 1 ? "" : "s"} (${p.ranks} GPUs)`);
    }
  }
  return parts.length ? `No point for ${parts.join(" or ")}: there the ring is faster at every size.` : "";
}

export function render(): string {
  const key = (k: PresetKey, mark: string) => `<span><svg viewBox="0 0 22 10" width="22" height="10" aria-hidden="true"><line class="rcoll-line rcoll-${COLOR[k]}" x1="1" x2="21" y1="5" y2="5"/>${mark}</svg>${esc(PRESETS[k].label)}</span>`;
  const dot = (k: PresetKey, cls: string) => `<circle class="${cls} rcoll-${COLOR[k]}" cx="11" cy="5" r="3.2"/>`;
  const legend = [
    key("h100", dot("h100", "rcoll-pt")),
    key("pernode", dot("pernode", "rcoll-pt")),
    `<span><svg viewBox="0 0 22 10" width="22" height="10" aria-hidden="true"><line class="rcoll-line rcoll-green" x1="1" x2="21" y1="5" y2="5"/>${dot("loopback", "rcoll-fit")}</svg>Loopback, fitted model</span>`,
    `<span><svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><rect class="rcoll-meas rcoll-green" x="1.8" y="1.8" width="6.4" height="6.4"/></svg>Loopback, measured medians</span>`,
  ].join("");
  return `<figure class="rcoll">
<div class="rcoll-legend">${legend}</div>
${chart()}
<p class="rcoll-verdict">Below each line the tree finishes first, above it the ring. ${esc(alwaysText())}</p>
<figcaption>The crossover S* of the α–β model T = latency + S ÷ bandwidth, computed at build time. GPU systems: NCCL 2.28.9's tuner, Simple protocol, at peak rates (NVLink 4 at 450 GB/s per direction, one 400 Gb/s NIC per GPU), 2 to 1,024 nodes. NCCL itself also weighs the LL and LL128 protocols, scales tree bandwidth by a size-dependent correction and ring latency by 1.4 across nodes, and measures link bandwidths, so its switch points differ. Loopback: the processes of the runs in the section on one host, each sending at most 100 MB/s, with the crossover of the fitted α and B (circles) and of the measured medians (squares).</figcaption>
</figure>`;
}
