// Two ReLU units on the four inputs of exclusive-or. A unit is a line across
// the plane and the side of it that counts: the output is 0 behind the line
// and grows with the distance in front of it. No DOM here.

export type Pt = [number, number];

/** angle: where the unit points, in degrees. off: the line's distance from the middle of the square, that way. */
export interface Unit {
  angle: number;
  off: number;
}
export type Units = [Unit, Unit];

export const INPUTS: Pt[] = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
];
export const YES = [false, true, true, false];

/** Every unit has weights of this length, so (1, 1) can be reached. A longer
 *  weight vector only stretches one axis of the output, which changes nothing here. */
export const NORM = Math.SQRT2;
/** Lines stay within this distance of the middle; the corners are 0.707 away. */
export const REACH = 0.75;

export const weights = (u: Unit): { w: Pt; b: number } => {
  const a = (u.angle * Math.PI) / 180;
  const w: Pt = [NORM * Math.cos(a), NORM * Math.sin(a)];
  return { w, b: -(w[0] + w[1]) / 2 - NORM * u.off };
};

/** The same line from any weights; their length is dropped. */
export function fromWeights(w: Pt, b: number): Unit {
  const n = Math.hypot(w[0], w[1]);
  return { angle: (Math.atan2(w[1], w[0]) * 180) / Math.PI, off: -((w[0] + w[1]) / 2 + b) / n };
}

export const sum = (u: Unit, x: Pt): number => {
  const { w, b } = weights(u);
  const z = w[0] * x[0] + w[1] * x[1] + b;
  // Sines and cosines of round angles leave crumbs; a point on the line is on the line.
  return Math.abs(z) < 1e-9 ? 0 : z;
};
export const land = (us: Units, x: Pt): Pt => [Math.max(0, sum(us[0], x)), Math.max(0, sum(us[1], x))];

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Pt, b: Pt): number => a[0] * b[0] + a[1] * b[1];

/** The point of segment ab nearest to p. */
function nearest(p: Pt, a: Pt, b: Pt): Pt {
  const d = sub(b, a);
  const n = dot(d, d);
  const t = n === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), d) / n));
  return [a[0] + t * d[0], a[1] + t * d[1]];
}

export const cross = (a: Pt, b: Pt, c: Pt): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Do two segments properly cross? Touching ends are left to the distances. */
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

export interface Line {
  /** yes where v . h + c > 0 */
  v: Pt;
  c: number;
}

/**
 * The line midway between the two classes, or null when there is none. With
 * two points to a class, one exists exactly when the segment joining the yes
 * points doesn't touch the segment joining the no points.
 */
export function split(H: Pt[]): Line | null {
  const [n1, y1, y2, n2] = H;
  if (crosses(y1, y2, n1, n2)) return null;
  const pairs: Array<[Pt, Pt]> = [
    [y1, nearest(y1, n1, n2)],
    [y2, nearest(y2, n1, n2)],
    [nearest(n1, y1, y2), n1],
    [nearest(n2, y1, y2), n2],
  ];
  const [p, q] = pairs.reduce((m, x) => (dot(sub(x[0], x[1]), sub(x[0], x[1])) < dot(sub(m[0], m[1]), sub(m[0], m[1])) ? x : m));
  const v = sub(p, q);
  if (Math.hypot(v[0], v[1]) < 1e-6) return null;
  return { v, c: -(dot(p, p) - dot(q, q)) / 2 };
}

const same = (a: Pt, b: Pt): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;

/** Inputs grouped by where they land. */
export function groups(H: Pt[]): number[][] {
  const out: number[][] = [];
  H.forEach((h, i) => {
    const g = out.find((g) => same(H[g[0]], h));
    if (g) g.push(i);
    else out.push([i]);
  });
  return out;
}

export type Verdict =
  | { kind: "split"; merged: boolean }
  | { kind: "clash"; group: number[] }
  | { kind: "flat" }
  | { kind: "cross" };

