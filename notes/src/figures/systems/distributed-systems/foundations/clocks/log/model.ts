// One upload, as three servers logged it, and the stamp that each kind of
// clock gives every line. True times are milliseconds after 10:00:00.100, a
// view that no server has. Every line is one event: something local, one
// message sent, or one message received.

export const SERVERS = ["api", "resize", "store"] as const;

export interface Event {
  id: string;
  server: number;
  /** True time in ms. */
  t: number;
  text: string;
  /** For a receive, the id of the line that sent the message. */
  from?: string;
}

/** How wrong each server's clock is, in ms. */
export const OFFSETS = [0, 0, -15];
/** The bound that the interval stamps use. It has to cover the worst clock. */
export const BOUND = 15;

export const LOG: Event[] = [
  { id: "a1", server: 0, t: 2, text: "cat.jpg arrives" },
  { id: "a2", server: 0, t: 6, text: "asks for a thumbnail" },
  { id: "c1", server: 2, t: 9, text: "nightly backup starts" },
  { id: "b1", server: 1, t: 14, text: "starts on cat.jpg", from: "a2" },
  { id: "b2", server: 1, t: 20, text: "asks store to save it" },
  { id: "a3", server: 0, t: 26, text: "dog.jpg arrives" },
  { id: "c2", server: 2, t: 27, text: "saves the thumbnail", from: "b2" },
  { id: "c3", server: 2, t: 32, text: "disk full" },
  { id: "c4", server: 2, t: 36, text: "tells resize" },
  { id: "b3", server: 1, t: 42, text: "hears the disk is full", from: "c4" },
  { id: "b4", server: 1, t: 47, text: "tells api" },
  { id: "c5", server: 2, t: 50, text: "backup stops" },
  { id: "a4", server: 0, t: 56, text: "upload failed", from: "b4" },
];

export interface Hybrid {
  l: number;
  c: number;
}

export interface Line extends Event {
  /** The server's own clock, in ms after 10:00:00. */
  clock: number;
  lamport: number;
  vector: number[];
  hybrid: Hybrid;
  /** Ids of every line that could have influenced this one, itself excluded. */
  past: Set<string>;
  /** The lines directly before it: on its server, and the sender of its message. */
  prev: string[];
}

export function hybridTick(own: Hybrid, clock: number): Hybrid {
  return clock > own.l ? { l: clock, c: 0 } : { l: own.l, c: own.c + 1 };
}

export function hybridReceive(own: Hybrid, msg: Hybrid, clock: number): Hybrid {
  const l = Math.max(own.l, msg.l, clock);
  const seen = Math.max(own.l === l ? own.c : -1, msg.l === l ? msg.c : -1);
  return { l, c: seen + 1 };
}

/** Stamps every line. `events` must be in true-time order. */
export function stamp(events: Event[], offsets: number[]): Line[] {
  const n = offsets.length;
  const byId = new Map<string, Line>();
  const last: (Line | undefined)[] = new Array(n).fill(undefined);
  return events.map((e) => {
    const own = last[e.server];
    const msg = e.from === undefined ? undefined : byId.get(e.from);
    if (e.from !== undefined && !msg) throw new Error(`${e.id} is received before ${e.from} is sent`);
    const clock = 100 + e.t + offsets[e.server];
    const vector = Array.from({ length: n }, (_, i) => Math.max(own?.vector[i] ?? 0, msg?.vector[i] ?? 0));
    vector[e.server] += 1;
    const before = own?.hybrid ?? { l: 0, c: 0 };
    const past = new Set<string>();
    const prev: string[] = [];
    for (const p of [own, msg]) {
      if (!p) continue;
      prev.push(p.id);
      past.add(p.id);
      for (const id of p.past) past.add(id);
    }
    const line: Line = {
      ...e,
      clock,
      lamport: Math.max(own?.lamport ?? 0, msg?.lamport ?? 0) + 1,
      vector,
      hybrid: msg ? hybridReceive(before, msg.hybrid, clock) : hybridTick(before, clock),
      past,
      prev,
    };
    byId.set(e.id, line);
    last[e.server] = line;
    return line;
  });
}

/** The log as a merge by the servers' own clocks shows it. */
export const merged = (lines: Line[]): Line[] => [...lines].sort((a, b) => a.clock - b.clock || a.server - b.server);

/** Messages that the servers' clocks say arrived no later than they were sent. */
export function backwards(lines: Line[]): { send: Line; receive: Line }[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  return lines.flatMap((receive) => {
    const send = receive.from === undefined ? undefined : byId.get(receive.from)!;
    return send && receive.clock <= send.clock ? [{ send, receive }] : [];
  });
}

