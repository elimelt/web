// Thirty points, a line through the middle of them, and what is left for the
// merge to look at. The points are made up; the rest is computed from them.

export type Pt = [number, number];

export const WIDTH = 460;
export const HEIGHT = 230;
/** From left to right. Heights are pixels, so a smaller y is higher up. */
export const POINTS: Pt[] = [
  [9, 150], [28, 48], [55, 93], [71, 140], [78, 36], [108, 211], [126, 138], [135, 23], [135, 81], [181, 83],
  [184, 216], [190, 136], [217, 9], [220, 60], [226, 169], [242, 109], [255, 168], [265, 216], [276, 56], [290, 123],
  [351, 32], [355, 140], [363, 188], [376, 90], [399, 216], [413, 61], [417, 131], [441, 176], [443, 28], [448, 92],
];

const gap = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

function closest(points: Pt[]): [Pt, Pt] {
  let best: [Pt, Pt] = [points[0], points[1]];
  points.forEach((a, i) => points.slice(i + 1).forEach((b) => gap(a, b) < gap(...best) && (best = [a, b])));
  return best;
}

const mid = POINTS.length / 2;
/** Halfway between the two middle points. */
export const LINE = (POINTS[mid - 1][0] + POINTS[mid][0]) / 2;
export const PAIR: [Pt, Pt] = [closest(POINTS.slice(0, mid)), closest(POINTS.slice(mid))].sort((a, b) => gap(...a) - gap(...b))[0];
export const DELTA = gap(...PAIR);
export const inStrip = ([x]: Pt): boolean => Math.abs(x - LINE) < DELTA;
/** The point whose box is drawn, and the points in that box. */
export const P: Pt = POINTS[14];
export const inBox = (q: Pt): boolean => q !== P && inStrip(q) && q[1] <= P[1] && P[1] - q[1] < DELTA;
