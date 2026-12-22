// The closest-pair figure's model: the O(n log n) divide-and-conquer closest
// pair of Shamos and Hoey, with the points presorted by y so each combine step
// is linear (Kleinberg and Tardos 5.4). It counts every distance computed and
// records the top-level divide: the line L, the two one-side minima, the strip
// and, for each strip point, the later strip points it is compared with. No DOM.

export const XMAX = 100;
export const YMAX = 60;
export const MAX_POINTS = 40;

export interface Pt {
  id: number;
  x: number;
  y: number;
}

export interface Pair {
  a: Pt;
  b: Pt;
  d: number;
}

export interface StripPoint {
  p: Pt;
  /** Later points in y order it is compared with: those less than delta higher. */
  partners: Pt[];
  side: "left" | "right";
}

export interface Top {
  /** x of the dividing line. */
  L: number;
  left: Pt[];
  right: Pt[];
  bestLeft: Pair | null;
  bestRight: Pair | null;
  delta: number;
  strip: StripPoint[];
  /** Closest pair with one point on each side found in the strip, if closer than delta. */
  cross: Pair | null;
}

export interface Result {
  best: Pair | null;
  top: Top | null;
  /** Distance computations over the whole recursion. */
  comparisons: number;
  /** Most comparisons any strip point made, at any level of the recursion. */
  maxPerPoint: number;
}

export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

const byX = (a: Pt, b: Pt): number => a.x - b.x || a.y - b.y || a.id - b.id;
const byY = (a: Pt, b: Pt): number => a.y - b.y || a.x - b.x || a.id - b.id;

const better = (p: Pair | null, q: Pair | null): Pair | null => (!p ? q : !q ? p : q.d < p.d ? q : p);

export function closestPair(points: Pt[]): Result {
  let comparisons = 0;
  let maxPerPoint = 0;
  let top: Top | null = null;

  const brute = (P: Pt[]): Pair | null => {
    let best: Pair | null = null;
    for (let i = 0; i < P.length; i++)
      for (let j = i + 1; j < P.length; j++) {
        comparisons++;
        const d = dist(P[i], P[j]);
        if (!best || d < best.d) best = { a: P[i], b: P[j], d };
      }
    return best;
  };

  const rec = (Px: Pt[], Py: Pt[], depth: number): Pair | null => {
    const n = Px.length;
    if (n <= 3) return brute(Px);
    const mid = n >> 1;
    const leftX = Px.slice(0, mid);
    const rightX = Px.slice(mid);
    const leftIds = new Set(leftX.map((p) => p.id));
    const leftY = Py.filter((p) => leftIds.has(p.id));
    const rightY = Py.filter((p) => !leftIds.has(p.id));
    const L = (Px[mid - 1].x + Px[mid].x) / 2;
    const bl = rec(leftX, leftY, depth + 1);
    const br = rec(rightX, rightY, depth + 1);
    let best = better(bl, br);
    const delta = best ? best.d : Infinity;
    const stripPts = Py.filter((p) => Math.abs(p.x - L) < delta);
    const strip: StripPoint[] = [];
    let cross: Pair | null = null;
    for (let i = 0; i < stripPts.length; i++) {
      const partners: Pt[] = [];
      for (let j = i + 1; j < stripPts.length && stripPts[j].y - stripPts[i].y < delta; j++) {
        partners.push(stripPts[j]);
        comparisons++;
        const d = dist(stripPts[i], stripPts[j]);
        if (d < (cross ? cross.d : delta)) cross = { a: stripPts[i], b: stripPts[j], d };
      }
      if (partners.length > maxPerPoint) maxPerPoint = partners.length;
      strip.push({ p: stripPts[i], partners, side: leftIds.has(stripPts[i].id) ? "left" : "right" });
    }
    best = better(best, cross);
    if (depth === 0) top = { L, left: leftX, right: rightX, bestLeft: bl, bestRight: br, delta, strip, cross };
    return best;
  };

  if (points.length < 2) return { best: null, top: null, comparisons: 0, maxPerPoint: 0 };
  const Px = [...points].sort(byX);
  const Py = [...points].sort(byY);
  const best = rec(Px, Py, 0);
  return { best, top, comparisons, maxPerPoint };
}

/** The O(n^2) answer, for the tests and for the reader's comparison count. */
export function bruteForce(points: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) best = Math.min(best, dist(points[i], points[j]));
  return best;
}

export const clampPt = (x: number, y: number): { x: number; y: number } => ({
  x: Math.min(XMAX, Math.max(0, Math.round(x * 10) / 10)),
  y: Math.min(YMAX, Math.max(0, Math.round(y * 10) / 10)),
});

/** Seeded scatter of n points, at 0.1 resolution. */
export function scatter(n: number, rand: () => number, firstId = 1): Pt[] {
  return Array.from({ length: n }, (_, i) => ({ id: firstId + i, ...clampPt(2 + rand() * (XMAX - 4), 2 + rand() * (YMAX - 4)) }));
}
