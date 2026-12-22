// The shuffle skew figure's model: the co-occurrence job from the MapReduce
// note, run on the reader's sessions. Map emits ((a, b), 1) for every
// unordered pair of distinct items in a session, an optional combiner sums
// each map task's records per key, the shuffle sends each key to reducer
// hash(key) mod R, and reduce sums. Nothing here touches the DOM, so the
// build, the browser and the tests run the same code.

export const MAP_TASKS = 4;
export const R_MIN = 1;
export const R_MAX = 32;
export const CAPS = [0, 50, 20, 10, 5];

export interface Options {
  /** Keep at most this many distinct items per session (the first ones); 0 for no cap. */
  cap: number;
  combiner: boolean;
  reducers: number;
}

/** One session per non-empty line; items separated by spaces or commas, duplicates dropped in order. */
export function parse(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => [...new Set(line.split(/[\s,]+/).filter(Boolean))])
    .filter((s) => s.length > 0);
}

export const capped = (items: string[], cap: number): string[] => (cap > 0 ? items.slice(0, cap) : items);

const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The map function: every unordered pair of distinct items, as the key "a,b" with a < b. */
export function mapSession(items: string[]): string[] {
  const s = [...items].sort(byCodePoint);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) out.push(`${s[i]},${s[j]}`);
  return out;
}

/** 32-bit FNV-1a over the key's UTF-8 bytes. */
export function fnv1a(key: string): number {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(key)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const partition = (key: string, reducers: number): number => fnv1a(key) % reducers;

/** Contiguous input splits: map task t reads sessions [start, end). */
export function splits(count: number, tasks = MAP_TASKS): [number, number][] {
  const m = Math.max(1, Math.min(tasks, count));
  return Array.from({ length: m }, (_, t) => [Math.floor((t * count) / m), Math.floor(((t + 1) * count) / m)] as [number, number]);
}

export interface SessionInfo {
  line: number;
  n: number;
  records: number;
}

export interface MapTask {
  first: number;
  last: number;
  /** Records the map function emits. */
  emitted: number;
  /** Records the task sends to the shuffle: emitted, or one per distinct key with a combiner. */
  shuffled: number;
}

export interface Reducer {
  records: number;
  keys: number;
  /** The key with the most records arriving here, its record count and its reduced count. */
  hottest: { key: string; records: number; count: number } | null;
}

export interface Result {
  sessions: SessionInfo[];
  maps: MapTask[];
  reducers: Reducer[];
  emitted: number;
  shuffled: number;
  distinct: number;
  /** The final reduced counts, largest first (ties by key). */
  top: { key: string; count: number }[];
}

export function run(sessions: string[][], opts: Options): Result {
  const R = Math.max(R_MIN, Math.min(R_MAX, Math.round(opts.reducers)));
  const info: SessionInfo[] = [];
  const maps: MapTask[] = [];
  const recordsAt: Map<string, number>[] = Array.from({ length: R }, () => new Map());
  const counts = new Map<string, number>();
  const part = new Map<string, number>();
  const reducerOf = (key: string) => {
    let r = part.get(key);
    if (r === undefined) {
      r = partition(key, R);
      part.set(key, r);
    }
    return r;
  };
  for (const [first, last] of splits(sessions.length)) {
    const local = new Map<string, number>();
    let emitted = 0;
    for (let s = first; s < last; s++) {
      const items = capped(sessions[s], opts.cap);
      const pairs = mapSession(items);
      info.push({ line: s + 1, n: items.length, records: pairs.length });
      emitted += pairs.length;
      for (const key of pairs) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        if (opts.combiner) local.set(key, (local.get(key) ?? 0) + 1);
        else {
          const at = recordsAt[reducerOf(key)];
          at.set(key, (at.get(key) ?? 0) + 1);
        }
      }
    }
    if (opts.combiner) {
      for (const key of local.keys()) {
        const at = recordsAt[reducerOf(key)];
        at.set(key, (at.get(key) ?? 0) + 1);
      }
    }
    maps.push({ first: first + 1, last, emitted, shuffled: opts.combiner ? local.size : emitted });
  }
  const reducers: Reducer[] = recordsAt.map((at) => {
    let records = 0;
    let hottest: Reducer["hottest"] = null;
    for (const [key, n] of at) {
      records += n;
      if (!hottest || n > hottest.records || (n === hottest.records && byCodePoint(key, hottest.key) < 0)) {
        hottest = { key, records: n, count: counts.get(key)! };
      }
    }
    return { records, keys: at.size, hottest };
  });
  const top = [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || byCodePoint(a.key, b.key)).slice(0, 5);
  return {
    sessions: info,
    maps,
    reducers,
    emitted: maps.reduce((a, m) => a + m.emitted, 0),
    shuffled: maps.reduce((a, m) => a + m.shuffled, 0),
    distinct: counts.size,
    top,
  };
}

/** Busiest reducer's load over the mean load; 1 is perfectly even. */
export function imbalance(reducers: Reducer[]): number {
  const loads = reducers.map((r) => r.records);
  const total = loads.reduce((a, b) => a + b, 0);
  return total ? Math.max(...loads) / (total / loads.length) : 1;
}

export const EXAMPLE = "A B C\nA B\nB C";
