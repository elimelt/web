// How many fully busy servers a cluster of n amounts to: all requests divided
// by those that reach its busiest server. Numbers from shard_table_data.py.

import data from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/shard-table-data.json" with { type: "json" };

export const MOST = data.useful_ring.length;
/** How many of the hottest keys every server holds a copy of. */
export const COPIES = [0, 1, 2, 4, 8];
const useful = data.useful as Record<string, number[]>;

export const table = (copies: number): number[] => useful[`${copies}`];
export const ring: number[] = data.useful_ring;
export const TOP: number[] = data.top;
