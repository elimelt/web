// One reply from a dishonest server, and what follows from keeping each part
// of it. All 32 choices were run with real queries (DNS-experiments/record.py
// liar); this looks them up.

import liar from "../../../../../../../content/systems/networks/5-application/DNS-experiments/liar.json" with { type: "json" };

export type Rec = [name: string, ttl: number, type: string, data: string];

export const RECORDS = liar.reply as unknown as Rec[];
/** The address the liar puts in its false records. */
export const LIAR = "198.51.100.77";

export interface Later {
  name: string;
  address: string;
  queries: number;
}

export function later(keep: boolean[]): Later[] {
  const o = liar.outcomes.find((x) => x.keep.every((k, i) => k === keep[i]))!;
  return Object.entries(o.later).map(([name, r]) => ({ name, address: r.address, queries: r.queries }));
}

/** May a server that was asked about `zone` say anything about `name`? */
export const within = (name: string, zone: string): boolean => zone === "." || `.${name}`.endsWith(`.${zone}`);
