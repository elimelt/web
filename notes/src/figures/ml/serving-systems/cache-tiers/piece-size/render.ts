// A still plot: read speed of one disk by the size of each read, one read at a time.

import data from "./data.json" with { type: "json" };

/** [bytes, lowest, median, highest] in MB/s */
export const series: number[][] = data;
const XS = [4096, 8 * 2 ** 20];
const YS = [50, 5000];
const W = 1000;
const H = 500;
const part = (v: number, [lo, hi]: number[]): number => Math.log(v / lo) / Math.log(hi / lo);
const x = (bytes: number): number => part(bytes, XS);
const y = (mbs: number): number => 1 - part(mbs, YS);
const pct = (v: number): string => `${(100 * v).toFixed(2)}%`;
const f = (v: number): string => v.toFixed(1);
export const speed = (bytes: number): number => series.find((p) => p[0] === bytes)![2];
const size = (b: number): string => (b < 2 ** 20 ? `${b / 1024} KiB` : `${b / 2 ** 20} MiB`);
const gb = (mbs: number): string => `${Number((mbs / 1000).toPrecision(2))} GB/s`;
const LAYOUTS = [2 ** 15, 2 ** 21];

export function render(): string {
  const line = `<polyline class="ps-path" points="${series.map((p) => `${f(x(p[0]) * W)},${f(y(p[2]) * H)}`).join(" ")}" vector-effect="non-scaling-stroke"/>`;
  const marks = LAYOUTS.map((b) => {
    const at = `style="left:${pct(x(b))};top:${pct(y(speed(b)))}"`;
    return `<i ${at}></i><b class="${b === LAYOUTS[0] ? "ps-under" : "ps-over"}" ${at}>${size(b)}: ${gb(speed(b))}</b>`;
  }).join("");
  const rows = [100, 1000].map((v) => `<span class="ps-y" style="top:${pct(y(v))}"><em>${gb(v)}</em></span>`).join("");
  const ticks = [4096, 2 ** 15, 2 ** 18, 2 ** 21].map((b) => `<span style="left:${pct(x(b))}">${size(b)}</span>`).join("");
  return `<div class="ps-plot" role="img" aria-label="Disk speed by read size: ${LAYOUTS.map((b) => `${gb(speed(b))} in pieces of ${size(b)}`).join(", ")}.">${rows}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${line}</svg>${marks}</div>
<p class="ps-x" aria-hidden="true">${ticks}</p><p class="ps-note">size of each read, one read at a time (both scales logarithmic)</p>`;
}
