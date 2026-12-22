// Markup for the hop pipeline. The path is a column of node and link rows
// whose controls change that node or link; beside it, a space-time diagram
// drawn from the event model shares the same row heights, so each link's
// controls sit level with the band its packets cross.

import { esc } from "../../shared/format";
import {
  clonePath,
  DEFAULT_PATH,
  LENGTHS,
  MAX_LINKS,
  MAX_PACKETS,
  prop,
  RATES,
  simulate,
  SIZES,
  type Path,
  type Result,
} from "./model";

// Row heights in px; the diagram uses the same numbers.
export const ROW = { source: 66, link: 58, node: 46, dest: 40 };
export const VBW = 1000;

export function rowLayout(path: Path): { nodeY: number[]; height: number } {
  const nodeY = [ROW.source / 2 + 8];
  let y = ROW.source;
  path.links.forEach((_, i) => {
    y += ROW.link;
    const h = i === path.links.length - 1 ? ROW.dest : ROW.node;
    nodeY.push(y + (i === path.links.length - 1 ? 12 : h / 2));
    y += h;
  });
  return { nodeY, height: y };
}

export const rateLabel = (r: number): string => (r >= 1e9 ? `${r / 1e9} Gb/s` : `${r / 1e6} Mb/s`);
export const lengthLabel = (m: number): string => (m >= 1000 ? `${(m / 1000).toLocaleString("en-US")} km` : `${m} m`);
export const sizeLabel = (b: number): string => (b >= 1e6 ? `${b / 1e6} MB` : `${b / 1e3} kB`);

/** A duration with a unit suited to its size. */
export function dur(s: number): string {
  const a = Math.abs(s);
  if (a >= 1) return `${s.toPrecision(3)} s`;
  if (a >= 1e-3) return `${(s * 1e3).toPrecision(3)} ms`;
  if (a >= 1e-6) return `${(s * 1e6).toPrecision(3)} µs`;
  return `${Math.round(s * 1e9)} ns`;
}

/** Round tick spacing giving about `n` ticks up to `max`. */
export function ticks(max: number, n = 5): number[] {
  const raw = max / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let t = 0; t <= max * 1.0001; t += step) out.push(t);
  return out;
}

const opt = (values: number[], current: number, label: (v: number) => string) =>
  values.map((v) => `<option value="${v}"${v === current ? " selected" : ""}>${label(v)}</option>`).join("");

export function chainHtml(path: Path, r: Result, disabled = ""): string {
  const parts: string[] = [];
  parts.push(
    `<div class="hop-pipeline-row hop-pipeline-source"><strong>Source</strong>`,
    `<span class="hop-pipeline-msg"><select name="bytes" aria-label="Message size"${disabled}>${opt(SIZES, path.bytes, sizeLabel)}</select>`,
    ` in <input type="number" name="packets" min="1" max="${MAX_PACKETS}" value="${path.packets}" aria-label="Number of packets"${disabled}><span class="hop-pipeline-unit">packets</span></span></div>`,
  );
  path.links.forEach((l, i) => {
    parts.push(
      `<div class="hop-pipeline-row hop-pipeline-link" data-i="${i}">`,
      `<select name="rate" data-i="${i}" aria-label="Link ${i + 1} rate"${disabled}>${opt(RATES, l.rate, rateLabel)}</select>`,
      `<select name="length" data-i="${i}" aria-label="Link ${i + 1} length"${disabled}>${opt(LENGTHS, l.length, lengthLabel)}</select>`,
      `</div>`,
    );
    if (i < path.links.length - 1) {
      const want = path.cut[i];
      const active = r.cutActive[i];
      const note = want && !active ? `<span class="hop-pipeline-fallback" title="The next link is faster, so cut-through would run out of bits mid-packet.">(stores)</span>` : "";
      parts.push(
        `<div class="hop-pipeline-row hop-pipeline-node"><span class="hop-pipeline-name"><strong>Switch ${i + 1}</strong>${note}`,
        `<button type="button" data-act="remove" data-i="${i}" aria-label="Remove switch ${i + 1} and the link after it" title="Remove switch ${i + 1}"${disabled}>×</button></span>`,
        `<button type="button" data-act="mode" data-i="${i}" aria-pressed="${want}" aria-label="Switch ${i + 1} cut-through"${disabled}>${want ? "cut-through" : "store & forward"}</button></div>`,
      );
    }
  });
  const full = path.links.length >= MAX_LINKS;
  parts.push(
    `<div class="hop-pipeline-row hop-pipeline-dest"><strong>Destination</strong>`,
    `<button type="button" data-act="add" aria-label="Add a hop before the destination"${full ? " disabled" : disabled}>+ hop</button></div>`,
  );
  return parts.join("");
}

