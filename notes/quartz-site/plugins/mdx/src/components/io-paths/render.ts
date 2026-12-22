// Markup for the I/O path figure, a static figure built from the recorded
// runs. Each row is one path: its median as a bar with the range as a line,
// the copies its system calls make, and the counters the harness recorded.
// The format group draws both reads (whole table and one column) on each row.

import { esc } from "../../shared/format";
import { fmtBytes, frac, gib, rows, scale, type Group, type Row, type Stage } from "./model";

export interface Props {
  group?: unknown;
}

const valueText = (g: Group, v: number): string =>
  g === "format" ? `${v.toFixed(v >= 1 ? 1 : 2)} ms` : `${v.toFixed(2)} GB/s`;

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

/** CPU copies of the file a path makes, from its stages (I/O groups only). */
export const copies = (r: Row): number => r.stages.reduce((a, s) => a + s.bytes, 0) / gib;

function bar(g: Group, r: Row, cls: string): string {
  const [med, lo, hi] = r.value;
  return (
    `<span class="iop-bar ${cls}" style="width:${pct(frac(g, med))}"></span>` +
    `<span class="iop-range ${cls}" style="left:${pct(frac(g, lo))};width:${pct(frac(g, hi) - frac(g, lo))}"></span>`
  );
}

function chip(s: Stage, g: Group, i: number): string {
  let amount = "";
  if (g === "format") amount = `, ${fmtBytes(s.bytes) === "0" ? "0 B" : fmtBytes(s.bytes)} ${i === 0 ? "read" : "allocated"}`;
  else if (s.bytes > 0) amount = ` ${fmtBytes(s.bytes)}`;
  const kind = s.bytes === 0 ? "iop-free" : g === "format" ? "iop-cost" : "iop-copy";
  return `<span class="iop-chip ${kind}" title="${esc(s.step)}">${esc(s.how)}${esc(amount)}</span>`;
}

const chain = (r: Row, g: Group): string => r.stages.map((s, i) => chip(s, g, i)).join(`<span class="iop-arrow" aria-hidden="true">→</span>`);

function ioRow(g: Group, r: Row): string {
  const [med, lo, hi] = r.value;
  const n = copies(r);
  const label = `median ${valueText(g, med)} of ${r.runs} runs, range ${valueText(g, lo)} to ${valueText(g, hi)}; ${n} ${n === 1 ? "copy" : "copies"} by the CPU`;
  return (
    `<div class="iop-row">` +
    `<span class="iop-label">${esc(r.label)}</span>` +
    `<span class="iop-track" role="img" aria-label="${esc(label)}">${bar(g, r, "iop-one")}</span>` +
    `<span class="iop-value" aria-hidden="true">${valueText(g, med)}</span>` +
    `<span class="iop-copies" aria-hidden="true">${n}</span>` +
    `<span class="iop-detail"><span class="iop-chain">${chain(r, g)}</span><span class="iop-counters">${r.counters.map(esc).join(" · ")}</span></span>` +
    `</div>`
  );
}

function formatRow(table: Row, column: Row): string {
  const g: Group = "format";
  const say = (r: Row) => `${valueText(g, r.value[0])} (range ${valueText(g, r.value[1])} to ${valueText(g, r.value[2])})`;
  const label = `whole table ${say(table)}, one column ${say(column)}, medians of ${table.runs} runs`;
  return (
    `<div class="iop-row">` +
    `<span class="iop-label">${esc(table.label)}</span>` +
    `<span class="iop-track iop-pair" role="img" aria-label="${esc(label)}"><span class="iop-lane">${bar(g, table, "iop-table")}</span><span class="iop-lane">${bar(g, column, "iop-column")}</span></span>` +
    `<span class="iop-value iop-pair-v" aria-hidden="true"><span>${valueText(g, table.value[0])}</span><span>${valueText(g, column.value[0])}</span></span>` +
    `<span class="iop-detail">` +
    `<span class="iop-chain"><span class="iop-what iop-table">table</span>${chain(table, g)}</span>` +
    `<span class="iop-chain"><span class="iop-what iop-column">column</span>${chain(column, g)}</span>` +
    `<span class="iop-counters">${esc(table.counters[0])}</span>` +
    `</span></div>`
  );
}

export function rowsHtml(g: Group): string {
  const out: string[] = [];
  let section: string | undefined;
  if (g === "format") {
    const col = rows(g, "column");
    rows(g, "table").forEach((r, i) => out.push(formatRow(r, col[i])));
    return out.join("");
  }
  for (const r of rows(g)) {
    if (r.section && r.section !== section) {
      section = r.section;
      out.push(`<div class="iop-section">${esc(section)}</div>`);
    }
    out.push(ioRow(g, r));
  }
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
  read: "Measured, not simulated: streaming a 1 GiB page-cached file and summing every byte, on one core of a 4-vCPU Xeon (Granite Rapids) VM. Bars are medians of 9 runs; the thin line is the range. The copies column counts the times the CPU writes the file's bytes; under each bar, the stages each path takes and its counters per GiB.",
  socket: "Measured, not simulated: sending a 1 GiB page-cached file to a stream socket, with the receiver on a second core of the same VM. Bars are medians of 9 runs; the thin line is the range. The copies column counts the times the CPU writes the file's bytes, the receiver's copy included. Loopback TCP processes both ends of the connection in the sender's CPU time.",
  format: "Measured, not simulated: reading 184,451 rows of file-system metadata (11 columns) with pyarrow on one core, from the page cache, then summing the size column. Bars are medians of 15 runs on a log scale; the thin line is the range. Under each bar, the bytes that pass through read() (the kernel's rchar counter) and the bytes pyarrow allocates for the result.",
};

export function render(props: Props = {}): string {
  const g: Group = props.group === "socket" || props.group === "format" ? props.group : "read";
  const head =
    g === "format"
      ? `<div class="iop-key" aria-hidden="true"><span class="iop-what iop-table">whole table</span><span class="iop-what iop-column">one column (size)</span></div>`
      : `<div class="iop-head" aria-hidden="true"><span></span><span></span><span>median</span><span>copies</span></div>`;
  const axisLabel = g === "format" ? "ms per scan, log scale" : "GB/s";
  return `<figure class="iop" data-group="${g}">
${head}<div class="iop-rows">${rowsHtml(g)}</div>
<div class="iop-axis" aria-hidden="true"><span></span><span class="iop-ticks">${axisHtml(g)}</span><span></span>${g === "format" ? "" : "<span></span>"}</div>
<div class="iop-axis-label" aria-hidden="true">${axisLabel}; bar: median, line: range</div>
<figcaption>${esc(CAPTION[g])}</figcaption>
</figure>`;
}
