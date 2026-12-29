// Which route takes an address: the narrowest stretch of the address line that
// contains it. No DOM here.

export interface Route { start: number; len: number; to: string; mine?: boolean }

export const size = (len: number): number => 2 ** (32 - len);
export const covers = (r: Route, a: number): boolean => a >= r.start && a < r.start + size(r.len);
export const octets = (a: number): number[] => [24, 16, 8, 0].map((s) => (a >>> s) & 255);
export const fromOctets = (o: number[]): number => o.reduce((a, x) => a * 256 + x, 0);
export const dotted = (a: number): string => octets(a).join(".");
export const name = (r: Route): string => `${dotted(r.start)}/${r.len}`;

export function parseAddress(s: string): number | null {
  const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(s);
  const o = m?.slice(1).map(Number);
  return o && o.every((x) => x < 256) ? fromOctets(o) : null;
}

/** A prefix; the start is moved down to where a stretch of that size can begin. */
export function parsePrefix(s: string): { start: number; len: number; moved: boolean } | null {
  const m = /^([^/]+)\/\s*(\d{1,2})\s*$/.exec(s);
  const a = m && parseAddress(m[1]);
  const len = Number(m?.[2]);
  if (a === null || a === undefined || !m || len > 32) return null;
  const start = Math.floor(a / size(len)) * size(len);
  return { start, len, moved: start !== a };
}

export function parseRoutes(lines: string[]): Route[] {
  return lines.map((l) => {
    const [p, asn] = l.split(" ");
    const { start, len } = parsePrefix(p)!;
    return { start, len, to: `AS${asn}` };
  });
}

/** Every route that contains the address, widest first. The last one wins. */
export const containing = (routes: Route[], a: number): Route[] => routes.filter((r) => covers(r, a)).sort((x, y) => x.len - y.len);

/** The four lines: the first shows all addresses, each other one shows a 256th of the line above. */
export const LINES = [[0, 8], [9, 16], [17, 24], [25, 32]] as const;

/** The narrowest route that covers the whole of line k: what an address there gets if no narrower one holds it. */
export const cover = (hits: Route[], k: number): Route | undefined => hits.filter((r) => r.len < LINES[k][0]).at(-1);

export interface Bar { route: Route; row: number; x: number; w: number }

/** Routes drawn on line k when it shows the stretch that holds the address, in cells of that line. */
export function bars(routes: Route[], a: number, k: number): Bar[] {
  const cell = 2 ** (24 - 8 * k);
  const from = Math.floor(a / (cell * 256)) * cell * 256;
  const [lo, hi] = LINES[k];
  return routes
    .filter((r) => r.len >= lo && r.len <= hi && r.start >= from && r.start < from + cell * 256)
    .map((route) => ({ route, row: route.len - lo, x: (route.start - from) / cell, w: size(route.len) / cell }));
}
