// One link shared by several flows, seen twice: a fluid link that serves every
// busy flow at once, and a wire that sends whole packets one after another.
// The link carries 8 Mb/s, which is one byte per microsecond, so times here
// are in microseconds and equal the bytes the link has sent. No DOM.

export interface Packet {
  id: number;
  flow: string;
  /** Place in its flow, from 1. */
  k: number;
  size: number;
  at: number;
}

/** A stretch of time in which one packet has one unchanging strip of the fluid link. */
export interface Piece {
  id: number;
  from: number;
  to: number;
  /** Top and height of the strip, as parts of the link. */
  top: number;
  part: number;
}

export interface Fluid {
  finish: number[];
  start: number[];
  pieces: Piece[];
}

export type Weights = Record<string, number>;

export function flow(name: string, sizes: number[], at = 0): Omit<Packet, "id">[] {
  return sizes.map((size, i) => ({ flow: name, k: i + 1, size, at }));
}

export function packets(...flows: Omit<Packet, "id">[][]): Packet[] {
  return flows.flat().map((p, id) => ({ ...p, id }));
}

export const flowsOf = (ps: Packet[]): string[] => [...new Set(ps.map((p) => p.flow))];

const EPS = 1e-6;

/** Serves the packets as a fluid: no numbers, only bytes left to drain. */
export function fluid(ps: Packet[], weights: Weights = {}): Fluid {
  const names = flowsOf(ps);
  const w = (f: string) => weights[f] ?? 1;
  const left = ps.map((p) => p.size);
  const finish = ps.map(() => 0);
  const start = ps.map(() => -1);
  const pieces: Piece[] = [];
  const head = (f: string, t: number) => ps.find((p) => p.flow === f && left[p.id] > 0 && p.at <= t + EPS);
  let t = 0;
  while (left.some((l) => l > 0)) {
    const heads = names.map((f) => head(f, t)).filter((p) => p !== undefined);
    const arrivals = ps.filter((p) => p.at > t + EPS).map((p) => p.at);
    const next = Math.min(Infinity, ...arrivals);
    if (!heads.length) {
      t = next;
      continue;
    }
    const all = heads.reduce((s, p) => s + w(p.flow), 0);
    const until = Math.min(next, ...heads.map((p) => t + (left[p.id] * all) / w(p.flow)));
    let top = 0;
    for (const p of heads) {
      const part = w(p.flow) / all;
      if (start[p.id] < 0) start[p.id] = t;
      const before = pieces.findLast((q) => q.id === p.id);
      if (before && Math.abs(before.part - part) < EPS && Math.abs(before.top - top) < EPS) before.to = until;
      else pieces.push({ id: p.id, from: t, to: until, top, part });
      left[p.id] -= (until - t) * part;
      if (left[p.id] < EPS) {
        left[p.id] = 0;
        finish[p.id] = until;
      }
      top += part;
    }
    t = until;
  }
  return { finish, start, pieces };
}

/** How many bytes a flow of weight 1 has been given by time t, if it was busy all along: the clock. */
export function clockAt(ps: Packet[], t: number, weights: Weights = {}): number {
  const earlier = ps.filter((p) => p.at < t - EPS).map((p, id) => ({ ...p, id }));
  const past = fluid(earlier, weights);
  const cuts = [...new Set(past.pieces.flatMap((q) => [q.from, q.to]))].filter((x) => x < t).sort((a, b) => a - b);
  let count = 0;
  cuts.forEach((from, i) => {
    const to = Math.min(t, cuts[i + 1] ?? t);
    const busy = new Set(past.pieces.filter((q) => q.from <= from + EPS && q.to > from + EPS).map((q) => earlier[q.id].flow));
    const all = [...busy].reduce((s, f) => s + (weights[f] ?? 1), 0);
    if (all) count += (to - from) / all;
  });
  return count;
}

/** Numbers each packet: where its flow's count will stand when it ends. `starts` gives where a flow's count begins. */
export function numbers(ps: Packet[], starts: Record<string, number> = {}, weights: Weights = {}): number[] {
  const count: Record<string, number> = { ...starts };
  return ps.map((p) => (count[p.flow] = (count[p.flow] ?? 0) + p.size / (weights[p.flow] ?? 1)));
}

/** The wire: whenever it is free, it sends the waiting packet that ranks lowest. Returns when each packet has left. */
export function wire(ps: Packet[], pick: (waiting: Packet[], t: number) => Packet): number[] {
  const out = ps.map(() => 0);
  const waiting = new Set(ps);
  let t = 0;
  while (waiting.size) {
    const here = [...waiting].filter((p) => p.at <= t + EPS && ![...waiting].some((q) => q.flow === p.flow && q.k < p.k));
    if (!here.length) {
      t = Math.min(...[...waiting].map((p) => p.at));
      continue;
    }
    const p = pick(here, t);
    waiting.delete(p);
    t += p.size;
    out[p.id] = t;
  }
  return out;
}

export const lowest =
  (rank: number[]) =>
  (here: Packet[]): Packet =>
    here.reduce((a, b) => (rank[b.id] < rank[a.id] - EPS ? b : a));

/** Lowest number first, among the packets the fluid link has begun. */
export const begunOnly =
  (rank: number[], start: number[]) =>
  (here: Packet[], t: number): Packet => {
    const begun = here.filter((p) => start[p.id] <= t + EPS);
    return lowest(rank)(begun.length ? begun : here);
  };

export interface Turn {
  flow: string;
  sent: number[];
}

/**
 * Deficit round robin. Flows present at time 0 are already in the circle. With
 * newFirst, a flow that turns up later has its first turn as soon as the packet
 * on the wire is out; the turn it interrupts carries on after it.
 */
export function roundRobin(ps: Packet[], quantum: number, newFirst = false): { out: number[]; turns: Turn[] } {
  const circle: string[] = flowsOf(ps.filter((p) => p.at === 0));
  const fresh: string[] = [];
  const saved: Record<string, number> = {};
  const queue = (f: string, t: number) => ps.filter((p) => p.flow === f && !done.has(p.id) && p.at <= t + EPS);
  const known = new Set(circle);
  const done = new Set<number>();
  const out = ps.map(() => 0);
  const turns: Turn[] = [];
  const open: Turn[] = [];
  let t = 0;
  const arrive = () => {
    for (const p of ps) {
      if (p.at > t + EPS || known.has(p.flow) || done.has(p.id)) continue;
      known.add(p.flow);
      (newFirst ? fresh : circle).push(p.flow);
    }
  };
  while (done.size < ps.length) {
    arrive();
    if (fresh.length || !open.length) {
      const f = fresh.shift() ?? circle.shift();
      if (f === undefined) {
        t = Math.min(...ps.filter((p) => !done.has(p.id)).map((p) => p.at));
        continue;
      }
      saved[f] = (saved[f] ?? 0) + quantum;
      const turn = { flow: f, sent: [] };
      turns.push(turn);
      open.push(turn);
    }
    const turn = open.at(-1)!;
    const [p] = queue(turn.flow, t);
    if (p && p.size <= saved[turn.flow]) {
      saved[turn.flow] -= p.size;
      t += p.size;
      out[p.id] = t;
      done.add(p.id);
      turn.sent.push(p.id);
      if (queue(turn.flow, t).length) continue;
    }
    open.pop();
    if (queue(turn.flow, t).length) circle.push(turn.flow);
    else {
      saved[turn.flow] = 0;
      known.delete(turn.flow);
    }
  }
  return { out, turns };
}

/** How long after the fluid link each packet has left the wire. */
export const lateness = (f: Fluid, out: number[]): number[] => out.map((t, i) => t - f.finish[i]);
