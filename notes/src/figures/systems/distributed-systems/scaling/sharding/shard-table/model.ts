// The trace's keys in 40 shards (hash mod 40) on four servers, dealt out in
// turn, and a fifth server that takes over whichever shards it is given.

import data from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/shard-table-data.json" with { type: "json" };

export const KEYS = data.keys;
export const REQUESTS = data.requests;
export const SHARDS = data.shards.map(([keys, requests]) => ({ keys, requests }));
export const SERVERS = ["A", "B", "C", "D", "E"];
export const OLD = 4;
/** An even share of the requests. */
export const EVEN = REQUESTS / SERVERS.length;

export const home = (shard: number): number => shard % OLD;

/** Two shards of each old server: an even share by count. */
export const BY_COUNT = [32, 33, 34, 35, 36, 37, 38, 39];
/** The best set of the smallest size that keeps every server within 1.05 even shares. */
export const FEWEST = data.fewest.shards;

export interface Outcome {
  /** Shards on each server, the ones that E took last in its own column. */
  columns: number[][];
  loads: number[];
  copied: number;
  busiest: number;
}

export function hand(taken: Iterable<number>): Outcome {
  const mine = new Set(taken);
  const columns: number[][] = SERVERS.map(() => []);
  SHARDS.forEach((_, s) => columns[mine.has(s) ? OLD : home(s)].push(s));
  const loads = columns.map((c) => c.reduce((sum, s) => sum + SHARDS[s].requests, 0));
  return {
    columns,
    loads,
    copied: [...mine].reduce((sum, s) => sum + SHARDS[s].keys, 0),
    busiest: loads.indexOf(Math.max(...loads)),
  };
}
