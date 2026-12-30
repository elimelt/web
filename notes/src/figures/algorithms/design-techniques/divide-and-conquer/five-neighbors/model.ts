// The box that the merge has to search above one point p of the strip: two
// sides, each delta wide and less than delta high. Lengths are in units of
// delta, the line is x = 0 and p has height 0. Points on one side of the line
// are at least 1 apart, because delta is the smallest distance found there.

export interface Pt {
  x: number;
  y: number;
}

/** Heights in the box stay below 1, and left points stay left of the line. */
const TOP = 0.999;
const EDGE = 0.001;
const APART = 1 + 1e-9;

export const START: Pt[] = [{ x: -0.97, y: 0 }, { x: 0.45, y: 0.5 }];
/** Three on each side, close to an equilateral triangle tilted by 15 degrees. */
export const FULL: Pt[] = [
  { x: -0.99, y: 0 },
  { x: -0.72, y: 0.967 },
  { x: -0.012, y: 0.26 },
  { x: 0.012, y: 0 },
  { x: 0.988, y: 0.26 },
  { x: 0.28, y: 0.967 },
];

const right = (p: Pt): boolean => p.x >= 0;
const span = (r: boolean): [number, number] => (r ? [0, 1] : [-1, -EDGE]);
const inside = (p: Pt, r: boolean): boolean => p.x >= span(r)[0] - 1e-12 && p.x <= span(r)[1] + 1e-12 && p.y >= -1e-12 && p.y <= TOP + 1e-12;
const gap = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

/** May a point stand at p, given the others? */
export const allowed = (p: Pt, others: Pt[]): boolean => inside(p, right(p)) && others.every((q) => right(q) !== right(p) || gap(p, q) >= 1);

/** Corners of the free region on one side. It is closed, so it is empty if it has none. */
export function corners(r: boolean, others: Pt[]): Pt[] {
  const [x0, x1] = span(r);
  const near = others.filter((q) => right(q) === r);
  const out: Pt[] = [x0, x1].flatMap((x) => [0, TOP].map((y) => ({ x, y })));
  for (const q of near) {
    for (const x of [x0, x1]) {
      const h = Math.sqrt(Math.max(0, APART ** 2 - (x - q.x) ** 2));
      out.push({ x, y: q.y + h }, { x, y: q.y - h });
    }
    for (const y of [0, TOP]) {
      const w = Math.sqrt(Math.max(0, APART ** 2 - (y - q.y) ** 2));
      out.push({ x: q.x + w, y }, { x: q.x - w, y });
    }
    for (const s of near) {
      const d = gap(q, s);
      if (s === q || d >= 2) continue;
      const h = Math.sqrt(APART ** 2 - (d / 2) ** 2);
      out.push({ x: (q.x + s.x) / 2 + (h * (s.y - q.y)) / d, y: (q.y + s.y) / 2 - (h * (s.x - q.x)) / d });
    }
  }
  return out.filter((c) => right(c) === r && allowed(c, others));
}

export const room = (points: Pt[]): Pt[] => [false, true].flatMap((r) => corners(r, points));

/** The allowed place nearest to where the pointer is, on that side of the line if there is one. */
export function nearest(to: Pt, others: Pt[]): Pt | null {
  const sides = [right(to), !right(to)];
  for (const r of sides) {
    const [x0, x1] = span(r);
    const t = { x: Math.min(x1, Math.max(x0, to.x)), y: Math.min(TOP, Math.max(0, to.y)) };
    if (allowed(t, others)) return t;
    const pushed = others
      .filter((q) => right(q) === r && gap(q, t) > 0)
      .map((q) => ({ x: q.x + ((t.x - q.x) / gap(q, t)) * APART, y: q.y + ((t.y - q.y) / gap(q, t)) * APART }))
      .filter((c) => right(c) === r && allowed(c, others));
    const all = [...pushed, ...corners(r, others)].sort((a, b) => gap(a, t) - gap(b, t));
    if (all.length) return all[0];
  }
  return null;
}

/** p itself only slides along the bottom of the left side. */
export function slide(x: number, others: Pt[]): Pt | null {
  const t = { x: Math.min(-EDGE, Math.max(-1, x)), y: 0 };
  if (allowed(t, others)) return t;
  const stops = corners(false, others).filter((c) => c.y === 0);
  return stops.sort((a, b) => gap(a, t) - gap(b, t))[0] ?? null;
}
