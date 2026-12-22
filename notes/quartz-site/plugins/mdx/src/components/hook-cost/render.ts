// Markup for the per-event cost figure: one group of measured
// configurations at a time, each a bar to its median on a logarithmic axis
// with a whisker from the fastest to the slowest run, the added cost over
// its baseline, and the CPU share that cost would take at the chosen event
// rate.

import { esc, num } from "../../shared/format";
import { GROUPS, added, cpuShare, pos, rowsOf, saturation, summaryOf, type Group, type Size } from "./model";

export interface Props {
  /** syscall | other | output | user */
  group?: string;
  caption?: string;
}

export interface State {
  group: Group;
  size: Size;
  /** log10 of the event rate per second. */
  rate: number;
}

const GROUP_LABEL: Record<Group, string> = {
  syscall: "Hooks on a system call",
  other: "Effect on other system calls",
  output: "Sending each event to user space",
  user: "Probing a user-space function",
};

export function stateFrom(props: Props): State {
  const g = (GROUPS as readonly string[]).includes(props.group ?? "") ? (props.group as Group) : "syscall";
  return { group: g, size: "16", rate: 5 };
}

export const fmtNs = (ns: number): string => (ns >= 1000 ? `${num(ns / 1000, ns >= 10000 ? 1 : 2)} µs` : ns >= 10 ? `${num(ns, 0)} ns` : `${num(ns, ns >= 1 ? 1 : 2)} ns`);
export const fmtRate = (r: number): string => {
  const v = 10 ** r;
  return v >= 1e6 ? `${num(v / 1e6, v >= 1e7 ? 0 : 1)} million` : v >= 1e3 ? `${num(v / 1e3, 0)},000` : `${num(v, 0)}`;
};
const pct = (x: number): string => (x >= 1 ? "over one CPU" : x >= 0.1 ? `${num(x * 100, 0)}% of a CPU` : x >= 0.001 ? `${num(x * 100, 1)}% of a CPU` : "under 0.1% of a CPU");

export function rowsHtml(s: State): string {
  const rate = 10 ** s.rate;
  const rows = rowsOf(s.group).map((r) => {
    const [med, lo, hi, n] = summaryOf(r, s.size);
    const add = added(r, s.size);
    const bar = `<div class="hkc-track"><span class="hkc-bar${r.base ? "" : " hkc-basebar"}" style="width:${(pos(med) * 100).toFixed(2)}%"></span><span class="hkc-whisk" style="left:${(pos(lo) * 100).toFixed(2)}%;width:${Math.max(0.4, (pos(hi) - pos(lo)) * 100).toFixed(2)}%"></span></div>`;
    let cost = "baseline";
    if (add !== null) {
      const share = cpuShare(Math.max(0, add), rate);
      cost = `+${fmtNs(Math.max(0, add))}; ${pct(share)}${share >= 1 ? ` (limit ${fmtRate(Math.log10(saturation(add)))}/s)` : ""}`;
    }
    return `<div class="hkc-row${share1(add, rate) ? " hkc-over" : ""}"><div class="hkc-label">${esc(r.label)}</div>${bar}<div class="hkc-val" title="${esc(`${n} runs, ${fmtNs(lo)} to ${fmtNs(hi)}`)}">${fmtNs(med)}</div><div class="hkc-cost">${esc(cost)}</div></div>`;
  });
  const ticks = [1, 10, 100, 1000, 10000].map((t) => `<span style="left:${(pos(t) * 100).toFixed(2)}%">${fmtNs(t)}</span>`).join("");
  return `<div class="hkc-rows">${rows.join("")}<div class="hkc-row hkc-axisrow"><div class="hkc-label"></div><div class="hkc-axis">${ticks}</div><div class="hkc-val"></div><div class="hkc-cost"></div></div></div>`;
}

const share1 = (add: number | null, rate: number): boolean => add !== null && cpuShare(add, rate) >= 1;

export function render(props: Props): string {
  const s = stateFrom(props);
  const caption = props.caption ?? "Time per event on Linux 6.18 in a 4-vCPU virtual machine: bars to the median of 5 runs, whiskers from the fastest to the slowest run. The CPU share is the added cost times the event rate.";
  const groups = GROUPS.map((g) => `<button type="button" class="hkc-group" data-group="${g}" aria-pressed="${g === s.group}" disabled>${esc(GROUP_LABEL[g])}</button>`).join("");
  const sizes = (["16", "128"] as Size[]).map((z) => `<button type="button" class="hkc-size" data-size="${z}" aria-pressed="${z === s.size}" disabled>${z}-byte events</button>`).join("");
  return `<figure class="hkc" data-state="${esc(JSON.stringify(s))}">
<div class="hkc-controls"><div class="hkc-groups" role="group" aria-label="Configurations">${groups}</div>
<div class="hkc-line"><label class="hkc-slider"><span>Event rate <output name="rate">${fmtRate(s.rate)}</output> per second</span><input type="range" name="rate" min="2" max="7" step="0.25" value="${s.rate}" disabled></label><div class="hkc-sizes" role="group" aria-label="Event size" data-part="sizes"${s.group === "output" ? "" : " hidden"}>${sizes}</div></div></div>
<div data-part="rows">${rowsHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
