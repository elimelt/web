// What a page table tree costs when the 36 page bits of an address are cut
// into indexes some other way. Counts the tables the recorded process needs.

import { residentPages } from "../process.ts";

export const BITS = 36;
/** Most groups the figure draws. */
export const MOST = 12;
export const PAGE = 4096;

export const PAGES = residentPages();
/** PREFIXES[n]: how many different values the first n page bits take. */
export const prefixes = (pages: number[]): number[] =>
  Array.from({ length: BITS + 1 }, (_, n) => new Set(pages.map((p) => Math.floor(p / 2 ** (BITS - n)))).size);
const PREFIXES = prefixes(PAGES);

export interface Level {
  bits: number;
  /** Tables of this level, and bytes in each. */
  tables: number;
  bytes: number;
}

/** One level per index, top first. A table exists where a page lies under it. */
export function levels(cut: number[], prefix = PREFIXES): Level[] {
  let above = 0;
  return cut.map((bits) => {
    const level = { bits, tables: prefix[above], bytes: 8 * 2 ** bits };
    above += bits;
    return level;
  });
}

export const cost = (cut: number[], prefix = PREFIXES): number => levels(cut, prefix).reduce((n, l) => n + l.tables * l.bytes, 0);

/** The cheapest cut for each number of groups up to MOST; index 0 is unused. */
export function best(prefix = PREFIXES): { cut: number[]; cost: number }[] {
  // reach[n]: the cheapest way to cut the first n bits into the groups so far.
  let reach: ({ cut: number[]; cost: number } | undefined)[] = [{ cut: [], cost: 0 }];
  const out = [{ cut: [] as number[], cost: Infinity }];
  for (let k = 1; k <= MOST; k++) {
    const next: typeof reach = [];
    reach.forEach((from, n) => {
      if (!from) return;
      for (let bits = 1; n + bits <= BITS; bits++) {
        const c = from.cost + prefix[n] * 8 * 2 ** bits;
        if (c < (next[n + bits]?.cost ?? Infinity)) next[n + bits] = { cut: [...from.cut, bits], cost: c };
      }
    });
    reach = next;
    out.push(reach[BITS]!);
  }
  return out;
}

/** Group sizes from the places of the cuts, and back. */
export const sizes = (cuts: number[]): number[] => [...cuts, BITS].map((c, i) => c - (i ? cuts[i - 1] : 0));
export const places = (cut: number[]): number[] => cut.slice(0, -1).map((_, i) => cut.slice(0, i + 1).reduce((a, b) => a + b, 0));

/** Where one more cut goes: the middle of the widest group. */
export function addCut(cuts: number[]): number[] {
  const s = sizes(cuts);
  if (s.length >= MOST) return cuts;
  const widest = s.indexOf(Math.max(...s));
  const from = widest ? cuts[widest - 1] : 0;
  return [...cuts, from + Math.ceil(s[widest] / 2)].sort((a, b) => a - b);
}

/** Moves cut i as far towards a place as its neighbours let it. */
export function moveCut(cuts: number[], i: number, to: number): number[] {
  const low = (cuts[i - 1] ?? 0) + 1;
  const high = (cuts[i + 1] ?? BITS) - 1;
  return cuts.with(i, Math.max(low, Math.min(high, to)));
}

const UNITS = ["bytes", "KiB", "MiB", "GiB", "TiB"];
export function size(bytes: number): string {
  let u = 0;
  while (bytes >= 1024 && u < 4) (bytes /= 1024), u++;
  return `${bytes < 100 && bytes % 1 ? bytes.toFixed(1) : Math.round(bytes)} ${UNITS[u]}`;
}