export function judge(us: Units): { H: Pt[]; line: Line | null; groups: number[][]; verdict: Verdict } {
  const H = INPUTS.map((x) => land(us, x));
  const line = split(H);
  const gs = groups(H);
  const clash = gs.find((g) => g.some((i) => YES[i]) && g.some((i) => !YES[i]));
  const flat = us.every((u) => INPUTS.every((x) => sum(u, x) >= 0));
  const verdict: Verdict = line
    ? { kind: "split", merged: gs.some((g) => g.length > 1) }
    : clash
      ? { kind: "clash", group: clash }
      : flat
        ? { kind: "flat" }
        : { kind: "cross" };
  return { H, line, groups: gs, verdict };
}

// ---- Shapes for the drawing

/** The part of a convex polygon where a x + b y + c >= 0. */
export function clip(poly: Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] + c;
    const fq = a * q[0] + b * q[1] + c;
    if (fp >= 0) out.push(p);
    if (fp >= 0 !== fq >= 0) {
      const t = fp / (fp - fq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  });
  return out;
}

export const box = (lo: number, hi: number): Pt[] => [
  [lo, lo],
  [hi, lo],
  [hi, hi],
  [lo, hi],
];

/** Where a x + b y + c = 0 runs through a convex polygon. */
export function chord(poly: Pt[], a: number, b: number, c: number): Pt[] {
  const pts: Pt[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] + c;
    const fq = a * q[0] + b * q[1] + c;
    if (fp > 0 !== fq > 0) {
      const t = fp / (fp - fq);
      pts.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  });
  return pts.length === 2 ? pts : [];
}

/** Where a straight segment of the input plane goes: it bends only where it meets a unit's line. */
export function path(us: Units, p: Pt, q: Pt): Pt[] {
  const at = (t: number): Pt => [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
  const ts = [0, 1];
  for (const u of us) {
    const a = sum(u, p);
    const b = sum(u, q);
    if (a > 0 !== b > 0 && a !== b) ts.push(a / (a - b));
  }
  return ts.sort((a, b) => a - b).map((t) => land(us, at(t)));
}

/** The split seen from the input plane: the four regions, each with its own straight piece of it. */
export function unfold(us: Units, line: Line, lo: number, hi: number): Array<{ yes: Pt[]; edge: Pt[] }> {
  const [A, B] = us.map(weights);
  return [
    [1, 1],
    [1, 0],
    [0, 1],
    [0, 0],
  ].flatMap(([s, t]) => {
    let cell = box(lo, hi);
    cell = clip(cell, ...(s ? [A.w[0], A.w[1], A.b] : [-A.w[0], -A.w[1], -A.b]) as [number, number, number]);
    if (cell.length > 2) cell = clip(cell, ...(t ? [B.w[0], B.w[1], B.b] : [-B.w[0], -B.w[1], -B.b]) as [number, number, number]);
    if (cell.length < 3) return [];
    const a = line.v[0] * s * A.w[0] + line.v[1] * t * B.w[0];
    const b = line.v[0] * s * A.w[1] + line.v[1] * t * B.w[1];
    const c = line.v[0] * s * A.b + line.v[1] * t * B.b + line.c;
    return [{ yes: clip(cell, a, b, c), edge: s || t ? chord(cell, a, b, c) : [] }];
  });
}

// ---- Placements the page names

export const STATES: Record<string, Units> = {
  // Three corners behind both lines: one drag of either line solves it.
  start: [
    { angle: 45, off: 0.12 },
    { angle: 62, off: 0.34 },
  ],
  // Goodfellow, Bengio and Courville's weights, as in the textbook.
  book: [fromWeights([1, 1], 0), fromWeights([1, 1], -1)],
  // Both lines pass outside the square with all of it in front.
  miss: [
    { angle: 20, off: -0.75 },
    { angle: 75, off: -0.75 },
  ],
};
