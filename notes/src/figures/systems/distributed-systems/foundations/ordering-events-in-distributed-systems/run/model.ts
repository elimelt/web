// One run of three machines and two messages. Positions run from 0 to 1 along
// the page and stand for time. The machines can't see them.

export interface Ev { id: string; p: number }
export type Pos = Record<string, number>;

export const MACHINES = ["P1", "P2", "P3"];
/** In order along each machine. */
export const EVENTS: Ev[] = [
  { id: "a", p: 0 }, { id: "b", p: 0 }, { id: "i", p: 0 },
  { id: "c", p: 1 }, { id: "e", p: 1 }, { id: "f", p: 1 },
  { id: "d", p: 2 }, { id: "g", p: 2 }, { id: "h", p: 2 },
];
export const MESSAGES: [string, string][] = [["b", "c"], ["f", "g"]];
export const START: Pos = { a: 0.02, b: 0.14, i: 0.97, c: 0.29, e: 0.4, f: 0.51, d: 0.59, g: 0.72, h: 0.84 };

/** Least distance between neighbours on a machine, and along a message. */
export const STEP = 0.085;
export const FLIGHT = 0.06;

interface Edge { from: string; to: string; gap: number }
export const EDGES: Edge[] = [
  ...EVENTS.flatMap((e, k) => (EVENTS[k + 1]?.p === e.p ? [{ from: e.id, to: EVENTS[k + 1].id, gap: STEP }] : [])),
  ...MESSAGES.map(([from, to]) => ({ from, to, gap: FLIGHT })),
];

/** Everything reachable from id: what it could have affected, or with back what could have affected it. */
export function reach(id: string, back = false): Set<string> {
  const seen = new Set<string>();
  const todo = [id];
  while (todo.length) {
    const at = todo.pop();
    for (const e of EDGES) {
      const [near, far] = back ? [e.to, e.from] : [e.from, e.to];
      if (near === at && !seen.has(far)) {
        seen.add(far);
        todo.push(far);
      }
    }
  }
  return seen;
}

/** Events in an order in which causes come first. */
const TOPO = EVENTS.map((e) => e.id).sort((x, y) => reach(x, true).size - reach(y, true).size);

/** The room the longest chain on one side of id needs. */
const room = (id: string, back: boolean): number =>
  Math.max(0, ...EDGES.filter((e) => (back ? e.to : e.from) === id).map((e) => e.gap + room(back ? e.from : e.to, back)));

/** Puts id at x, as far as the page goes, pushing along whatever has to move with it. */
export function slide(from: Pos, id: string, x: number): Pos {
  const pos = { ...from, [id]: Math.min(1 - room(id, false), Math.max(room(id, true), x)) };
  // One direction only, or the neighbour about to be pushed would push back.
  if (pos[id] > from[id]) {
    for (const at of TOPO) for (const e of EDGES) if (e.from === at) pos[e.to] = Math.max(pos[e.to], pos[at] + e.gap);
  } else {
    for (const at of [...TOPO].reverse()) for (const e of EDGES) if (e.to === at) pos[e.from] = Math.min(pos[e.from], pos[at] - e.gap);
  }
  return pos;
}

/** Each event's number. A message whose receiver is in `bare` travels without its sender's. */
export function stamp(bare: Set<string> = new Set()): Record<string, number> {
  const n: Record<string, number> = {};
  for (const id of TOPO) {
    const before = EDGES.filter((e) => e.to === id && !(bare.has(id) && MESSAGES.some(([s, r]) => s === e.from && r === id)));
    n[id] = Math.max(0, ...before.map((e) => n[e.from])) + 1;
  }
  return n;
}

export const machineOf = (id: string): number => EVENTS.find((e) => e.id === id)!.p;

/** All events by number, ties by machine. */
export function ranked(n: Record<string, number>): string[] {
  return EVENTS.map((e) => e.id).sort((x, y) => n[x] - n[y] || machineOf(x) - machineOf(y));
}
