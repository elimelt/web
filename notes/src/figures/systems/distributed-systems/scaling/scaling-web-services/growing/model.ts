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
  /** Per cache server: reads that reach it, and how many are for keys that are new to it. */
  caches: { reads: number; moved: number }[];
  database: number;
}

const site = (pages: number) => ({ frontEnds: pages / PAGES_PER_FRONT_END, pages, reads: pages * READS_PER_PAGE });

/** Reads a cache server passes on: every one for a key new to it, and the usual share of the rest. */
export const passed = (c: Load["caches"][number]): number => c.moved + (c.reads - c.moved) * MISS;

/** No cache: storage gets every read. */
export function split(pages: number): Load {
  const s = site(pages);
  return { ...s, caches: [], database: s.reads };
}

/** Share of keys whose server changes between n servers and n + 1, in either direction. */
export const movedShare = {
  modulo: (n: number): number => n / (n + 1), // n and n + 1 share no factor
  consistent: (n: number): number => 1 / (n + 1),
};

/** A cache tier just after `share` of its keys moved to servers that don't hold them yet. */
export function cached(pages: number, servers: number, share = 0): Load {
  const s = site(pages);
  const reads = s.reads / servers;
  const caches = Array.from({ length: servers }, () => ({ reads, moved: reads * share }));
  return { ...s, caches, database: caches.reduce((sum, c) => sum + passed(c), 0) };
}

/** Some of the servers are gone, and consistent hashing gives their keys to the others. */
export const lost = (pages: number, servers: number, gone = 1): Load => cached(pages, servers - gone, gone / servers);

export const MS_PER_KM = 1 / 200; // light in glass fibre
export const CORE_MS = 2 * 8000 * MS_PER_KM; // there and back
export const EDGE_MS = 10;

export interface Trips { name: string; near: number; far: number }

/** Round trips before the first page arrives on a new HTTPS connection over TCP: TCP, TLS 1.3, the request. */
export const trips: Trips[] = [
  { name: "Front end beside the database", near: 0, far: 3 },
  { name: "Front end at the edge, ten reads one after another", near: 3, far: 10 },
  { name: "Edge passes one request to a front end beside the database", near: 3, far: 1 },
  { name: "Edge has the page in its cache", near: 3, far: 0 },
];
export const ms = (t: Trips): number => t.near * EDGE_MS + t.far * CORE_MS;
