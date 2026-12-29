// A line of 16 addresses and four routes, looked up in two ways. No DOM here.

export interface Route { start: number; len: number; name: string }
export const BITS = 4;
export const ADDRESS = 5;
export const ROUTES: Route[] = [
  { start: 0, len: 0, name: "A" },
  { start: 0, len: 1, name: "B" },
  { start: 4, len: 3, name: "C" },
  { start: 12, len: 4, name: "D" },
];

export const width = (len: number): number => 2 ** (BITS - len);
/** The stretch of this length that holds the address. */
export const start = (a: number, len: number): number => Math.floor(a / width(len)) * width(len);

export interface Box { start: number; len: number; route?: string }

/** The trie's nodes: every stretch that is a route or has one further down. */
export function boxes(): Box[] {
  const found = new Map<string, Box>();
  for (const r of ROUTES) for (let len = 0; len <= r.len; len++) {
    const s = start(r.start, len);
    const box = found.get(`${s}/${len}`) ?? { start: s, len };
    if (len === r.len) box.route = r.name;
    found.set(`${s}/${len}`, box);
  }
  return [...found.values()];
}

/** The boxes a lookup passes, widest first. */
export function walk(a: number): Box[] {
  const all = boxes();
  const path: Box[] = [];
  for (let len = 0; len <= BITS; len++) {
    const box = all.find((b) => b.len === len && b.start === start(a, len));
    if (!box) break;
    path.push(box);
  }
  return path;
}

/** The routes written onto the line, widest first. */
export function paint(): string[] {
  const line: string[] = Array(2 ** BITS).fill("");
  for (const r of [...ROUTES].sort((x, y) => x.len - y.len)) line.fill(r.name, r.start, r.start + width(r.len));
  return line;
}
