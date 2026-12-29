import { packet, spans, telling, us } from "../model.ts";
import type { Span, Way } from "../model.ts";

/** Microseconds across the drawing, the same in every state. */
export const WIDE = 60;
export const START = 50;

export const ROWS: [way: Way, words: string][] = [
  ["sleep-other", "Sleeps on CPU 1"],
  ["awake-other", "Sleeps on CPU 1 (kept awake)"],
  ["spin-other", "Spins on CPU 1"],
  ["sleep-same", "Sleeps on CPU 2"],
  ["awake-same", "Sleeps on CPU 2 (kept awake)"],
  ["spin-same", "Spins on CPU 2"],
];

const x = (ns: number): number => Math.min(100, ns / 10 / WIDE);

function lane(cpu: number, list: Span[]): string {
  const bars = list
    .filter((s) => x(s.from) < 100)
    .map((s) => `<i class="pp-${s.kind}" style="left:${x(s.from).toFixed(2)}%;width:${(x(s.to) - x(s.from)).toFixed(2)}%"></i>`)
    .join("");
  return `<div class="pp-lane"><span>CPU ${cpu}</span><div>${bars}</div></div>`;
}

export function rowsHtml(p: number): string {
  return ROWS.map(([way, words]) => {
    const m = packet(way, p);
    const s = spans(way, m);
    const tell = telling(way, m);
    const off = m.back / 1000 > WIDE;
    return `<li data-way="${way}"><p>${words}: <b>${us(m.back)} µs</b>${off ? " <small>runs off the drawing</small>" : ""}</p>
<div class="pp-lanes${off ? " pp-off" : ""}" role="img" aria-label="${us(tell)} of ${us(m.back)} microseconds go into getting the program to run">${lane(2, s.cpu2)}${s.cpu1.length ? lane(1, s.cpu1) : ""}</div></li>`;
  }).join("");
}

export const rank = (p: number): string => (p === 50 ? "the median packet: half were faster" : `${p} of 100 packets ${p === 1 ? "was" : "were"} at least this fast`);

export function render(p = START): string {
  const ticks = Array.from({ length: WIDE / 10 + 1 }, (_, i) => `<span style="left:${((i * 10) / WIDE) * 100}%">${i * 10}</span>`).join("");
  return `<label class="pp-slide"><span data-part="rank">${rank(p)}</span><span class="pp-range"><small>fast</small><input type="range" name="percentile" min="1" max="99" value="${p}" aria-label="How fast a packet, as a percentile" aria-valuetext="${rank(p)}" disabled><small>slow</small></span></label>
<ol class="pp-rows" data-part="rows">${rowsHtml(p)}</ol>
<div class="pp-axis" aria-hidden="true"><div>${ticks}</div></div>
<p class="pp-key"><span class="pp-k pp-work"></span>working on the packet <span class="pp-k pp-tell"></span>getting the program to run <span class="pp-k pp-spin"></span>asking in vain <span class="pp-unit">µs since the interrupt</span></p>`;
}
