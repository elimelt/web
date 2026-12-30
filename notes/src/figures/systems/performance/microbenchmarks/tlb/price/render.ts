import { count } from "#lib/format.ts";
import { LAST, PANELS, ROWS, START, place, saved, shown, type Row } from "./model.ts";

const H = 1000;
type Panel = (typeof PANELS)[number];
const across = (p: Panel, i: number): number => (i - p.from) / (p.to - p.from);
const pc = (share: number): string => `${(100 * share).toFixed(2)}%`;
const up = (p: Panel, ns: number): number => ns / p.top;

export function size(bytes: number): string {
  const mib = bytes / 2 ** 20;
  if (mib >= 1000) return `${Number((mib / 1024).toFixed(1))} GiB`;
  if (mib >= 0.99) return `${Number(mib.toFixed(mib < 10 ? 1 : 0))} MiB`;
  return `${Math.round(mib * 1024)} KiB`;
}

export const panelOf = (i: number): number => (i <= PANELS[0].to ? 0 : 1);
export const leftOf = (panel: number, i: number): string => pc(across(PANELS[panel], i));
export const bottomOf = (panel: number, ns: number): string => pc(up(PANELS[panel], ns));

/** The values the sum under the charts shows for one size. */
export function sum(i: number) {
  const r = ROWS[i];
  const pages = (n: number): string => `${count(Math.round(n))} page${Math.round(n) === 1 ? "" : "s"}`;
  return {
    region: size(r.bytes),
    small: shown(r.small.median).toFixed(1),
    big: shown(r.big.median).toFixed(1),
    saved: saved(r).toFixed(1).replace("-", "−"),
    smallPages: pages(r.pages),
    bigPages: pages(r.huge),
  };
}
export const spoken = (i: number): string => {
  const s = sum(i);
  return `${s.region}: ${s.small} ns with 4 KiB pages, ${s.big} ns with 2 MiB pages, ${s.saved} ns apart`;
};

function chart(n: number, grid: number[], ticks: [number, string, string][], extra: string): string {
  const p = PANELS[n];
  const rows = ROWS.slice(p.from, p.to + 1);
  const W = 1000;
  const x = (i: number): string => (W * across(p, i)).toFixed(1);
  const y = (ns: number): string => (H - H * up(p, ns)).toFixed(1);
  const points = (of: (r: Row) => number): string[] => rows.map((r, k) => `${x(p.from + k)} ${y(of(r))}`);
  const small = points((r) => r.small.median);
  const big = points((r) => r.big.median);
  const spread = (key: "small" | "big"): string => rows.map((r, k) => `M${x(p.from + k)} ${y(r[key].min)}V${y(r[key].max)}`).join("");
  const lines = grid.map((g) => `M0 ${y(g)}H${W}`).join("");
  const labels = grid.map((g) => `<span class="tp-ns" style="bottom:${bottomOf(n, g)}">${g}${g === grid.at(-1) ? " ns" : ""}</span>`).join("");
  const axis = ticks.map(([i, bytes, pages]) => `<span style="left:${leftOf(n, i)}">${bytes}<small>${pages}</small></span>`).join("");
  const here = panelOf(START) === n;
  const r = ROWS[START];
  return `<div class="tp-chart" data-chart="${n}"><div class="tp-plot">
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="tp-grid" d="${lines}"/><path class="tp-between" d="M${small.join("L")}L${[...big].reverse().join("L")}Z"/><path class="tp-runs tp-small" d="${spread("small")}"/><path class="tp-runs tp-big" d="${spread("big")}"/><path class="tp-line tp-small" fill="none" d="M${small.join("L")}"/><path class="tp-line tp-big" fill="none" d="M${big.join("L")}"/><path class="tp-base" d="M0 ${H}H${W}"/></svg>
${labels}${extra}<span class="tp-at" data-at${here ? "" : " hidden"} style="left:${leftOf(n, START)}"></span><i class="tp-dot tp-small" data-dot="small"${here ? "" : " hidden"} style="left:${leftOf(n, START)};bottom:${bottomOf(n, r.small.median)}"></i><i class="tp-dot tp-big" data-dot="big"${here ? "" : " hidden"} style="left:${leftOf(n, START)};bottom:${bottomOf(n, r.big.median)}"></i></div>
<div class="tp-axis" aria-hidden="true">${axis}</div></div>`;
}

export function render(): string {
  const word = (n: number, i: number, ns: number, cls: string, words: string): string => `<span class="tp-word ${cls}" style="left:${leftOf(n, i)};bottom:${bottomOf(n, ns)}">${words}</span>`;
  const fills = (entries: number, side = ""): string => `<span class="tp-full${side}" style="left:${leftOf(0, place(entries))}"><b>${count(entries)}</b></span>`;
  const left = `${fills(96)}${fills(2048, " tp-before")}${word(0, 14.2, 18, "tp-small tp-end", "4 KiB pages")}${word(0, 21.8, 1.2, "tp-big tp-end", "2 MiB pages")}`;
  const right = `<span class="tp-other" style="height:${bottomOf(1, PANELS[0].top)}"></span>${word(1, 22.25, 105, "tp-note", "the chart above")}${word(1, 31.4, 420, "tp-small tp-end", "4 KiB pages")}${word(1, 31.6, 85, "tp-big", "2 MiB pages")}`;
  const s = sum(START);
  return `<p class="tp-head">Nanoseconds per load, by size of the region</p>
<div class="tp-charts">${chart(0, [10, 20, 30, 40], [[0, "32 KiB", "8 pages"], [6, "256 KiB", "64"], [12, "2 MiB", "512"], [18, "16 MiB", "4,096"]], left)}${chart(1, [200, 400, 600], [[22, "64 MiB", "16,384"], [26, "256 MiB", "65,536"], [30, "1 GiB", "262,144"], [34, "4 GiB", "1,048,576"]], right)}</div>
<div class="tp-sum"><p class="tp-region"><label><b data-part="region">${s.region}</b><input type="range" name="size" min="0" max="${LAST}" value="${START}" aria-label="Size of the region" aria-valuetext="${spoken(START)}" disabled></label></p>
<p class="tp-terms"><span class="tp-small"><b data-part="small">${s.small}</b><small data-part="smallPages">${s.smallPages}</small></span><i>−</i><span class="tp-big"><b data-part="big">${s.big}</b><small data-part="bigPages">${s.bigPages}</small></span><i>=</i><span class="tp-saved"><b><span data-part="saved">${s.saved}</span> ns</b><small>small pages cost</small></span></p></div>
<p class="tp-key">Lines are medians of five runs, thin bars the fastest and slowest. Dashed: as many 4 KiB pages as the first-level TLB (96) and the second (2,048) have entries.</p>`;
}