export type Relation = "before" | "after" | "neither" | "same";

export const influence = (a: Line, b: Line): Relation => (a.id === b.id ? "same" : b.past.has(a.id) ? "before" : a.past.has(b.id) ? "after" : "neither");

export function compareVectors(a: number[], b: number[]): Relation {
  const less = a.some((x, i) => x < b[i]);
  const more = a.some((x, i) => x > b[i]);
  return less && more ? "neither" : less ? "before" : more ? "after" : "same";
}

/** One chain of lines from a to b, or none. */
export function chain(lines: Line[], a: string, b: string): string[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const at = byId.get(b)!;
  if (a === b) return [a];
  if (!at.past.has(a)) return [];
  const step = at.prev.find((p) => p === a || byId.get(p)!.past.has(a))!;
  return [...chain(lines, a, step), b];
}

// ---- What each stamp settles about two lines, X and Y.

export interface Answer {
  text: string;
  /** right: true and complete. part: true, but leaves something open. silent: no claim. wrong: false. */
  is: "right" | "part" | "silent" | "wrong";
}

export interface Verdict {
  name: string;
  x: string;
  y: string;
  first: Answer;
  cause: Answer;
}

const SILENT: Answer = { text: "doesn’t say", is: "silent" };
const CLOSE: Answer = { text: "too close to say", is: "silent" };

export function truth(x: Line, y: Line): { first: string; cause: string } {
  const gap = Math.abs(x.t - y.t);
  const cause = { before: "X could have caused Y", after: "Y could have caused X", neither: "neither could", same: "" }[influence(x, y)];
  return { first: `${x.t < y.t ? "X" : "Y"}, by ${gap} ms`, cause };
}

/** `later` can't have caused the other, which is all that a smaller stamp proves. */
const ruledOut = (later: "X" | "Y"): Answer => ({ text: later === "Y" ? "Y didn’t cause X" : "X didn’t cause Y", is: "part" });

const ms = (t: number): string => `.${String(t).padStart(3, "0")}`;
export const showHybrid = (h: Hybrid): string => `${ms(h.l)}${h.c ? ` +${h.c}` : ""}`;

export function verdicts(x: Line, y: Line, bound = BOUND): Verdict[] {
  const xFirst = x.t < y.t;
  const claim = (saysX: boolean): Answer => ({ text: saysX ? "X" : "Y", is: saysX === xFirst ? "right" : "wrong" });
  const apart = (a: number, b: number): Answer => (Math.abs(a - b) > 2 * bound ? claim(a < b) : CLOSE);
  const relation = compareVectors(x.vector, y.vector);
  const hybrid = x.hybrid.l - y.hybrid.l || x.hybrid.c - y.hybrid.c;
  const far = Math.abs(x.clock - y.clock) > 2 * bound;
  return [
    {
      name: "Server’s clock",
      x: ms(x.clock),
      y: ms(y.clock),
      first: x.clock === y.clock ? { text: "a tie", is: "wrong" } : claim(x.clock < y.clock),
      cause: SILENT,
    },
    {
      name: "Clock ± 15 ms",
      x: `${ms(x.clock - bound)} to ${ms(x.clock + bound)}`,
      y: `${ms(y.clock - bound)} to ${ms(y.clock + bound)}`,
      first: apart(x.clock, y.clock),
      cause: far ? ruledOut(x.clock < y.clock ? "Y" : "X") : SILENT,
    },
    {
      name: "Lamport",
      x: String(x.lamport),
      y: String(y.lamport),
      first: SILENT,
      cause: x.lamport === y.lamport ? { text: "neither could", is: "right" } : ruledOut(x.lamport < y.lamport ? "Y" : "X"),
    },
    {
      name: "Hybrid",
      x: showHybrid(x.hybrid),
      y: showHybrid(y.hybrid),
      first: apart(x.hybrid.l, y.hybrid.l),
      cause: hybrid === 0 ? { text: "neither could", is: "right" } : ruledOut(hybrid < 0 ? "Y" : "X"),
    },
    {
      name: "Vector",
      x: x.vector.join(" "),
      y: y.vector.join(" "),
      first: relation === "neither" ? SILENT : claim(relation === "before"),
      cause: { text: { before: "X could have caused Y", after: "Y could have caused X", neither: "neither could", same: "" }[relation], is: "right" },
    },
  ];
}
