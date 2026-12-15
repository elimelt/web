// The memory references of one TLB miss under hardware-assisted memory
// virtualization (Intel EPT, AMD NPT), and under shadow paging for contrast.
//
// Nested paging: the guest's CR3 and every guest page-table entry hold a
// guest-physical address (gPA). Before the hardware can read a guest table it
// must translate that table's gPA through the host (EPT/NPT) table, and once
// the guest walk ends it must translate the data page's gPA too. If the guest
// walk reads g entries and each host translation reads h, a miss with no
// caching costs g + (g + 1)·h references, which is (g + 1)(h + 1) − 1:
// 24 for 4-level over 4-level, 35 for 5 over 5 (Bhargava et al., ASPLOS 2008).
//
// Shadow paging: the VMM keeps a table from guest-virtual straight to
// host-physical and the hardware walks only that, so a miss costs as many
// references as a native walk. The shadow table can map a large page only
// where both the guest and the host map one, so its leaf is the smaller of the
// two page sizes.
//
// No DOM access here: render.ts, client.ts and the tests all call walk().

export type PageSize = "4k" | "2m" | "1g";
export type Mode = "nested" | "shadow";
export type Levels = 4 | 5;

export interface Settings {
  guestLevels: Levels;
  hostLevels: Levels;
  guestPage: PageSize;
  hostPage: PageSize;
  mode: Mode;
  /** Idealized best case: every host translation of a guest table page hits in a cache. */
  cached: boolean;
}

export interface Ref {
  kind: "host" | "guest" | "shadow";
  /** Column: the guest walk step. 0..g-1 locate guest tables, g locates the data page. */
  col: number;
  /** For a guest or shadow read, the level read; for a host read, the guest table level whose page it translates (0 for the data page). */
  guestLevel: number;
  /** For a host read, the host level read; 0 otherwise. */
  hostLevel: number;
  label: string;
}

export interface Walk {
  settings: Settings;
  /** The references the hardware makes, in order. */
  refs: Ref[];
  /** Host reads the idealized caches saved, in the order they would have happened. */
  saved: Ref[];
  /** Guest entries a walk reads (and shadow entries, in shadow mode). */
  g: number;
  /** Host entries per host translation (0 in shadow mode). */
  h: number;
  /** Lowest guest level read (the guest leaf). */
  guestLeaf: number;
  /** Lowest host level read (the host leaf). */
  hostLeaf: number;
}

export const PAGE_SIZES: PageSize[] = ["4k", "2m", "1g"];
export const PAGE_LABEL: Record<PageSize, string> = { "4k": "4 KiB", "2m": "2 MiB", "1g": "1 GiB" };
/** How many levels above the bottom a page of this size ends the walk. */
const SKIP: Record<PageSize, number> = { "4k": 0, "2m": 1, "1g": 2 };

export const isPageSize = (v: unknown): v is PageSize => typeof v === "string" && (PAGE_SIZES as string[]).includes(v);
export const isLevels = (v: unknown): v is Levels => v === 4 || v === 5;
export const isMode = (v: unknown): v is Mode => v === "nested" || v === "shadow";

/** Entries a walk of an n-level table reads to reach a page of this size. */
export const entriesRead = (levels: number, page: PageSize): number => levels - SKIP[page];

/** x86 names for the levels of a table with the given number of levels. */
export function levelName(level: number): string {
  return ["", "PT", "PD", "PDPT", "PML4", "PML5"][level] ?? `L${level}`;
}

/** The smaller of two page sizes: the largest page a shadow table can map. */
export function smaller(a: PageSize, b: PageSize): PageSize {
  return SKIP[a] <= SKIP[b] ? a : b;
}

export function walk(s: Settings): Walk {
  const n = s.guestLevels;
  const m = s.hostLevels;

  if (s.mode === "shadow") {
    const leafSize = smaller(s.guestPage, s.hostPage);
    const g = entriesRead(n, leafSize);
    const refs: Ref[] = [];
    for (let i = 0; i < g; i++) {
      const level = n - i;
      const leaf = i === g - 1;
      const from = i === 0 ? "CR3 holds the shadow root's host-physical address" : `found through the shadow L${level + 1} entry`;
      refs.push({
        kind: "shadow",
        col: i,
        guestLevel: level,
        hostLevel: 0,
        label: leaf
          ? `shadow L${level} (${levelName(level)}) entry, the leaf: it maps the guest-virtual page straight to a ${PAGE_LABEL[leafSize]} host-physical frame`
          : `shadow L${level} (${levelName(level)}) entry, ${from}`,
      });
    }
    return { settings: s, refs, saved: [], g, h: 0, guestLeaf: n - g + 1, hostLeaf: 0 };
  }

  const g = entriesRead(n, s.guestPage);
  const h = entriesRead(m, s.hostPage);
  const guestLeaf = n - g + 1;
  const hostLeaf = m - h + 1;
  const refs: Ref[] = [];
  const saved: Ref[] = [];

  for (let col = 0; col <= g; col++) {
    const data = col === g;
    // The guest level of the table this column locates (0 for the data page).
    const table = data ? 0 : n - col;
    const source = col === 0 ? "gCR3" : `the gL${n - col + 1} entry`;
    const what = data ? `the data page (${PAGE_LABEL[s.guestPage]})` : `the guest L${table} table`;
    for (let j = 0; j < h; j++) {
      const hl = m - j;
      const leaf = j === h - 1;
      const ref: Ref = {
        kind: "host",
        col,
        guestLevel: table,
        hostLevel: hl,
        label: `host L${hl} entry${leaf ? " (host leaf)" : ""}, translating the gPA of ${what}, taken from ${source}`,
      };
      if (s.cached && !data) saved.push(ref);
      else refs.push(ref);
    }
    if (!data) {
      refs.push({
        kind: "guest",
        col,
        guestLevel: table,
        hostLevel: 0,
        label: `guest L${table} (${levelName(table)}) entry${table === guestLeaf ? ", the guest leaf" : ""}, read at the host-physical address just found`,
      });
    }
  }
  return { settings: s, refs, saved, g, h, guestLeaf, hostLeaf };
}

/** References a native (unvirtualized) walk would make for the guest's page size. */
export const nativeRefs = (s: Settings): number => entriesRead(s.guestLevels, s.guestPage);

/** References the nested walk makes at these settings with no caching. */
export const nestedRefs = (s: Settings): number => walk({ ...s, mode: "nested", cached: false }).refs.length;

export const PRESETS: Record<string, Settings> = {
  full: { guestLevels: 4, hostLevels: 4, guestPage: "4k", hostPage: "4k", mode: "nested", cached: false },
  five: { guestLevels: 5, hostLevels: 5, guestPage: "4k", hostPage: "4k", mode: "nested", cached: false },
  huge: { guestLevels: 4, hostLevels: 4, guestPage: "2m", hostPage: "2m", mode: "nested", cached: false },
  cached: { guestLevels: 4, hostLevels: 4, guestPage: "4k", hostPage: "4k", mode: "nested", cached: true },
  shadow: { guestLevels: 4, hostLevels: 4, guestPage: "4k", hostPage: "4k", mode: "shadow", cached: false },
};

export function presetKey(v: unknown): string {
  return typeof v === "string" && v in PRESETS ? v : "full";
}
