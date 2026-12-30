// Chandy and Lamport's markers laid over the recorded run. The transfers keep
// their recorded times. The markers are simulated: on each channel one takes
// as long as it did in the run's own snapshot, unless it has to keep its place
// among the transfers. On a connection of its own it keeps no place.

import { EVENTS, MESSAGES, RECORDED, RECORDED_MARKERS, amount, stateAt, type Cut } from "../run.ts";

export interface Marker { from: number; to: number; sent: number; got: number }
export interface Snapshot {
  start: { p: number; t: number };
  /** When each process recorded its balance. */
  at: number[];
  cut: Cut;
  markers: Marker[];
  /** Transfers recorded as on the wire. */
  channels: number[];
  total: number;
  end: number;
}

const DELAY = [0, 1, 2].map((from) =>
  [0, 1, 2].map((to) => {
    const m = RECORDED_MARKERS.find((x) => x.from[0] === from && x.to[0] === to);
    return m ? m.tTo - RECORDED.cl.t[from] : 0;
  }),
);

/** What a marker takes on a connection of its own, in microseconds: assumed. */
export const APART = 100;

/** The snapshot of the experiment: P3 began it. */
export const RECORDED_START = { p: 2, t: RECORDED.cl.t[2] };
const sentAt = (i: number): number => { const f = MESSAGES[i].from; return f ? EVENTS[f[0]][f[1] - 1].t : -Infinity; };
const gotAt = (i: number): number => { const [p, k] = MESSAGES[i].to; return EVENTS[p][k - 1].t; };

/** When a marker sent at `sent` arrives; in order, it stays between its neighbours. */
function arrival(from: number, to: number, sent: number, inOrder: boolean): number {
  if (!inOrder) return sent + APART;
  let got = sent + DELAY[from][to];
  MESSAGES.forEach((m, i) => {
    if (m.src !== from || m.dst !== to) return;
    if (sentAt(i) < sent) got = Math.max(got, gotAt(i) + 1);
  });
  MESSAGES.forEach((m, i) => {
    if (m.src === from && m.dst === to && sentAt(i) > sent) got = Math.min(got, gotAt(i) - 1);
  });
  return got;
}

export function snapshot(start: { p: number; t: number }, inOrder = true): Snapshot {
  const at = [Infinity, Infinity, Infinity];
  at[start.p] = start.t;
  const markers: Marker[] = [];
  const done = new Set<number>();
  while (done.size < 3) {
    const p = [0, 1, 2].filter((q) => !done.has(q)).sort((a, b) => at[a] - at[b])[0];
    done.add(p);
    for (const q of [0, 1, 2]) {
      if (q === p) continue;
      const got = arrival(p, q, at[p], inOrder);
      markers.push({ from: p, to: q, sent: at[p], got });
      at[q] = Math.min(at[q], got);
    }
  }
  const cut = at.map((t, p) => EVENTS[p].filter((e) => e.t < t).length);
  const channels = MESSAGES.flatMap((m, i) => {
    const mk = markers.find((x) => x.from === m.src && x.to === m.dst)!;
    return gotAt(i) > at[m.dst] && gotAt(i) < mk.got ? [i] : [];
  });
  const total = stateAt(cut).balances.reduce((a, b) => a + b, 0) + amount(channels);
  return { start, at, cut, markers, channels, total, end: Math.max(...markers.map((m) => m.got)) };
}

/** What the snapshot's sum gets wrong, which is nothing while markers keep their place. */
export function mistakes(s: Snapshot): { missed: number[]; twice: number[] } {
  const { flight, orphans } = stateAt(s.cut);
  return { missed: flight.filter((i) => !s.channels.includes(i)), twice: [...orphans, ...s.channels.filter((i) => !flight.includes(i))] };
}
