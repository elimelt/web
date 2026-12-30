import { ANSWERS, around, spans, telling, us } from "../model.ts";
import type { Span, Way } from "../model.ts";

/** Microseconds across the drawing, the same in every state. */
export const WIDE = 60;
export const START = 50;

export const ROWS: [way: Way, words: string][] = [
  ["sleep-other", "Sleeps on CPU 1"],
  ["awake-other", "Sleeps on busy CPU 1"],
  ["spin-other", "Spins on CPU 1"],
  ["sleep-same", "Sleeps on CPU 2"],
  ["awake-same", "Sleeps on busy CPU 2"],
  ["spin-same", "Spins on CPU 2"],
];

const x = (ns: number): number => Math.min(100, ns / 10 / WIDE);

function lane(cpu: number, list: Span[]): string {
  const end = list.at(-1)?.to ?? 0;
  const beyond = x(end) < 100 ? "" : `<small class="pp-beyond">to ${us(end)} →</small>`;
  const bars = list
    .filter((s) => x(s.from) < 100)
    .map((s) => `<i class="pp-bar pp-${s.kind}" style="left:${x(s.from).toFixed(2)}%;width:${(x(s.to) - x(s.from)).toFixed(2)}%"></i>`)
    .join("");
  return `<div class="pp-lane"><span class="pp-cpu">CPU ${cpu}</span><div class="pp-strip">${bars}${beyond}</div></div>`;
}

export function rowsHtml(p: number): string {
  return ROWS.map(([way, words]) => {
    const m = around(way, p);
    const s = spans(way, m);
    const wait = telling(way, m);
    const split = wait ? `${us(wait)} to wake it` : "";
    return `<li class="pp-row" data-way="${way}"><p class="pp-name">${words}: <b class="pp-total">${us(m.back)} µs</b>${split && `, <small class="pp-small">${split}</small>`}</p>
<div class="pp-lanes" aria-hidden="true">${lane(2, s.cpu2)}${s.cpu1.length ? lane(1, s.cpu1) : ""}</div></li>`;
  }).join("");
}

export const rank = (p: number): string =>
  p === 50 ? "Packets of middling speed" : p < 50 ? `Packets faster than ${100 - p} in 100` : `Packets slower than ${p} in 100`;

export function render(p = START): string {
  const ticks = Array.from({ length: WIDE / 10 + 1 }, (_, i) => `<span class="pp-tick" style="left:${((i * 10) / WIDE) * 100}%">${i * 10}${i * 10 === WIDE ? " µs" : ""}</span>`).join("");
  return `<label class="pp-slide"><span class="pp-rank" data-part="rank">${rank(p)}</span><span class="pp-range"><small class="pp-small">fast</small><input class="pp-input" type="range" name="percentile" min="5" max="95" step="5" value="${p}" aria-label="How slow the packets are, as a percentile" aria-valuetext="${rank(p)}" disabled><small class="pp-small">slow</small></span></label>
<ol class="pp-rows" data-part="rows">${rowsHtml(p)}</ol>
<div class="pp-axis" aria-hidden="true"><div class="pp-ticks">${ticks}</div></div>
<p class="pp-key"><span><i class="pp-k pp-work"></i>working on the packet</span> <span><i class="pp-k pp-tell"></i>getting the program to run</span> <span><i class="pp-k pp-away"></i>the interrupt between the CPUs</span> <span><i class="pp-k pp-spin"></i>asking in vain</span></p>
<p class="pp-key">Time since the card’s interrupt. Each row is the average of 40 recorded packets out of ${ANSWERS}.</p>`;
}
