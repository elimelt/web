// Three recorded translations of a real guest, 24 reads each. walks.json comes
// from walk.py: who owns the table, its level, the address read, the address its entry holds.

import data from "./walks.json" with { type: "json" };

export interface Read { who: "host" | "guest"; level: number; at: number; leads: number }
export interface Walk { va: number; gpa: number; hpa: number; text: string; reads: Read[] }

export const WALKS: Walk[] = data.walks.map((w) => ({ ...w, reads: w.reads.map(([who, level, at, leads]) => ({ who, level, at, leads }) as Read) }));
export const ROOTS = { guest: data.guest_root, host: data.host_root };

/** For every read, whether its address was read before: earlier in this walk, or in the first one. */
export function repeats(k: number): boolean[] {
  const seen = new Set(k ? WALKS[0].reads.map((r) => r.at) : []);
  return WALKS[k].reads.map((r) => seen.has(r.at) || !seen.add(r.at));
}
export const fresh = (k: number): number => new Set(WALKS[k].reads.filter((_, i) => !repeats(k)[i]).map((r) => r.at)).size;
/** How often this address is read in this walk. */
export const times = (k: number, i: number): number => WALKS[k].reads.filter((r) => r.at === WALKS[k].reads[i].at).length;
