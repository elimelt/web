// Read load on each tier of one made-up site. Every capacity here is invented;
// the note says so. What follows from them is plain counting, checked in
// model.test.ts against reads thrown one by one.

export const PAGES_PER_FRONT_END = 500; // pages/s one front end can build
export const READS_PER_PAGE = 10;
export const DATABASE_READS = 20_000; // reads/s the database can serve
export const MISS = 0.05; // share of reads the caches can't answer when warm

export interface Load {
  frontEnds: number;
  pages: number;
  reads: number;
  /** Per cache server: reads that reach it, and reads it passes on to storage. */
  caches: { reads: number; passed: number; lost?: boolean; added?: boolean }[];
  database: number;
}

const site = (pages: number) => ({ frontEnds: pages / PAGES_PER_FRONT_END, pages, reads: pages * READS_PER_PAGE });

const total = (caches: Load["caches"]): number => caches.reduce((s, c) => s + c.passed, 0);

/** No cache: storage gets every read. */
export function split(pages: number): Load {
  const s = site(pages);
  return { ...s, caches: [], database: s.reads };
}

export function cached(pages: number, servers: number): Load {
  const s = site(pages);
  const each = s.reads / servers;
  const caches = Array.from({ length: servers }, () => ({ reads: each, passed: each * MISS }));
  return { ...s, caches, database: total(caches) };
}

/** One server is gone: a read meant for it finds nothing and goes to storage. */
export function lost(pages: number, servers: number): Load {
  const l = cached(pages, servers);
  const last = l.caches[servers - 1];
  l.caches[servers - 1] = { reads: last.reads, passed: last.reads, lost: true };
  return { ...l, database: total(l.caches) };
}

/** Share of keys whose server changes when one is added. */
export const moved = {
  modulo: (servers: number): number => servers / (servers + 1), // for neighbours n and n + 1, which share no factor
  consistent: (servers: number): number => 1 / (servers + 1),
};

/** One empty server joins: a key that moved is not yet at its new place. */
export function added(pages: number, servers: number, share: number, onlyNew = false): Load {
  const s = site(pages);
  const n = servers + 1;
  const each = s.reads / n;
  const caches = Array.from({ length: n }, (_, i) => {
    const cold = onlyNew ? (i === servers ? 1 : 0) : i === servers ? 1 : (share * n - 1) / servers;
    return { reads: each, passed: each * (cold + (1 - cold) * MISS), added: i === servers };
  });
  return { ...s, caches, database: total(caches) };
}

export const MS_PER_KM = 1 / 200; // light in glass fibre
export const CORE_MS = 2 * 8000 * MS_PER_KM; // there and back
export const EDGE_MS = 10;

export interface Trips { name: string; near: number; far: number }

/** Round trips before the first page arrives on a new HTTPS connection: TCP, TLS 1.3, the request. */
export const trips: Trips[] = [
  { name: "Front end beside the database", near: 0, far: 3 },
  { name: "Front end at the edge, ten reads one after another", near: 3, far: 10 },
  { name: "Edge passes one request to a front end beside the database", near: 3, far: 1 },
  { name: "Edge has the page in its cache", near: 3, far: 0 },
];
export const ms = (t: Trips): number => t.near * EDGE_MS + t.far * CORE_MS;
