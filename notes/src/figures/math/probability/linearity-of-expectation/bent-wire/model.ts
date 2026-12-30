// A wire as a chain of equal links, thrown on a floor of boards. Lengths are in
// boards: boards are 1 wide and the wire is pi long, so its average is 2.

export type Point = [number, number];
export type Wire = Point[];

export const LINKS = 60;
export const LENGTH = Math.PI;
const STEP = LENGTH / LINKS;

function fromHeadings(headings: number[]): Wire {
  const points: Wire = [[0, 0]];
  for (const h of headings) {
    const [x, y] = points[points.length - 1];
    points.push([x + STEP * Math.cos(h), y + STEP * Math.sin(h)]);
  }
  return centered(points);
}

export function centered(points: Wire): Wire {
  const mean = (k: 0 | 1) => points.reduce((s, p) => s + p[k], 0) / points.length;
  const x = mean(0), y = mean(1);
  return points.map((p) => [p[0] - x, p[1] - y]);
}

/** The wire bent evenly, through this many full turns in all: 0 is straight, 1 a ring. */
export function bent(turns: number): Wire {
  const all = turns * 2 * Math.PI;
  return fromHeadings(Array.from({ length: LINKS }, (_, k) => ((k + 0.5) / LINKS - 0.5) * all));
}

/** Three arcs, each drawn around the opposite corner: 1 wide from every side. */
export function reuleaux(): Wire {
  const arc = LINKS / 3;
  return fromHeadings(Array.from({ length: LINKS }, (_, k) => Math.floor(k / arc) * ((2 * Math.PI) / 3) + (((k % arc) + 0.5) / arc) * (Math.PI / 3) - Math.PI / 6));
}

/** Moves one joint of the chain to a place; the rest follows like a chain on a table. */
export function pull(wire: Wire, grabbed: number, to: Point): Wire {
  const out = wire.map((p) => [...p] as Point);
  out[grabbed] = to;
  for (const way of [1, -1]) {
    for (let k = grabbed + way; k >= 0 && k <= LINKS; k += way) {
      const [ax, ay] = out[k - way];
      const dx = out[k][0] - ax, dy = out[k][1] - ay;
      const d = Math.hypot(dx, dy);
      out[k] = d > 1e-9 ? [ax + (dx / d) * STEP, ay + (dy / d) * STEP] : [ax + STEP, ay];
    }
  }
  return out;
}

/** How the wire lands: its angle, and where its middle comes down between two joints. */
export interface Throw { angle: number; offset: number }

export function thrown(wire: Wire, { angle, offset }: Throw): Wire {
  const c = Math.cos(angle), s = Math.sin(angle);
  return centered(wire).map(([x, y]) => [x * c - y * s, x * s + y * c + offset]);
}

/** Where a thrown wire crosses the joints, which lie at whole numbers of y. */
export function crossings(points: Wire): { x: number; y: number; link: number }[] {
  const out: { x: number; y: number; link: number }[] = [];
  for (let k = 0; k < points.length - 1; k++) {
    const [ax, ay] = points[k], [bx, by] = points[k + 1];
    for (let y = Math.floor(Math.min(ay, by)) + 1; y <= Math.floor(Math.max(ay, by)); y++) out.push({ x: ax + ((bx - ax) * (y - ay)) / (by - ay), y, link: k });
  }
  return out;
}

export interface Tally {
  /** Share of all throws with 0, 1, 2, ... crossings. */
  share: number[];
  first: number;
  second: number;
}

const ANGLES = 180;

/**
 * All throws, not a sample. For each of 180 angles the offset runs once across a
 * board; the count changes only where a point of the wire passes a joint, so the
 * time spent at each count is exact.
 */
export function tally(wire: Wire): Tally {
  const share: number[] = [];
  const halves = [0, 0];
  const points = wire.length;
  for (let a = 0; a < ANGLES; a++) {
    const angle = ((a + 0.5) / ANGLES) * Math.PI;
    const c = Math.cos(angle), s = Math.sin(angle);
    const h = wire.map(([x, y]) => x * s + y * c);
    const floor = h.map(Math.floor);
    const count = [0, 0];
    const half = (link: number) => (link < (points - 1) / 2 ? 0 : 1);
    for (let k = 0; k < points - 1; k++) count[half(k)] += Math.abs(floor[k + 1] - floor[k]);
    const order = h.map((_, i) => i).sort((i, j) => floor[i] + 1 - h[i] - (floor[j] + 1 - h[j]));
    let from = 0;
    const spend = (to: number) => {
      const total = count[0] + count[1];
      share[total] = (share[total] ?? 0) + (to - from) / ANGLES;
      for (const i of [0, 1]) halves[i] += (count[i] * (to - from)) / ANGLES;
      from = to;
    };
    for (const i of order) {
      spend(floor[i] + 1 - h[i]);
      for (const [p, q, link] of [[i - 1, i, i - 1], [i, i + 1, i]]) if (p >= 0 && q < points) count[half(link)] -= Math.abs(floor[q] - floor[p]);
      floor[i]++;
      for (const [p, q, link] of [[i - 1, i, i - 1], [i, i + 1, i]]) if (p >= 0 && q < points) count[half(link)] += Math.abs(floor[q] - floor[p]);
    }
    spend(1);
  }
  return { share: Array.from(share, (v) => v ?? 0), first: halves[0], second: halves[1] };
}

/** Small seeded generator (mulberry32), so the page is the same for everyone at first. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const throwsFrom = (next: () => number, n: number): Throw[] => Array.from({ length: n }, () => ({ angle: next() * 2 * Math.PI, offset: next() - 0.5 }));
