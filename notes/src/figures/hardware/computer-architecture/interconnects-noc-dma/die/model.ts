// An 8 x 8 mesh with some memory controllers on it. Two questions are asked
// of the same routes: how many flits each link carries when every tile reads
// (or writes) one line, and whether packets can wait for each other in a ring.
//
// Requests go along x and then along y. Replies do the same, or, when turned,
// along y and then along x. A link belongs to the tile it leaves:
// tile * 4 + direction (0 east, 1 south, 2 west, 3 north; y grows southward).

export const K = 8;
/** A 64-byte line with its header, and everything else, in 16-byte flits. */
export const DATA = 5;
export const SHORT = 1;

export const tile = (x: number, y: number): number => y * K + x;
export const xOf = (t: number): number => t % K;
export const yOf = (t: number): number => Math.floor(t / K);
const STEP = [1, K, -1, -K];
export const head = (link: number): number => (link >> 2) + STEP[link & 3];

export function route(from: number, to: number, xFirst: boolean): number[] {
  const links: number[] = [];
  let at = from;
  const go = (gap: number, forward: number, back: number) => {
    const d = gap > 0 ? forward : back;
    for (let i = 0; i < Math.abs(gap); i++) {
      links.push(at * 4 + d);
      at += STEP[d];
    }
  };
  const dx = xOf(to) - xOf(from);
  const dy = yOf(to) - yOf(from);
  if (xFirst) (go(dx, 0, 2), go(dy, 1, 3));
  else (go(dy, 1, 3), go(dx, 0, 2));
  return links;
}

export interface Loads {
  /** Flits by link, for each class of message. */
  request: Float64Array;
  reply: Float64Array;
  /** The most on any one link. */
  most: number;
  /** The link with the most, the one nearest the middle of the die if several tie. */
  busiest: number;
  /** The most that any controller's own port sends or takes in. */
  port: number;
}

export interface Traffic {
  turned?: boolean;
  write?: boolean;
}

/** One line for each tile, spread evenly over the controllers. */
export function loads(controllers: number[], { turned = false, write = false }: Traffic = {}): Loads {
  const request = new Float64Array(K * K * 4);
  const reply = new Float64Array(K * K * 4);
  const out = (write ? DATA : SHORT) / controllers.length;
  const back = (write ? SHORT : DATA) / controllers.length;
  for (let t = 0; t < K * K; t++) {
    for (const c of controllers) {
      for (const l of route(t, c, true)) request[l] += out;
      for (const l of route(c, t, !turned)) reply[l] += back;
    }
  }
  let most = 0;
  let busiest = 0;
  for (let l = 0; l < request.length; l++) {
    const n = request[l] + reply[l];
    if (n > most + 1e-9 || (n > most - 1e-9 && offCentre(l) < offCentre(busiest) - 1e-9)) {
      most = Math.max(most, n);
      busiest = l;
    }
  }
  return { request, reply, most, busiest, port: ((K * K - 1) * DATA) / controllers.length };
}

const offCentre = (link: number): number => {
  const a = link >> 2;
  const b = head(link);
  const mid = (K - 1) / 2;
  return Math.abs((xOf(a) + xOf(b)) / 2 - mid) + Math.abs((yOf(a) + yOf(b)) / 2 - mid);
};

export interface Corner {
  kind: "request" | "reply";
  from: number;
  to: number;
  /** The link the packet holds and the one it waits for. */
  holds: number;
  waits: number;
}

export interface Ring {
  /** The links of the ring, in order. */
  links: number[];
  /** Four packets, one for each corner. */
  corners: Corner[];
}

/**
 * A ring of links in which each may wait for the next, when X-first requests
 * and Y-first replies share buffers; the smallest, nearest the middle.
 *
 * Clockwise it runs east along row t, south down column b, west along row u,
 * north up column a. The turn into column b is a request for a controller
 * below row t. The turn out of it is a reply from a controller above row u.
 * Column a needs the same two, so a ring needs two columns that hold two
 * controllers each, and with those there always is one (mesh_checks.py
 * compares this with a search of the whole graph).
 */
