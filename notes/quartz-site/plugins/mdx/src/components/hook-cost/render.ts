// Markup for the per-event cost figure, a static figure: every measured
// configuration in its group, each a bar to its median time per event on a
// logarithmic axis with a whisker from the fastest to the slowest run, the
// added cost over its baseline, and the share of one CPU that cost takes at a
// fixed event rate. Output rows were measured with 16-byte and 128-byte
// events; the bar is the 16-byte median and a ring marks the 128-byte one.

import { esc, num } from "../../shared/format";
import { GROUPS, RATE, added, cpuShare, pos, rowsOf, summaryOf, type Group } from "./model";
import type { Row } from "./data";

export interface Props {
  caption?: string;
}

export const GROUP_LABEL: Record<Group, string> = {
  syscall: "Hooks on a system call",
  other: "Effect on other system calls",
  output: "Sending each event to user space (16-byte events; ring: 128-byte)",
  user: "Probing a user-space function",
};

export const fmtNs = (ns: number): string => (ns >= 1000 ? `${num(ns / 1000, ns >= 10000 ? 1 : 2)} µs` : ns >= 10 ? `${num(ns, 0)} ns` : `${num(ns, ns >= 1 ? 1 : 2)} ns`);

/** A share of one CPU as a percentage; "over 100%" when the added cost alone exceeds a CPU. */
export const pct = (x: number): string => (x > 1 ? "over 100%" : x >= 0.1 ? `${num(x * 100, 0)}%` : x >= 0.001 ? `${num(x * 100, 1)}%` : "under 0.1%");

const at = (v: number): string => `${(pos(v) * 100).toFixed(2)}%`;

export function rowHtml(r: Row): string {
  const [med, lo, hi, n] = summaryOf(r, "16");
  const add = added(r, "16");
  const ring = r.by_size ? `<span class="hkc-ring" style="left:${at(summaryOf(r, "128")[0])}"></span>` : "";
  const bar = `<div class="hkc-track" aria-hidden="true"><span class="hkc-bar${r.base ? "" : " hkc-basebar"}" style="width:${at(med)}"></span><span class="hkc-whisk" style="left:${at(lo)};width:${Math.max(0.4, (pos(hi) - pos(lo)) * 100).toFixed(2)}%"></span>${ring}</div>`;
  const plus = add === null ? "" : `+${fmtNs(Math.max(0, add))}`;
  const share = add === null ? "" : pct(cpuShare(Math.max(0, add), RATE));
  const label = `${r.label}: ${fmtNs(med)} per event, ${n} runs from ${fmtNs(lo)} to ${fmtNs(hi)}${add === null ? ", the baseline" : `, ${plus} over the baseline, ${share} of a CPU at 100,000 events per second`}`;
  return `<div class="hkc-row${add !== null && cpuShare(add, RATE) > 1 ? " hkc-over" : ""}" role="row" aria-label="${esc(label)}"><div class="hkc-label" role="rowheader">${esc(r.label)}</div>${bar}<div class="hkc-val" role="cell">${fmtNs(med)}</div><div class="hkc-add" role="cell">${plus}</div><div class="hkc-share" role="cell">${share}</div></div>`;
}

export function groupHtml(g: Group): string {
  return `<div class="hkc-group" role="rowgroup"><div class="hkc-ghead" role="row"><span role="columnheader">${esc(GROUP_LABEL[g])}</span></div>${rowsOf(g).map(rowHtml).join("")}</div>`;
}

export function render(props: Props = {}): string {
  const caption = props.caption ?? "Time per event on Linux 6.18 in a 4-vCPU virtual machine: bars to the median of 5 runs, whiskers from the fastest to the slowest run. The last column is the added time multiplied by 100,000 events per second.";
  // Round decades read as "10 ns" and "1 µs", not the values' "10.0 ns".
  const tickLabel = (t: number) => (t < 1000 ? `${t} ns` : `${t / 1000} µs`);
  const ticks = [1, 10, 100, 1000, 10000].map((t) => `<span style="left:${at(t)}">${tickLabel(t)}</span>`).join("");
  return `<figure class="hkc">
<div class="hkc-rows" role="table" aria-label="Measured time per event by configuration">
<div class="hkc-row hkc-colhead" role="row"><div class="hkc-label" role="columnheader">configuration</div><div class="hkc-axis" role="columnheader">${ticks}</div><div class="hkc-val" role="columnheader">median</div><div class="hkc-add" role="columnheader">added</div><div class="hkc-share" role="columnheader">CPU at 100k/s</div></div>
${GROUPS.map(groupHtml).join("\n")}
</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
