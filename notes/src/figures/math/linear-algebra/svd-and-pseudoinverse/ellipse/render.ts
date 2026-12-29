// The unit circle and what the shear [1 1; 0 1] makes of it, on one scale: the one pair of
// perpendicular directions that stays perpendicular, and an ordinary pair that doesn't.

export type Vec = [number, number];
export const SHEAR = [[1, 1], [0, 1]];
export const apply = ([x, y]: Vec, A = SHEAR): Vec => [A[0][0] * x + A[0][1] * y, A[1][0] * x + A[1][1] * y];

/** Singular pairs of a 2 x 2 matrix from the direction it stretches most. */
export function pairs(A = SHEAR): { v: Vec; u: Vec; s: number }[] {
  const [[a, b], [c, d]] = A;
  const t = Math.atan2(2 * (a * b + c * d), a * a + c * c - b * b - d * d) / 2;
  return [t, t + Math.PI / 2].map((angle) => {
    const v: Vec = [Math.cos(angle), Math.sin(angle)];
    const to = apply(v, A);
    const s = Math.hypot(...to);
    return { v, u: [to[0] / s, to[1] / s], s };
  });
}

const UNIT = 92;
const p = ([x, y]: Vec, k = UNIT): string => `${(x * k).toFixed(1)} ${(-y * k).toFixed(1)}`;

function arrow(to: Vec, cls: string): string {
  const long = Math.hypot(...to);
  const [x, y] = [to[0] / long, to[1] / long];
  const back = (side: number): Vec => [to[0] - 0.1 * x + side * 0.045 * y, to[1] - 0.1 * y - side * 0.045 * x];
  return `<path class="${cls}" d="M0 0L${p(to)}"/><path class="${cls} se-head" d="M${p(back(1))}L${p(to)}L${p(back(-1))}"/>`;
}
const label = (at: Vec, text: string, cls = "", anchor = "middle"): string => {
  const [x, y] = p(at).split(" ");
  return `<text class="${cls}" x="${x}" y="${y}" dy=".35em" text-anchor="${anchor}">${text}</text>`;
};
const curve = (A: number[][]): string =>
  `M${Array.from({ length: 121 }, (_, i) => p(apply([Math.cos((i * Math.PI) / 60), Math.sin((i * Math.PI) / 60)], A))).join("L")}Z`;

export function render(): string {
  const [one, two] = pairs();
  const plain: Vec[] = [[1, 0], [0, 1]];
  const times = (v: Vec, k: number): Vec => [v[0] * k, v[1] * k];
  const before = `<path class="se-shape" d="${curve([[1, 0], [0, 1]])}"/>${plain.map((v) => arrow(v, "se-plain")).join("")}
${arrow(one.v, "se-one")}${arrow(two.v, "se-two")}${label(times(one.v, 1.17), "v₁")}${label(times(two.v, 1.17), "v₂")}${label([0.58, -0.17], "(1, 0)", "se-quiet")}${label([0, 1.2], "(0, 1)", "se-quiet")}`;
  const after = `<path class="se-shape" d="${curve(SHEAR)}"/>${plain.map((v) => arrow(apply(v), "se-plain")).join("")}
${arrow(apply(one.v), "se-one")}${arrow(apply(two.v), "se-two")}${label([1.47, 0.95], `${one.s.toFixed(2)} u₁`, "", "start")}${label([-0.36, 0.7], `${two.s.toFixed(2)} u₂`, "", "end")}${label([1.3, -0.14], "(1, 0)", "se-quiet")}${label([0.95, 1.2], "(1, 1)", "se-quiet")}`;
  return `<div><svg viewBox="-125 -125 250 232" role="img" aria-label="A unit circle with two perpendicular arrows, v1 and v2, and in grey the two axes">${before}</svg><p>before</p></div>
<div><svg viewBox="-138 -125 356 232" role="img" aria-label="The circle has become an ellipse. v1 and v2 are now its long and short half axes, still perpendicular; the grey pair is 45 degrees apart">${after}</svg><p>after the shear</p></div>`;
}
