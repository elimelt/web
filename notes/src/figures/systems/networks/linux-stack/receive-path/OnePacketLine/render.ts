// One packet's time line, drawn to scale and downwards: 26 pixels are a microsecond.
import { spans, typical as m, us } from "../model.ts";
import type { Span } from "../model.ts";

export const PX = 26;
const y = (ns: number): number => Math.round((ns / 1000) * PX);

const bars = (list: Span[]): string => list.map((s) => `<i class="ol-bar ol-${s.kind}" style="top:${y(s.from)}px;height:${y(s.to) - y(s.from)}px"></i>`).join("");

export const EVENTS: [ns: number, cpu: 1 | 2, words: string][] = [
  [0, 2, "the card interrupts CPU 2"],
  [m.softirq, 2, "the softirq polls the ring"],
  [m.gro, 2, "the packet is out of the ring"],
  [m.stack, 2, "IP and UDP process it"],
  [m.ready, 2, "<b>in the socket’s queue</b>"],
  [m.ipi_send, 2, "CPU 2 sends CPU 1 an IPI"],
  [m.poll_end, 2, "CPU 2 finishes its poll"],
  [m.ipi_arrive, 1, "the IPI arrives at CPU 1"],
  [m.runnable, 1, "the program is runnable"],
  [m.switch, 1, "CPU 1 switches to the program"],
  [m.back, 1, "<b><code>recv</code> returns</b>"],
];

/** What the long stretches are, written beside them. */
export const NOTES: [ns: number, words: string][] = [
  [m.ipi_send, `<b>${us(m.ipi_arrive - m.ipi_send)} µs for one inter-processor interrupt (IPI).</b> CPU 2 is blocked until the hypervisor has accepted it.`],
  [m.poll_end, "CPU 1 had halted, and the hypervisor is starting it again. The packet waits in the queue."],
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
<p class="ol-key"><span><i class="ol-k ol-work"></i>processing the packet</span> <span><i class="ol-k ol-tell"></i>waking the program</span> <span><i class="ol-k ol-away"></i>IPI in transit</span></p>`;
}
