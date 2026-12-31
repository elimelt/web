// The function types that Redis 8.4 calls through pointers, widest check first.
// data.json is a copy of classes.json, made by classes.py from the compiled files.

import data from "./data.json" with { type: "json" };

export interface CallType {
  hash: string;
  type: string | null;
  calls: number;
  accepted: number;
  pointed: number;
  examples: string[];
}

export const TYPES: CallType[] = data["called types"].map((t) => ({
  hash: t.hash,
  type: t.type,
  calls: t.calls,
  accepted: t.accepted,
  pointed: t["address taken"],
  examples: t.examples,
}));

export const CALLS = data["checked calls"];
/** Functions that start with endbr64, and those among them whose address some code or table holds. */
export const MARKED = data.endbr64;
export const POINTED = data["address taken"];

/** STARTS[i] calls have a type before type i in the list. */
export const STARTS = TYPES.reduce<number[]>((s, t) => [...s, s[s.length - 1] + t.calls], [0]);

/** The type of the call at a place from 0 to CALLS. */
export function typeAt(call: number): number {
  const i = STARTS.findIndex((s) => s > call);
  return i < 0 ? TYPES.length - 1 : Math.max(0, i - 1);
}

/** Finds a type by its C name or its hash; -1 if there is none. */
export const find = (name: string): number => TYPES.findIndex((t) => t.type === name || t.hash === name);
