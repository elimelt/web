// Two sources of error as arrows. Lengths are standard deviations in ms, the
// cosine of the angle is their correlation. Y always has length 4.

export const Y = 4;
export const RUNS = 150;
/** The longest X can be made, which is also how far the drawing reaches. */
export const LONGEST = 5;

export interface State { angle: number; x: number }

export const correlation = ({ angle }: State): number => (angle === 90 ? 0 : Math.cos((angle * Math.PI) / 180));
export const tip = (s: State): [number, number] => [Y * correlation(s), Y * Math.sin((s.angle * Math.PI) / 180)];
/** Standard deviation of Y + kX: the third side of a triangle. */
export const side = (s: State, k: number): number => Math.sqrt(Math.max(0, Y * Y + k * k * s.x * s.x + 2 * k * s.x * Y * correlation(s)));
/** Y - X stands at a right angle to X, as nearly as the slider can set it. */
export const square = (s: State): boolean => s.x > 0 && Math.abs(s.x - Y * correlation(s)) < 0.05;

export function clamp(s: State): State {
  const within = (v: number, most: number) => Math.min(most, Math.max(0, Number.isFinite(v) ? v : 0));
  return { angle: Math.round(within(s.angle, 180)), x: Math.round(within(s.x, LONGEST) * 10) / 10 };
}

/** Small seeded generator (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, k) => s + v * b[k], 0);
const standard = (a: number[]) => {
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  const c = a.map((v) => v - mean);
  const length = Math.sqrt(dot(c, c) / c.length);
  return c.map((v) => v / length);
};

/**
 * Two columns of 150 numbers with mean 0, standard deviation 1 and correlation 0,
 * exactly. The runs stand for all there are, equally likely, and not for a sample,
 * so they have the lengths and the angle of the arrows.
 */
const [U, V] = (() => {
  const next = random(61);
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const u = standard(Array.from({ length: RUNS }, normal));
  const v = standard(Array.from({ length: RUNS }, normal));
  const shared = dot(u, v) / RUNS;
  return [u, standard(v.map((w, k) => w - shared * u[k]))];
})();

export function runs(s: State): { x: number[]; y: number[] } {
  const [along, across] = tip(s);
  return { x: U.map((u) => s.x * u), y: U.map((u, k) => along * u + across * V[k]) };
}
