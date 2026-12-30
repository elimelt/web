// Still drawing of one recorded overload: offered against completed, and latency.

import { bins } from "./data.ts";

const STEP = 0.25;
const END = bins.length * STEP;
const W = 1100;
const RATE = 1500;
const LAT = 1000;

const x = (t: number): string => String((t / END) * W);
const pc = (t: number): string => `${((t / END) * 100).toFixed(2)}%`;
const steps = (k: 0 | 1): string => bins.map((b, i) => `${i ? "V" : `M0 `}${RATE - b[k]}H${x((i + 1) * STEP)}`).join("");
const gap = (more: 0 | 1, less: 0 | 1, from: number, to: number): string =>
  bins
    .map((b, i) => {
      const t = i * STEP;
      if (t < from || t >= to || b[more] <= b[less]) return "";
      return `M${x(t)} ${RATE - b[more]}H${x(t + STEP)}V${RATE - b[less]}H${x(t)}Z`;
    })
    .join("");

export function render(): string {
  const latency = bins.map((b, i) => `${i ? "L" : "M"}${x((i + 0.5) * STEP)} ${LAT - b[2]}`).join("");
  const at = (t: number, bottom: number, cls: string, words: string) => `<span class="lo-word ${cls}" style="left:${pc(t)};bottom:${bottom}%">${words}</span>`;
  const ticks = [0, 3, 7, 10].map((t) => `<span style="left:${pc(t)}">${t} s</span>`).join("");
  return `<p class="lo-head">Requests per second</p>
<div class="lo-strip lo-rate"><svg viewBox="0 0 ${W} ${RATE}" preserveAspectRatio="none" aria-hidden="true"><path class="lo-owed" d="${gap(0, 1, 3, 7)}"/><path class="lo-paid" d="${gap(1, 0, 7, 9)}"/><path class="lo-offered" d="${steps(0)}"/><path class="lo-completed" d="${steps(1)}"/><path class="lo-base" d="M0 ${RATE}H${W}"/></svg>
${at(0.1, 43, "", "500 arrive")}${at(3.1, 92, "lo-o", "1,200 arrive, 848 too many")}${at(3.1, 54, "", "990 answered")}${at(8.9, 60, "lo-b", "answered<br>later")}</div>
<p class="lo-head">Mean latency, by the time the requests arrive</p>
<div class="lo-strip lo-latency"><svg viewBox="0 0 ${W} ${LAT}" preserveAspectRatio="none" aria-hidden="true"><path class="lo-lat" d="${latency}"/><path class="lo-base" d="M0 ${LAT}H${W}"/></svg>
${at(0.1, 6, "", "under 3 ms")}${at(7.2, 83, "", "824 ms")}${at(8.9, 6, "", "under 3 ms")}</div>
<div class="lo-axis" aria-hidden="true">${ticks}</div>`;
}
