// Two caches that keep the most recently requested keys (LRU) and get the same
// requests. One begins with the last keys of the alphabet, the other with the first.

export const KEYS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export const ROOM = { min: 1, max: 7 };
/** Requests on the chart. */
export const LAST = 40;

export interface Setup {
  /** How many keys fit in a cache. */
  room: number;
  /** Key number i is asked for with a chance that goes as 1/i, instead of all alike. */
  skewed: boolean;
}
export const START: Setup = { room: 4, skewed: false };

/** The chance of each key at every request. */
export function chances(skewed: boolean): number[] {
  const weights = KEYS.map((_, i) => (skewed ? 1 / (i + 1) : 1));
  const total = weights.reduce((a, b) => a + b);
  return weights.map((w) => w / total);
}

/** An LRU cache, newest first, after one more request. */
export function lru(cache: number[], key: number, room: number): number[] {
  return [key, ...cache.filter((k) => k !== key)].slice(0, room);
}

export interface Pair {
  first: number[];
  second: number[];
  /** The keys asked for so far. */
  requests: number[];
  /** Number of the request that made the two equal, if they are. */
  met?: number;
}

export function begin(room: number): Pair {
  const all = KEYS.map((_, i) => i);
  return { first: [...all].reverse().slice(0, room), second: all.slice(0, room), requests: [] };
}

export function request(pair: Pair, key: number, room: number): Pair {
  const first = lru(pair.first, key, room);
  const second = lru(pair.second, key, room);
  const requests = [...pair.requests, key];
  return { first, second, requests, met: pair.met ?? (first.every((k, i) => k === second[i]) ? requests.length : undefined) };
}

/** Picks a key with a number u between 0 and 1. */
export function pick(p: number[], u: number): number {
  let left = u;
  for (let i = 0; i < p.length; i++) if ((left -= p[i]) < 0) return i;
  return p.length - 1;
}

/** Chance that fewer than `room` different keys have come after 0, 1, ... LAST
 *  requests, which is when the two still differ. Moves the set of keys seen. */
export function apart({ room, skewed }: Setup): number[] {
  const p = chances(skewed);
  const size = (set: number): number => p.reduce((s, _, i) => s + ((set >> i) & 1), 0);
  let law = new Float64Array(1 << p.length);
  law[0] = 1;
  const out: number[] = [];
  for (let t = 0; t <= LAST; t++) {
    let still = 0;
    law.forEach((w, set) => (still += size(set) < room ? w : 0));
    out.push(still);
    const next = new Float64Array(law.length);
    law.forEach((w, set) => w && p.forEach((q, i) => (next[set | (1 << i)] += w * q)));
    law = next;
  }
  return out;
}

/** mulberry32: a small seeded generator. */
export function uniform(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A pair after some random requests, always the same ones. */
export function some({ room, skewed }: Setup, requests: number): Pair {
  const next = uniform(3);
  let pair = begin(room);
  for (let i = 0; i < requests; i++) pair = request(pair, pick(chances(skewed), next()), room);
  return pair;
}

/** The pair the page opens with: a few requests in, not equal yet. */
export function opening(): Pair {
  return [2, 5, 2, 0].reduce((pair, k) => request(pair, k, START.room), begin(START.room));
}
