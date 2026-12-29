// One packet's time line, drawn to scale and downwards: 28 pixels are a microsecond.
import { spans, typical as m, us } from "../model.ts";
import type { Span } from "../model.ts";

export const PX = 28;
const y = (ns: number): number => Math.round((ns / 1000) * PX);

const bars = (list: Span[]): string => list.map((s) => `<i class="ol-${s.kind}" style="top:${y(s.from)}px;height:${y(s.to) - y(s.from)}px"></i>`).join("");

export const EVENTS: [ns: number, cpu: 1 | 2, words: string][] = [
  [0, 2, "the card interrupts CPU 2"],
  [m.softirq!, 2, "CPU 2 begins to empty the card’s ring"],
  [m.gro!, 2, "the packet is out of the ring"],
  [m.stack!, 2, "on to IP, and to UDP"],
  [m.ready, 2, "<b>in the program’s queue</b>"],
  [m.softirq_end, 2, "CPU 2 has nothing left to do"],
  [m.ipi_arrive!, 1, "CPU 1 is interrupted"],
  [m.switch!, 1, "CPU 1 runs the program"],
  [m.back, 1, "<b><code>recv</code> returns</b>"],
];

export function render(): string {
  const both = spans("sleep-other", m);
  const tall = y(m.back);
  const ticks = Array.from({ length: Math.floor(m.back / 5000) + 1 }, (_, i) => i * 5000)
    .map((ns) => `<span style="top:${y(ns)}px">${ns / 1000}</span>`)
    .join("");
  const items = EVENTS.map(([ns, cpu, words]) => `<li class="ol-on${cpu}" style="top:${y(ns)}px"><span class="ol-t">${us(ns)}</span> ${words}</li>`);
  const gap = `<li class="ol-gap" style="top:${y(m.ready) + 58}px"><span>${us(m.switch! - m.ready)} µs in which nobody works on the packet: CPU 2 is getting CPU 1 to run the program</span></li>`;
  items.splice(5, 0, gap);
  return `<div class="ol-heads" aria-hidden="true"><span class="ol-us">µs</span><span class="ol-two">CPU 2</span><span class="ol-one">CPU 1</span></div>
<div class="ol-body" style="height:${tall + 26}px">
<div class="ol-ticks" aria-hidden="true">${ticks}</div>
<div class="ol-lane ol-two" style="height:${tall}px" aria-hidden="true">${bars(both.cpu2)}</div>
<div class="ol-lane ol-one" style="height:${tall}px" aria-hidden="true">${bars(both.cpu1)}</div>
<ol class="ol-events">${items.join("")}</ol>
</div>
<p class="ol-key"><span class="ol-k ol-work"></span>working on the packet <span class="ol-k ol-tell"></span>getting the program to run</p>`;
}
