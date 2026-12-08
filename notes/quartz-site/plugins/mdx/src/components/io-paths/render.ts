// Markup for the I/O path explorer. The build renders the preset's rows and
// the selected row's stages; the client redraws both from the same functions.

import { esc } from "../../shared/format";
import { fmtBytes, frac, maxStages, preset, rows, scale, type Group, type Row, type What } from "./model";

export interface Props {
  group?: unknown;
  what?: unknown;
  select?: unknown;
}

const valueText = (g: Group, v: number): string =>
  g === "format" ? (v >= 10 ? `${v.toFixed(0)} ms` : `${v.toFixed(1)} ms`) : `${v.toFixed(2)} GB/s`;

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

export function rowsHtml(g: Group, what: What, selected: string): string {
  const out: string[] = [];
  let section: string | undefined;
  for (const r of rows(g, what)) {
    if (r.section && r.section !== section) {
      section = r.section;
      out.push(`<div class="iop-section">${esc(section)}</div>`);
    }
    const [med, lo, hi] = r.value;
    const label = `${r.section ? `${r.section}, ` : ""}${r.label}: ${valueText(g, med)}, median of ${r.runs} runs, range ${valueText(g, lo)} to ${valueText(g, hi)}`;
    out.push(
      `<button type="button" class="iop-row" name="row" value="${esc(r.id)}" aria-pressed="${r.id === selected}" aria-label="${esc(label)}" disabled>` +
        `<span class="iop-label">${esc(r.label)}</span>` +
        `<span class="iop-track"><span class="iop-bar" style="width:${pct(frac(g, med))}"></span>` +
        `<span class="iop-range" style="left:${pct(frac(g, lo))};width:${pct(frac(g, hi) - frac(g, lo))}"></span></span>` +
        `<span class="iop-value">${valueText(g, med)}</span></button>`,
    );
  }
  return out.join("");
}

function find(g: Group, what: What, id: string): Row {
  const all = rows(g, what);
  return all.find((r) => r.id === id) ?? all[0];
}

export function panelHtml(g: Group, what: What, id: string): string {
  const r = find(g, what, id);
  const n = maxStages(g);
  const measure = g === "format" ? "bytes read and allocated, per scan" : "bytes the CPU writes, per GiB";
  const name = r.section ? `${r.section}, ${r.label}` : r.label;
  const out: string[] = [`<div class="iop-head"><span>${esc(name)}: ${measure}</span></div>`];
  for (let i = 0; i < n; i++) {
    const s = r.stages[i];
    if (!s) {
      out.push(`<div class="iop-stage iop-empty" aria-hidden="true"><span class="iop-step">·</span><span class="iop-bytes"></span><span class="iop-how">·</span></div>`);
      continue;
    }
    out.push(
      `<div class="iop-stage${s.bytes === 0 ? " iop-zero" : ""}"><span class="iop-step">${i + 1}. ${esc(s.step)}</span>` +
        `<span class="iop-bytes">${s.bytes === 0 ? "0 B" : fmtBytes(s.bytes)}</span>` +
        `<span class="iop-how">${esc(s.how)}</span></div>`,
    );
  }
  out.push(`<p class="iop-counters">${r.counters.map((c) => `<span>${esc(c)}</span>`).join("")}</p>`);
  return out.join("");
}

function axisHtml(g: Group): string {
  const s = scale(g);
  if (s.log) {
    const ticks: number[] = [];
    for (let v = s.lo; v <= s.hi * 1.0001; v *= 10) ticks.push(v);
    return ticks
      .map((v) => `<span style="left:${pct(frac(g, v))}">${v >= 1 ? v.toFixed(0) : v.toString()}</span>`)
      .join("");
  }
  const step = s.hi > 6 ? 2 : 1;
  const ticks: string[] = [];
  for (let v = 0; v <= s.hi; v += step) ticks.push(`<span style="left:${pct(frac(g, v))}">${v}</span>`);
  return ticks.join("");
}

const CAPTION: Record<Group, string> = {
  read: "Measured, not simulated: streaming a 1 GiB page-cached file and summing every byte, on one core of a 4-vCPU Xeon (Granite Rapids) VM. Bars are medians of 9 runs; the thin line is the range.",
  socket: "Measured, not simulated: sending a 1 GiB page-cached file to a stream socket, with the receiver on a second core of the same VM. Bars are medians of 9 runs; the thin line is the range. Loopback TCP processes both ends of the connection in the sender's CPU time.",
  format: "Measured, not simulated: reading 184,451 rows of file-system metadata (11 columns) with pyarrow on one core, from the page cache, then summing the size column. Bars are medians of 15 runs on a log scale; the thin line is the range.",
};

export function render(props: Props = {}): string {
  const p = preset(props);
  const g = p.group;
  const toggle =
    g === "format"
      ? `<div class="iop-toggle" role="group" aria-label="What to read">` +
        `<button type="button" name="what" value="table" aria-pressed="${p.what === "table"}" disabled>Whole table</button>` +
        `<button type="button" name="what" value="column" aria-pressed="${p.what === "column"}" disabled>One column</button></div>`
      : "";
  const axisLabel = g === "format" ? "ms per scan, log scale" : "GB/s";
  return `<figure class="iop" data-group="${g}" data-what="${p.what}" data-select="${esc(p.select)}">
${toggle}<div class="iop-rows" data-part="rows">${rowsHtml(g, p.what, p.select)}</div>
<div class="iop-axis" aria-hidden="true"><span></span><span class="iop-ticks">${axisHtml(g)}</span><span></span></div>
<div class="iop-axis-label">${axisLabel}; bar: median, line: range</div>
<div class="iop-panel" data-part="panel" aria-live="polite">${panelHtml(g, p.what, p.select)}</div>
<figcaption>${esc(CAPTION[g])}</figcaption>
</figure>`;
}
