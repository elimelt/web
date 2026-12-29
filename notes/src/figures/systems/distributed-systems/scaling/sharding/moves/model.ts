// What `hash mod n` moves when n changes. Hash values repeat their pair of
// remainders every lcm(n, m), so the exact share can be read off that far;
// the counts are of the trace's keys, from shard_table_data.py.

import data from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/shard-table-data.json" with { type: "json" };

export const KEYS = data.keys;
export const MOST = 12;
export const SHOWN = 40;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Share of hash values whose remainder changes. */
export const share = (n: number, m: number): number => 1 - Math.min(n, m) / ((n * m) / gcd(n, m));

/** Keys of the trace whose server changes: fetched again by a cache, copied by a database. */
export const moved = (n: number, m: number): number => data.moved[n - 1][m - 1];

/** The least that must move for all servers to end with the same number of keys. */
export const least = (n: number, m: number): number => Math.round(KEYS * (1 - Math.min(n, m) / Math.max(n, m)));

export const server = (i: number): string => "ABCDEFGHIJKL"[i];
