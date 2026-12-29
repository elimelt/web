// Markup: the upload rate against the number of parts, and under the axis the
// parts themselves, blue as far as they fill the link and orange beyond.

import { MOST, NETS, PART, enough, rate, seconds } from "./model.ts";

export const START = { n: 20, net: "now" };
const TOP = 110;

const pct = (v: number): string => `${(v * 100).toFixed(3)}%`;
export const left = (n: number): string => pct((n - 1) / (MOST - 1));
const plural = (n: number): string => `${n} part${n === 1 ? "" : "s"}`;

export function curve(key: string): string {
  const net = NETS[key];
  return Array.from({ length: MOST }, (_, i) => `${(((i + 1) - 1) / (MOST - 1) * 1000).toFixed(1)},${(TOP - rate(net, i + 1)).toFixed(1)}`).join(" ");
}

/** Everything the figure says about one state. */
export function say(n: number, key: string) {
  const net = NETS[key];
  const s = seconds(net, n);
  return {
    left: left(n),
    up: pct(rate(net, n) / TOP),
    enough: enough(net),
    held: `${plural(n)}, ${n * PART} MB`,
    rate: `${rate(net, n)} MB/s`,
    seconds: `${Number(s.toFixed(1))} s`,
    waiting: plural(Math.max(0, n - enough(net))),
    text: `${plural(n)} held`,
  };
}

export const kind = (i: number, n: number, needed: number): string => (i > n ? "" : i > needed ? "over" : "used");

export function render(): string {
  const { n, net } = START;
  const s = say(n, net);
  const ticks = [1, ...Array.from({ length: MOST / 10 }, (_, i) => (i + 1) * 10)];
  return `<div class="ph-body" style="--at:${s.left};--up:${s.up}">
<p class="ph-head">Upload rate, MB/s</p>
<div class="ph-plot" data-part="plot">
${[0, 50, 100].map((v) => `<span class="ph-y" style="bottom:${pct(v / TOP)}">${v}</span>`).join("")}
<svg viewBox="0 0 1000 ${TOP}" preserveAspectRatio="none" aria-hidden="true"><polyline data-part="curve" points="${curve(net)}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
<i class="ph-dot"></i>
</div>
<input type="range" name="n" min="1" max="${MOST}" step="1" value="${n}" disabled aria-label="Parts held at once" aria-valuetext="${s.text}">
<div class="ph-parts" data-part="parts" aria-hidden="true">${Array.from({ length: MOST }, (_, i) => `<i style="left:${left(i + 1)}" class="${kind(i + 1, n, s.enough)}"></i>`).join("")}</div>
<div class="ph-ruler" aria-hidden="true">${ticks.map((t) => `<span style="left:${left(t)}">${t}</span>`).join("")}</div>
<i class="ph-mark" aria-hidden="true"></i>
</div>
<dl class="ph-say" aria-live="polite">
<div><dt>held in memory</dt><dd data-part="held">${s.held}</dd></div>
<div><dt>upload rate</dt><dd data-part="rate">${s.rate}</dd></div>
<div><dt>one part takes</dt><dd data-part="seconds">${s.seconds}</dd></div>
<div><dt><i></i>more than needed</dt><dd data-part="waiting">${s.waiting}</dd></div>
</dl>
<fieldset class="ph-net"><legend>The network</legend>${Object.entries(NETS).map(([k, v]) => `<label><input type="radio" name="net" value="${k}"${k === net ? " checked" : ""} disabled>${v.name}</label>`).join("")}</fieldset>`;
}
