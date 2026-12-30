// The page tables of one small process, as dump_tables.c read them out of a
// running Linux: every entry below is the 64-bit word the processor would load.

import data from "../../../../../../content/systems/operating-systems/memory/paging-experiments/tables.json" with { type: "json" };

export interface Table {
  /** 4 is the top table, 1 the table whose entries give 4 KiB pages. */
  level: number;
  frame: number;
  /** The first address the table is about. */
  base: bigint;
  entries: Map<number, bigint>;
}

export interface Mapping {
  start: bigint;
  end: bigint;
  perms: string;
  name: string;
}

export const TABLES = new Map<number, Table>(
  data.tables.map((t) => [t.frame, { level: t.level, frame: t.frame, base: BigInt(t.base), entries: new Map(t.entries.map(([i, e]) => [i as number, BigInt(e as string)])) }]),
);
export const TOP = data.tables[0].frame;
export const MAPPINGS: Mapping[] = data.mappings.map(([start, end, perms, name]) => ({ start: BigInt(start), end: BigInt(end), perms, name }));

export const PRESENT = 0x1n;
export const WRITE = 0x2n;
export const LARGE = 0x80n;
export const NO_EXEC = 1n << 63n;
export const frameOf = (entry: bigint): number => Number((entry >> 12n) & 0xffffffffffn);

/** The 4 KiB pages the process has in memory, the 2 MiB page counted as 512 of them. */
export function residentPages(): number[] {
  const pages: number[] = [];
  for (const t of TABLES.values()) {
    for (const [i, e] of t.entries) {
      if (!(e & PRESENT)) continue;
      const first = Number(t.base >> 12n);
      if (t.level === 1) pages.push(first + i);
      else if (t.level === 2 && e & LARGE) for (let k = 0; k < 512; k++) pages.push(first + i * 512 + k);
    }
  }
  return pages.sort((a, b) => a - b);
}
