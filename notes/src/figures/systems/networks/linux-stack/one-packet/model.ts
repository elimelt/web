// Recorded packets and what every CPU was doing for them. Written by reduce.py.
import data from "../../../../../../content/systems/networks/linux-stack/one-packet-experiments/paths.json" with { type: "json" };

export type Way = "sleep-other" | "awake-other" | "sleep-same" | "awake-same" | "spin-other" | "spin-same";
export type Mark = "irq_end" | "softirq" | "gro" | "stack" | "ready" | "waking" | "ipi_send" | "ipi_arrive" | "runnable" | "switch" | "received" | "back" | "poll_end" | "softirq_end";
/** Nanoseconds since the interrupt handler was entered. */
export type Times = Partial<Record<Mark, number>> & { ready: number; back: number; poll_end: number };

/** work: a CPU handles the packet. tell: the kernel is bringing the reader to
    run. away: an interrupt from one CPU to the other is under way, and neither
    runs the kernel. spin: the reader asks in vain. */
export interface Span { from: number; to: number; kind: "work" | "tell" | "away" | "spin" }

const names = data.shown as Mark[];
const ways = data.ways as Record<Way, (number | null)[][]>;

/** Recorded packets of each way of waiting. */
export const ANSWERS = data.answers;

/** The average time line of the 40 or so packets around percentile p, a multiple of 5 from 5 to 95. */
export function around(way: Way, p: number): Times {
  const out: Partial<Record<Mark, number>> = {};
  ways[way][p / 5 - 1].forEach((ns, i) => {
    if (ns !== null) out[names[i]] = ns;
  });
  return out as Times;
}

/** One recorded packet of the middle tenth of sleep-other, the one whose marks are closest to the medians. */
export const typical = data.typical as Required<Times>;

/** The two CPUs' time lines. The interrupt goes to CPU 2; the second list is
    empty when the reader waits there too. */
export function spans(way: Way, m: Times): { cpu2: Span[]; cpu1: Span[] } {
  const work: Span = { from: 0, to: m.ready, kind: "work" };
  const same = way.endsWith("same");
  if (way.startsWith("spin")) {
    if (same) return { cpu2: [{ from: 0, to: m.back, kind: "work" }], cpu1: [] };
    return { cpu2: [work], cpu1: [{ from: 0, to: m.ready, kind: "spin" }, { from: m.ready, to: m.back, kind: "work" }] };
  }
  const read: Span = { from: m.switch!, to: m.back, kind: "work" };
  if (same) return { cpu2: [work, { from: m.ready, to: m.switch!, kind: "tell" }, read], cpu1: [] };
  return {
    // The next stamp on CPU 2 after the sending is the end of its poll.
    cpu2: [work, { from: m.ready, to: m.ipi_send!, kind: "tell" }, { from: m.ipi_send!, to: m.poll_end, kind: "away" }],
    cpu1: [{ from: m.ipi_send!, to: m.ipi_arrive!, kind: "away" }, { from: m.ipi_arrive!, to: m.switch!, kind: "tell" }, read],
  };
}

/** From the moment the packet lies in the reader's queue to the moment the reader runs. */
export const telling = (way: Way, m: Times): number => (way.startsWith("spin") ? 0 : m.switch! - m.ready);

export const us = (ns: number): string => (ns < 99_950 ? (ns / 1000).toFixed(1) : String(Math.round(ns / 1000)));
