// What a write waits for in a replicated group with a leader: the trip to the
// leader, then the leader's trip to the last follower it needs for a majority.
// Network time only. The round trips are Azure's published medians between
// regions; places in one region are taken to be 1 ms apart.

import table from "./azure-rtt.json" with { type: "json" };

export const PLACES: string[] = Object.keys(table.places);
/** Round trip between two machines in one region, in ms (SRE book, ch. 23). */
export const LOCAL = 1;
/** The most replicas the figure lets a reader place. */
export const MOST = 7;

export const place = (name: string): number => {
  const i = PLACES.indexOf(name);
  if (i < 0) throw new Error(`no place called ${name}`);
  return i;
};

/** Round trip in ms, measured from a to b. */
export const rtt = (a: number, b: number): number => (a === b ? LOCAL : (table.rtt[a][b] as number));

export interface Group {
  /** Replicas in each place. */
  count: number[];
  leader: number;
  /** Where the writes come from. */
  client: number;
}

export interface Write {
  leader: number;
  toLeader: number;
  toMajority: number;
  total: number;
  /** Followers waited for, per place. */
  waited: number[];
}

export const size = (g: Group): number => g.count.reduce((s, n) => s + n, 0);

/** Followers a leader waits for: with its own copy they make a majority. */
export const needed = (n: number): number => Math.floor(n / 2);

/** A write through this leader when the place `lost` is gone, or null without a majority. */
export function through(g: Group, leader: number, lost = -1): Write | null {
  if (leader === lost || !g.count[leader]) return null;
  const followers = g.count
    .flatMap((n, p) => (p === lost ? [] : Array<number>(n - (p === leader ? 1 : 0)).fill(p)))
    .sort((a, b) => rtt(leader, a) - rtt(leader, b));
  const k = needed(size(g));
  if (followers.length < k) return null;
  const waited = g.count.map(() => 0);
  for (const p of followers.slice(0, k)) waited[p] += 1;
  const toMajority = k ? rtt(leader, followers[k - 1]) : 0;
  const toLeader = rtt(g.client, leader);
  return { leader, toLeader, toMajority, total: toLeader + toMajority, waited };
}

/** The leader that makes this group's writes fastest, or null when none has a majority. */
export function best(g: Group, lost = -1): Write | null {
  let found: Write | null = null;
  for (let p = 0; p < PLACES.length; p++) {
    const w = through(g, p, lost);
    if (w && (!found || w.total < found.total)) found = w;
  }
  return found;
}

/** A write with one place gone. The leader stays if it can; if it is gone, the best other one takes over. */
export const write = (g: Group, lost = -1): Write | null => (g.leader === lost ? best(g, lost) : through(g, g.leader, lost));

export function add(g: Group, p: number): Group {
  if (size(g) >= MOST) return g;
  return { ...g, count: g.count.map((n, i) => (i === p ? n + 1 : n)) };
}

/** Takes one replica away. The last one stays, and a leader that is taken away is replaced by the best other. */
export function remove(g: Group, p: number): Group {
  if (size(g) < 2 || !g.count[p]) return g;
  const next = { ...g, count: g.count.map((n, i) => (i === p ? n - 1 : n)) };
  return next.count[next.leader] ? next : { ...next, leader: best(next)!.leader };
}

/** "Virginia 2, Iowa; leader Virginia; from Virginia" */
export function parse(text: string): Group {
  const [who, leader, client] = text.split(";").map((s) => s.trim());
  const count = PLACES.map(() => 0);
  for (const item of who.split(",")) {
    const [, name, n] = /^\s*(.+?)(?:\s+(\d+))?\s*$/.exec(item)!;
    count[place(name)] = Number(n ?? 1);
  }
  return { count, leader: place(leader.replace(/^leader /, "")), client: place(client.replace(/^from /, "")) };
}

export const OPENING = "Virginia 2, Iowa; leader Virginia; from Virginia";

// Drawing: the leader stands in the middle and the distance from it is time.

export const SIZE = 360;
const RIM = 164;
const FAR = 331;

/** Distance on the map for a round trip. A square root, so that near places don't pile up. */
export const radius = (ms: number): number => RIM * Math.sqrt(ms / FAR);