export function svgHtml(path: Path, r: Result): string {
  const { nodeY, height } = rowLayout(path);
  const T = r.latency * 1.04;
  const x = (t: number) => ((t / T) * VBW).toFixed(2);
  const parts: string[] = [];
  for (const t of ticks(r.latency, 4)) parts.push(`<line class="hop-pipeline-grid" x1="${x(t)}" x2="${x(t)}" y1="0" y2="${height}"/>`);
  nodeY.forEach((y) => parts.push(`<line class="hop-pipeline-node-line" x1="0" x2="${VBW}" y1="${y}" y2="${y}"/>`));
  const k = r.sizes.length;
  r.tx.forEach((row, i) => {
    const P = prop(path.links[i]);
    const y0 = nodeY[i];
    const y1 = nodeY[i + 1];
    for (const t of row) {
      const cls = t.packet === k - 1 ? "hop-pipeline-last" : t.packet % 2 ? "hop-pipeline-odd" : "hop-pipeline-even";
      parts.push(`<polygon class="hop-pipeline-pkt ${cls}" points="${x(t.start)},${y0} ${x(t.end)},${y0} ${x(t.end + P)},${y1} ${x(t.start + P)},${y1}"/>`);
    }
  });
  const yd = nodeY[nodeY.length - 1];
  parts.push(`<line class="hop-pipeline-done" x1="${x(r.latency)}" x2="${x(r.latency)}" y1="${yd - 14}" y2="${yd + 14}"/>`);
  const label = `Space-time diagram: ${k} packet${k === 1 ? "" : "s"} crossing ${path.links.length} link${path.links.length === 1 ? "" : "s"}; the last bit arrives after ${dur(r.latency)}.`;
  return `<svg class="hop-pipeline-svg" viewBox="0 0 ${VBW} ${height}" preserveAspectRatio="none" style="height:${height}px" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

/** The unit the axis labels share, chosen from the total. */
function axisUnit(max: number): [number, string] {
  if (max >= 2) return [1, "s"];
  if (max >= 2e-3) return [1e3, "ms"];
  if (max >= 2e-6) return [1e6, "µs"];
  return [1e9, "ns"];
}

export function axisHtml(r: Result): string {
  const T = r.latency * 1.04;
  const [scale, unit] = axisUnit(r.latency);
  const ts = ticks(r.latency, 4);
  const labels = ts.map((t, k) => `<span style="left:${((100 * t) / T).toFixed(2)}%">${Number((t * scale).toPrecision(4))}${k === ts.length - 1 ? ` ${unit}` : ""}</span>`);
  return labels.join("");
}

export function readoutHtml(path: Path, r: Result): string {
  const unsplit = path.packets > 1 ? simulate({ ...clonePath(path), packets: 1 }).latency : null;
  const total = r.latency;
  const seg = (cls: string, v: number, name: string) =>
    v > total * 1e-4 ? `<span class="hop-pipeline-seg ${cls}" style="flex-grow:${v / total}" title="${name} ${dur(v)}"></span>` : "";
  const bar = seg("hop-pipeline-c-prop", r.propagation, "propagation") + seg("hop-pipeline-c-tx", r.bottleneck, "transmission") + seg("hop-pipeline-c-store", r.store, "store");
  const bits = r.sizes.reduce((a, b) => a + b, 0);
  const mbit = bits >= 1e6 ? `${(bits / 1e6).toPrecision(3)} Mbit` : `${(bits / 1e3).toPrecision(3)} kbit`;
  const k = r.sizes.length;
  return [
    `<p class="hop-pipeline-total">Last bit arrives after <strong>${dur(total)}</strong>${unsplit !== null ? `; sent as one packet, ${dur(unsplit)}` : ""}.</p>`,
    `<div class="hop-pipeline-bar" aria-hidden="true">${bar}</div>`,
    `<p class="hop-pipeline-legend"><span><i class="hop-pipeline-c-prop"></i>propagation ${dur(r.propagation)}</span>`,
    `<span><i class="hop-pipeline-c-tx"></i>${mbit} through the ${rateLabel(r.slowest)} link ${dur(r.bottleneck)}</span>`,
    `<span><i class="hop-pipeline-c-store"></i>store-and-forward and pipeline fill ${dur(r.store)}</span></p>`,
    `<p class="hop-pipeline-sizes">${k} packet${k === 1 ? "" : "s"} of ${Math.round(r.sizes[0] / 8).toLocaleString("en-US")} bytes, each with ${path.header} bytes of header.</p>`,
  ].join("");
}

export interface Props {
  packets?: unknown;
}

export function render(props: Props): string {
  const path = clonePath(DEFAULT_PATH);
  const k = Number(props.packets);
  if (Number.isInteger(k) && k >= 1 && k <= MAX_PACKETS) path.packets = k;
  const r = simulate(path);
  const off = " disabled";
  return [
    `<figure class="hop-pipeline" data-packets="${path.packets}">`,
    `<div class="hop-pipeline-grid-wrap">`,
    `<div class="hop-pipeline-chain" data-part="chain">${chainHtml(path, r, off)}</div>`,
    `<div class="hop-pipeline-plot"><div data-part="svg">${svgHtml(path, r)}</div><div class="hop-pipeline-axis" data-part="axis">${axisHtml(r)}</div></div>`,
    `</div>`,
    `<div class="hop-pipeline-readout" data-part="readout" aria-live="polite">${readoutHtml(path, r)}</div>`,
    `<figcaption>Simulation of one message on an otherwise idle path; time runs left to right and each band is one packet crossing one link, its slope the propagation delay. The last packet is orange. Signals travel at 2×10⁸ m/s. A cut-through switch forwards once the 6-byte destination address has arrived, and stores instead when its output link is faster than its input.</figcaption>`,
    `</figure>`,
  ].join("");
}
