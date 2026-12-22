// The range sharding figure's model. The key space of a Twitter cache trace
// (cluster 52, first million requests) is cut into segments in key order, by
// sharding-experiments/range_split_data.py: one segment per hot key and bins
// of about 860 keys between them. The first half of the trace fixes the key
// order and where a split may go; the second half is the load each range
// receives. Splits are segment boundaries, so a range is a run of segments.
// Everything here is a pure function of the splits, so the build, the browser
// and the tests compute the same numbers.

import data from "../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/range-split-data.json";

export type Order = "trace" | "time";

/** [first-half keys, first-half requests, second-half requests, new keys, their requests, hot]. */
type Raw = [number, number, number, number, number, number];

export interface Segment {
  keys: number;
  req1: number;
  /** Second-half requests to the segment's first-half keys plus the new keys that fall in it. */
  req2: number;
  newKeys: number;
  /** The part of req2 that went to keys first seen in the second half. */
  newReq: number;
  hot: boolean;
}

interface RawData {
  source: string;
  half: number;
  req2: number;
  keys1: number;
  newKeys: number;
  hottest: number;
  orders: Record<Order, { segments: Raw[]; tail: [number, number] }>;
}

const DATA = data as unknown as RawData;

export const TOTAL = DATA.req2;
export const KEYS = DATA.keys1;
export const NEW_KEYS = DATA.newKeys;
/** Second-half requests to the key with the most first-half requests. */
export const HOTTEST = DATA.hottest;
export const MIN_RANGES = 2;
export const MAX_RANGES = 16;

export interface OrderData {
  segments: Segment[];
  /** Keys first seen in the second half that sort after every first-half key ("time" only). */
  tail: { newKeys: number; req2: number };
}

const cache = new Map<Order, OrderData>();

export function orderData(order: Order): OrderData {
  let d = cache.get(order);
  if (!d) {
    const raw = DATA.orders[order];
    d = {
      segments: raw.segments.map(([keys, req1, req2, newKeys, newReq, hot]) => ({ keys, req1, req2: req2 + newReq, newKeys, newReq, hot: hot === 1 })),
      tail: { newKeys: raw.tail[0], req2: raw.tail[1] },
    };
    cache.set(order, d);
  }
  return d;
}

export interface Range {
  /** First and one-past-last segment index. */
  from: number;
  to: number;
  keys: number;
  req1: number;
  req2: number;
  newKeys: number;
  /** Second-half requests to the busiest single hot key inside the range, or 0. */
  hotReq: number;
  /** True for the last range in "time" order, which also takes the tail. */
  tail: boolean;
}

/** Sorted, unique boundaries strictly inside 1..n-1. */
export function normalize(order: Order, splits: number[]): number[] {
  const n = orderData(order).segments.length;
  return [...new Set(splits.map((s) => Math.round(s)))].filter((s) => s >= 1 && s <= n - 1).sort((a, b) => a - b);
}

export function ranges(order: Order, splits: number[]): Range[] {
  const { segments, tail } = orderData(order);
  const cuts = [0, ...normalize(order, splits), segments.length];
  const out: Range[] = [];
  for (let r = 0; r + 1 < cuts.length; r++) {
    const range: Range = { from: cuts[r], to: cuts[r + 1], keys: 0, req1: 0, req2: 0, newKeys: 0, hotReq: 0, tail: false };
    for (let i = range.from; i < range.to; i++) {
      const s = segments[i];
      range.keys += s.keys;
      range.req1 += s.req1;
      range.req2 += s.req2;
      range.newKeys += s.newKeys;
      if (s.hot) range.hotReq = Math.max(range.hotReq, s.req2);
    }
    out.push(range);
  }
  const last = out[out.length - 1];
  if (tail.newKeys) {
    last.req2 += tail.req2;
    last.newKeys += tail.newKeys;
    last.tail = true;
  }
  return out;
}

/** The busiest range's second-half requests as a multiple of the mean range. */
export function peak(rs: Range[]): { index: number; ratio: number } {
  let index = 0;
  rs.forEach((r, i) => {
    if (r.req2 > rs[index].req2) index = i;
  });
  return { index, ratio: (rs[index].req2 * rs.length) / TOTAL };
}

/**
 * r ranges whose boundaries come closest to equal shares of a weight, for
 * example key counts or first-half requests: boundary j goes where the
 * running total first reaches j/r of the whole, or just before it if that is
 * nearer. Boundaries never coincide.
 */
export function evenBy(order: Order, r: number, weight: (s: Segment) => number): number[] {
  const { segments } = orderData(order);
  const n = segments.length;
  const total = segments.reduce((a, s) => a + weight(s), 0);
  const cum = [0];
  for (const s of segments) cum.push(cum[cum.length - 1] + weight(s));
  const splits: number[] = [];
  for (let j = 1; j < r; j++) {
    const goal = (total * j) / r;
    let b = cum.findIndex((c) => c >= goal);
    if (b < 0) b = n;
    if (b > 0 && goal - cum[b - 1] < cum[b] - goal) b -= 1;
    const lo = (splits[splits.length - 1] ?? 0) + 1;
    const hi = n - (r - j);
    splits.push(Math.min(hi, Math.max(lo, b)));
  }
  return splits;
}

export const evenByKeys = (order: Order, r: number): number[] => evenBy(order, r, (s) => s.keys);
/** Planned on the first half's requests, as a load-based splitter would be. */
export const evenByLoad = (order: Order, r: number): number[] => evenBy(order, r, (s) => s.req1);

/** A new boundary inside range r, where its first-half requests are split in half. */
export function splitRange(order: Order, splits: number[], r: number): number[] {
  const rs = ranges(order, splits);
  const range = rs[r];
  if (!range || range.to - range.from < 2 || rs.length >= MAX_RANGES) return normalize(order, splits);
  const { segments } = orderData(order);
  let run = 0;
  let best = range.from + 1;
  let bestGap = Infinity;
  for (let i = range.from; i + 1 < range.to; i++) {
    run += segments[i].req1;
    const gap = Math.abs(run - range.req1 / 2);
    if (gap < bestGap) {
      bestGap = gap;
      best = i + 1;
    }
  }
  return normalize(order, [...splits, best]);
}

/** Moves boundary k to segment boundary b, kept strictly between its neighbours. */
export function moveSplit(order: Order, splits: number[], k: number, b: number): number[] {
  const s = normalize(order, splits);
  const n = orderData(order).segments.length;
  const lo = k > 0 ? s[k - 1] + 1 : 1;
  const hi = k + 1 < s.length ? s[k + 1] - 1 : n - 1;
  s[k] = Math.min(hi, Math.max(lo, Math.round(b)));
  return s;
}