export function ring(controllers: number[]): Ring | null {
  const rows = Array.from({ length: K }, (_, x) => controllers.filter((c) => xOf(c) === x).map(yOf));
  const mid = (K - 1) / 2;
  let best: { a: number; b: number; t: number; u: number } | null = null;
  let score = Infinity;
  for (let a = 0; a < K; a++) {
    for (let b = a + 1; b < K; b++) {
      if (rows[a].length < 2 || rows[b].length < 2) continue;
      for (let t = 0; t < K; t++) {
        for (let u = t + 1; u < K; u++) {
          if ([a, b].some((c) => Math.max(...rows[c]) <= t || Math.min(...rows[c]) >= u)) continue;
          const s = (b - a + u - t) * 100 + Math.abs((a + b) / 2 - mid) + Math.abs((t + u) / 2 - mid);
          if (s < score) [score, best] = [s, { a, b, t, u }];
        }
      }
    }
  }
  if (!best) return null;
  const { a, b, t, u } = best;
  const side = (x1: number, y1: number, x2: number, y2: number) => route(tile(x1, y1), tile(x2, y2), true);
  const sides = [side(a, t, b, t), side(b, t, b, u), side(b, u, a, u), side(a, u, a, t)];
  const low = (c: number) => tile(c, Math.max(...rows[c]));
  const high = (c: number) => tile(c, Math.min(...rows[c]));
  const ends: Array<[Corner["kind"], number, number]> = [
    ["request", tile(a, t), low(b)],
    ["reply", high(b), tile(a, u)],
    ["request", tile(b, u), high(a)],
    ["reply", low(a), tile(b, t)],
  ];
  return {
    links: sides.flat(),
    corners: ends.map(([kind, from, to], i) => ({ kind, from, to, holds: sides[i].at(-1)!, waits: sides[(i + 1) % 4][0] })),
  };
}

/**
 * The longest chain of links in which each may wait for the next; to be asked
 * only where there is no ring. Requests go X first and replies Y first; with
 * separate buffers a chain stays within one of the two.
 */
export function chain(controllers: number[], separate: boolean): number[] {
  // Links of replies are numbered apart where their buffers are.
  const apart = separate ? K * K * 4 : 0;
  const after = new Map<number, Set<number>>();
  for (let t = 0; t < K * K; t++) {
    for (const c of controllers) {
      for (const r of [route(t, c, true), route(c, t, false).map((l) => l + apart)]) {
        for (let i = 1; i < r.length; i++) after.set(r[i - 1], (after.get(r[i - 1]) ?? new Set()).add(r[i]));
      }
    }
  }
  const best = new Map<number, number[]>();
  const from = (l: number): number[] => {
    const known = best.get(l);
    if (known) return known;
    let rest: number[] = [];
    for (const n of after.get(l) ?? []) {
      const c = from(n);
      if (c.length > rest.length) rest = c;
    }
    best.set(l, [l, ...rest]);
    return best.get(l)!;
  };
  let longest: number[] = [];
  for (const l of after.keys()) if (from(l).length > longest.length) longest = from(l);
  return longest.map((l) => l % (K * K * 4));
}

export const PLACES: Record<string, number[]> = {
  row: Array.from({ length: 8 }, (_, i) => tile(i, 0)),
  column: Array.from({ length: 8 }, (_, i) => tile(0, i)),
  spread: [3, 6, 1, 4, 7, 2, 5, 0].map((y, x) => tile(x, y)),
  edges: [0, 7].flatMap((y) => [2, 3, 4, 5].map((x) => tile(x, y))),
  /** The two edges after the fewest moves that leave no ring. */
  three: [2, 3, 4, 5].map((x) => tile(x, 0)).concat([0, 1, 5, 6].map((x) => tile(x, 7))),
  staggered: Array.from({ length: 8 }, (_, x) => tile(x, x % 2 ? 7 : 0)),
};

/** Moves one controller a step, over any that stand in the way. */
export function step(controllers: number[], i: number, dx: number, dy: number): number[] {
  let x = xOf(controllers[i]);
  let y = yOf(controllers[i]);
  do {
    x += dx;
    y += dy;
    if (x < 0 || y < 0 || x >= K || y >= K) return controllers;
  } while (controllers.includes(tile(x, y)));
  return controllers.with(i, tile(x, y));
}
