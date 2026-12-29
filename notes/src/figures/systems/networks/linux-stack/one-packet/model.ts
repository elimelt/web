// Recorded packets, one for each whole percentile of each way of waiting, and
// what every CPU was doing for them. Written by reduce.py; nothing is averaged.
import data from "../../../../../../content/systems/networks/linux-stack/one-packet-experiments/paths.json" with { type: "json" };

export type Way = "sleep-other" | "awake-other" | "sleep-same" | "awake-same" | "spin-other" | "spin-same";
export type Mark = "irq_end" | "softirq" | "gro" | "stack" | "ready" | "waking" | "ipi_send" | "ipi_arrive" | "runnable" | "switch" | "received" | "back" | "poll_end" | "softirq_end";
/** Nanoseconds since the interrupt handler was entered. */
export type Packet = Partial<Record<Mark, number>> & { ready: number; back: number; softirq_end: number };

/** work: the kernel or the reader handles the packet. tell: the packet is
    ready, and the reader is being brought to run. spin: the reader asks in vain. */
export interface Span { from: number; to: number; kind: "work" | "tell" | "spin" }

const names = data.marks as Mark[];
const ways = data.ways as Record<Way, { answers: number; at: (number | null)[][] }>;

export const answers = (way: Way): number => ways[way].answers;

/** The recorded packet that at least p percent of the packets were as fast as. */
export const packet = (way: Way, p: number): Packet => named(ways[way].at[p - 1]);

function named(at: (number | null)[]): Packet {
  const out: Partial<Record<Mark, number>> = {};
  names.forEach((name, i) => {
    if (at[i] !== null) out[name] = at[i]!;
  });
  return out as Packet;
}

/** One packet of the middle tenth of sleep-other, the one whose marks are closest to the medians. */
export const typical: Packet = named(data.typical);

/** The two CPUs' time lines. The interrupt goes to CPU 2; the second list is
    empty when the reader waits there too. */
export function spans(way: Way, m: Packet): { cpu2: Span[]; cpu1: Span[] } {
  const work: Span = { from: 0, to: m.ready, kind: "work" };
  const same = way.endsWith("same");
  if (way.startsWith("spin")) {
    if (same) return { cpu2: [work, { from: m.ready, to: m.back, kind: "work" }], cpu1: [] };
    // It can take the packet before CPU 2 gets to saying that there is one.
    const got = Math.min(m.ready, m.received!);
    return { cpu2: [work], cpu1: [{ from: 0, to: got, kind: "spin" }, { from: got, to: m.back, kind: "work" }] };
  }
  const read: Span = { from: m.switch!, to: m.back, kind: "work" };
  if (same) return { cpu2: [work, { from: m.ready, to: m.switch!, kind: "tell" }, read], cpu1: [] };
  // Now and then CPU 1 is up for another reason and runs the reader before the interrupt gets there.
  const called = m.ipi_arrive !== undefined && m.ipi_arrive < m.switch!;
  return {
    cpu2: [work, { from: m.ready, to: m.softirq_end, kind: "tell" }],
    cpu1: called ? [{ from: m.ipi_arrive!, to: m.switch!, kind: "tell" }, read] : [read],
  };
}

/** From the moment the packet lies in the reader's queue to the moment the reader runs. */
export const telling = (way: Way, m: Packet): number => (way.startsWith("spin") ? 0 : m.switch! - m.ready);

export const us = (ns: number): string => (ns < 99_950 ? (ns / 1000).toFixed(1) : String(Math.round(ns / 1000)));
