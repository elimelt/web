// A still plot: read speed of one disk by the size of each read, one read at a time and sixteen.

import data from "./data.json" with { type: "json" };

/** [bytes, lowest, median, highest] in MB/s */
export const series: Record<string, number[][]> = data;
const XS = [4096, 8 * 2 ** 20];
const YS = [50, 5000];
const W = 1000;
const H = 500;
const part = (v: number, [lo, hi]: number[]): number => Math.log(v / lo) / Math.log(hi / lo);
const x = (bytes: number): number => part(bytes, XS);
const y = (mbs: number): number => 1 - part(mbs, YS);
const pct = (v: number): string => `${(100 * v).toFixed(2)}%`;
const f = (v: number): string => v.toFixed(1);
export const speed = (at: string, bytes: number): number => series[at].find((p) => p[0] === bytes)![2];
const size = (b: number): string => (b < 2 ** 20 ? `${b / 1024} KiB` : `${b / 2 ** 20} MiB`);
const LAYOUTS = [2 ** 15, 2 ** 21];

export function render(): string {
  const svg = Object.entries(series)
    .map(([q, s]) => {
      const dash = q === "1" ? "" : ' stroke-dasharray="6 5"';
      const attrs = 'fill="none" stroke="currentColor" vector-effect="non-scaling-stroke"';
      const spread = s.map((p) => `<path d="M${f(x(p[0]) * W)} ${f(y(p[1]) * H)}V${f(y(p[3]) * H)}" ${attrs} stroke-opacity="0.4" stroke-width="4"/>`).join("");
      return `${spread}<polyline points="${s.map((p) => `${f(x(p[0]) * W)},${f(y(p[2]) * H)}`).join(" ")}" ${attrs} stroke-width="2"${dash}/>`;
    })
    .join("");
  const marks = LAYOUTS.map((b) => `<i style="left:${pct(x(b))};top:${pct(y(speed("1", b)))}"></i><b class="${b === LAYOUTS[0] ? "ps-under" : "ps-over"}" style="left:${pct(x(b))};top:${pct(y(speed("1", b)))}">${speed("1", b).toLocaleString("en-US")}</b>`).join("");
  const rows = [100, 1000].map((v) => `<span class="ps-y" style="top:${pct(y(v))}"><em>${v.toLocaleString("en-US")}${v === 1000 ? " MB/s" : ""}</em></span>`).join("");
  const ticks = [4096, 2 ** 15, 2 ** 18, 2 ** 21].map((b) => `<span style="left:${pct(x(b))}">${size(b)}</span>`).join("");
  return `<div class="ps-plot" role="img" aria-label="Disk speed by read size, both scales logarithmic. One read at a time: ${speed("1", LAYOUTS[0])} MB/s in 32 KiB pieces, ${speed("1", LAYOUTS[1])} in 2 MiB pieces. Sixteen at a time: ${speed("16", LAYOUTS[0])} and ${speed("16", LAYOUTS[1])}.">${rows}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${svg}</svg>${marks}<span class="ps-name" style="right:${pct(1 - x(26000))};top:${pct(y(speed("16", 2 ** 15)) - 0.07)}">16 at a time</span><span class="ps-name" style="left:${pct(x(90000))};top:${pct(y(speed("1", 2 ** 16)) + 0.02)}">1 at a time</span></div>
<p class="ps-x" aria-hidden="true">${ticks}</p><p class="ps-note">size of each read</p>`;
}
