// Bigtable's client-side tablet location (Chang et al., OSDI 2006, Section
// 5.1), run on a small table. No DOM access, so the tests and render.ts run it
// in Node.
//
// A Chubby file names the server of the root tablet. The root tablet maps each
// METADATA tablet to its server, and each METADATA tablet maps the user
// tablets it indexes to theirs. The client library caches every location it
// learns and trusts the cache until a server answers that it no longer serves
// the tablet; it then drops that entry and asks one level up. A read of the
// root tablet or of a METADATA tablet returns the requested entry and the one
// after it (the paper's prefetching; it does not say how many entries are
// read, so the figure uses two).

export type Level = "chubby" | "root" | "meta" | "user";

export interface UserTablet {
  id: string;
  /** The last row key in the tablet; null for the last tablet of the table. */
  end: string | null;
  meta: string;
}

export const USER: UserTablet[] = [
  { id: "T1", end: "com.cnn.www", meta: "M1" },
  { id: "T2", end: "com.ibm", meta: "M1" },
  { id: "T3", end: "com.zdnet", meta: "M1" },
  { id: "T4", end: "org.apache", meta: "M2" },
  { id: "T5", end: "org.w3", meta: "M2" },
  { id: "T6", end: null, meta: "M2" },
];
export const META = ["M1", "M2"];

export const ROWS = [
  { key: "com.google.maps/index.html", label: "com.google.maps" },
  { key: "com.nytimes/index.html", label: "com.nytimes" },
  { key: "org.wikipedia/wiki", label: "org.wikipedia" },
];

/** Server of every tablet, keyed by tablet id ("root", "M1", ..., "T6"). */
export type World = Record<string, string>;

export const INITIAL: World = {
  root: "ts1",
  M1: "ts2",
  M2: "ts3",
  T1: "ts4",
  T2: "ts5",
  T3: "ts6",
  T4: "ts4",
  T5: "ts5",
  T6: "ts6",
};
/** Where a moved tablet goes. */
export const MOVED_TO = { root: "ts7", meta: "ts8", user: "ts9" };

export interface Cache {
  root: string | null;
  meta: Record<string, string>;
  user: Record<string, string>;
}

export const emptyCache = (): Cache => ({ root: null, meta: {}, user: {} });
export const cloneCache = (c: Cache): Cache => ({ root: c.root, meta: { ...c.meta }, user: { ...c.user } });

export interface Step {
  level: Level;
  /** "chubby", "root", a METADATA tablet id or a user tablet id. */
  tablet: string;
  /** The server the client sent the request to; "chubby" for the Chubby read. */
  server: string;
  ok: boolean;
  /** Locations the reply added to the cache, as [tablet, server]. */
  learned: [string, string][];
}

/** The user tablet whose row range holds the key (rows are sorted bytewise). */
export function tabletOf(row: string): UserTablet {
  return USER.find((t) => t.end === null || row <= t.end)!;
}

/**
 * Locate the tablet holding `row` and read the row. Mutates `cache`; returns
 * every round trip in order. The last step is always the successful read.
 */
export function lookup(world: World, cache: Cache, row: string): Step[] {
  const steps: Step[] = [];
  const t = tabletOf(row);
  const m = t.meta;

  const readChubby = () => {
    cache.root = world.root;
    steps.push({ level: "chubby", tablet: "chubby", server: "chubby", ok: true, learned: [["root", world.root]] });
  };
  // A read of the root tablet for the entry of METADATA tablet m.
  const readRoot = () => {
    if (cache.root === null) readChubby();
    let server = cache.root!;
    if (world.root !== server) {
      steps.push({ level: "root", tablet: "root", server, ok: false, learned: [] });
      cache.root = null;
      readChubby();
      server = cache.root!;
    }
    const i = META.indexOf(m);
    const learned = META.slice(i, i + 2).map((id) => [id, world[id]] as [string, string]);
    for (const [id, s] of learned) cache.meta[id] = s;
    steps.push({ level: "root", tablet: "root", server, ok: true, learned });
  };
  // A read of METADATA tablet m for the entry of user tablet t.
  const readMeta = () => {
    if (!(m in cache.meta)) readRoot();
    let server = cache.meta[m];
    if (world[m] !== server) {
      steps.push({ level: "meta", tablet: m, server, ok: false, learned: [] });
      delete cache.meta[m];
      readRoot();
      server = cache.meta[m];
    }
    const rows = USER.filter((u) => u.meta === m);
    const i = rows.indexOf(t);
    const learned = rows.slice(i, i + 2).map((u) => [u.id, world[u.id]] as [string, string]);
    for (const [id, s] of learned) cache.user[id] = s;
    steps.push({ level: "meta", tablet: m, server, ok: true, learned });
  };

  if (t.id in cache.user) {
    const server = cache.user[t.id];
    if (world[t.id] === server) {
      steps.push({ level: "user", tablet: t.id, server, ok: true, learned: [] });
      return steps;
    }
    steps.push({ level: "user", tablet: t.id, server, ok: false, learned: [] });
    delete cache.user[t.id];
  }
  readMeta();
  steps.push({ level: "user", tablet: t.id, server: cache.user[t.id], ok: true, learned: [] });
  return steps;
}

export interface Setting {
  /** "warm": the cache was filled by a read of ROWS[0] before anything moved. */
  cache: "empty" | "warm";
  row: number;
  /**
   * Tablets the master moved after the cache was filled. Ignored with an empty
   * cache, where there is nothing for a move to make stale.
   */
  moved: { user: boolean; meta: boolean; root: boolean };
}

export interface Outcome {
  setting: Setting;
  world: World;
  /** Tablet ids that moved. */
  movedIds: Set<string>;
  before: Cache;
  after: Cache;
  steps: Step[];
  /** Round trips before the one that returns the row. */
  locate: number;
  /** Of those, requests that reached a server no longer serving the tablet. */
  misses: number;
}

export function simulate(s: Setting): Outcome {
  const world: World = { ...INITIAL };
  const cache = emptyCache();
  if (s.cache === "warm") lookup(world, cache, ROWS[0].key);
  const t = tabletOf(ROWS[s.row].key);
  const movedIds = new Set<string>();
  const moved = s.cache === "warm" ? s.moved : { user: false, meta: false, root: false };
  if (moved.user) {
    world[t.id] = MOVED_TO.user;
    movedIds.add(t.id);
  }
  if (moved.meta) {
    world[t.meta] = MOVED_TO.meta;
    movedIds.add(t.meta);
  }
  if (moved.root) {
    world.root = MOVED_TO.root;
    movedIds.add("root");
  }
  const before = cloneCache(cache);
  const steps = lookup(world, cache, ROWS[s.row].key);
  return {
    setting: s,
    world,
    movedIds,
    before,
    after: cache,
    steps,
    locate: steps.length - 1,
    misses: steps.filter((x) => !x.ok).length,
  };
}

export const PRESETS: Record<string, Setting> = {
  cold: { cache: "empty", row: 0, moved: { user: false, meta: false, root: false } },
  warm: { cache: "warm", row: 0, moved: { user: false, meta: false, root: false } },
  stale: { cache: "warm", row: 0, moved: { user: true, meta: true, root: true } },
};

export const presetKey = (v: unknown): string => (typeof v === "string" && v in PRESETS ? v : "cold");

export const cloneSetting = (s: Setting): Setting => ({ ...s, moved: { ...s.moved } });
