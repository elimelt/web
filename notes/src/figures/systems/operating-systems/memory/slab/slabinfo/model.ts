// Reads the text of /proc/slabinfo (version 2.1) and works out what each cache holds.

const PAGE = 4096;

export interface CacheLine {
  name: string;
  active: number; // counted as in use: held by someone, or waiting in an array
  places: number;
  size: number;
  perSlab: number;
  pages: number; // per slab
  slabs: number;
  held: number; // bytes of all its slabs
  empty: number; // bytes of the places nobody has
  rest: number; // bytes too few for another object
}

/** Lines that aren't a cache (headers, a prompt, blanks) are skipped. */
export function parse(text: string): CacheLine[] {
  const out: CacheLine[] = [];
  for (const line of text.slice(0, 200_000).split("\n")) {
    const m = /^\s*(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*:\s*tunables\s.*:\s*slabdata\s+(\d+)\s+(\d+)/.exec(line);
    if (!m) continue;
    const [active, places, size, perSlab, pages, , slabs] = m.slice(2).map(Number);
    const held = slabs * pages * PAGE;
    if (!slabs) continue;
    out.push({ name: m[1], active, places, size, perSlab, pages, slabs, held, empty: (places - active) * size, rest: held - places * size });
  }
  return out.sort((a, b) => b.held - a.held);
}

export const sum = (caches: CacheLine[], key: "held" | "empty"): number => caches.reduce((t, c) => t + c[key], 0);

export function bytes(n: number): string {
  const [v, u] = n >= 2 ** 30 ? [n / 2 ** 30, "GiB"] : n >= 2 ** 20 ? [n / 2 ** 20, "MiB"] : [n / 1024, "KiB"];
  return `${v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 0 : 1)} ${u}`;
}
