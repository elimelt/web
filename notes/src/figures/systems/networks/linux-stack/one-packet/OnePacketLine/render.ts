// One packet's time line, drawn to scale and downwards: 28 pixels are a microsecond.
import { spans, typical as m, us } from "../model.ts";
import type { Span } from "../model.ts";

export const PX = 28;
const y = (ns: number): number => Math.round((ns / 1000) * PX);

const bars = (list: Span[]): string => list.map((s) => `<i class="ol-bar ol-${s.kind}" style="top:${y(s.from)}px;height:${y(s.to) - y(s.from)}px"></i>`).join("");

export const EVENTS: [ns: number, cpu: 1 | 2, words: string][] = [
  [0, 2, "the card interrupts CPU 2"],
  [m.softirq, 2, "CPU 2 empties the card’s ring"],
  [m.gro, 2, "the packet is out of the ring"],
  [m.stack, 2, "on to IP, and to UDP"],
  [m.ready, 2, "<b>in the program’s queue</b>"],
  [m.ipi_send, 2, "CPU 2 sends CPU 1 an interrupt"],
  [m.poll_end, 2, "CPU 2 can go on, and is done"],
  [m.ipi_arrive, 1, "the interrupt arrives at CPU 1"],
  [m.runnable, 1, "the program is next to run"],
  [m.switch, 1, "CPU 1 runs the program"],
  [m.back, 1, "<b><code>recv</code> returns</b>"],
];

/** What the long stretches are, written beside them. */
export const NOTES: [ns: number, words: string][] = [
  [m.ipi_send, `<b>${us(m.ipi_arrive - m.ipi_send)} µs for one interrupt.</b> The hypervisor has to carry it from one CPU to the other. CPU 2 stands still while it is handed over.`],
  [m.poll_end, "CPU 1 had halted and isn’t running yet. The packet lies ready, and there is nothing that Linux could do for it."],
];

export function render(): string {
  const both = spans("sleep-other", m);
  const tall = y(m.back);
  const ticks = Array.from({ length: Math.floor(m.back / 5000) + 1 }, (_, i) => i * 5000)
    .map((ns) => `<span class="ol-tick" style="top:${y(ns)}px">${ns / 1000}</span>`)
    .join("");
  const items = [
    ...EVENTS.map(([ns, cpu, words]) => ({ ns, html: `<li class="ol-event ol-on${cpu}" style="top:${y(ns)}px"><span class="ol-t">${us(ns)}</span> ${words}</li>` })),
    ...NOTES.map(([ns, words]) => ({ ns: ns + 1, html: `<li class="ol-event ol-note" style="top:${y(ns) + 34}px"><span class="ol-said">${words}</span></li>` })),
  ].sort((a, b) => a.ns - b.ns);
  return `<div class="ol-heads" aria-hidden="true"><span class="ol-head ol-us">µs</span><span class="ol-head ol-two">CPU 2</span><span class="ol-head ol-one">CPU 1</span></div>
<div class="ol-body" style="height:${tall + 26}px">
<div class="ol-ticks" aria-hidden="true">${ticks}</div>
<div class="ol-lane ol-two" style="height:${tall}px" aria-hidden="true">${bars(both.cpu2)}</div>
<div class="ol-lane ol-one" style="height:${tall}px" aria-hidden="true">${bars(both.cpu1)}</div>
<ol class="ol-events">${items.map((i) => i.html).join("")}</ol>
</div>
<p class="ol-key"><span><i class="ol-k ol-work"></i>working on the packet</span> <span><i class="ol-k ol-tell"></i>getting the program to run</span> <span><i class="ol-k ol-away"></i>the interrupt between the CPUs</span></p>`;
}
