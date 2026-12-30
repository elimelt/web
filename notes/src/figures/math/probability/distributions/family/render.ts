// Which distribution turns into which, and how. checks.py tests every arrow, and the test beside this file
// looks for each in what it printed.

export interface Node { id: string; name: string; x: number; y: number; w: number; steps?: boolean }
export interface Arrow {
  from: string;
  to: string;
  how: string[];
  /** True in the limit only. */
  limit?: boolean;
  /** Where the arrow starts and ends, and the label's place and side. */
  line: [number, number, number, number];
  at: [number, number, "start" | "middle" | "end"];
}

const L = 53;
const M = 185;
const R = 317;
const ROW = [18, 108, 198, 288, 378, 468];
const H = 13;

export const NODES: Node[] = [
  { id: "uniform-on-a-range", name: "Uniform", x: M, y: ROW[0], w: 100 },
  { id: "hypergeometric", name: "Hypergeometric", x: L, y: ROW[1], w: 100, steps: true },
  { id: "bernoulli", name: "Bernoulli", x: M, y: ROW[1], w: 100, steps: true },
  { id: "pareto", name: "Pareto", x: 290, y: ROW[1], w: 50 },
  { id: "laplace", name: "Laplace", x: 345, y: ROW[1], w: 50 },
  { id: "binomial", name: "Binomial", x: L, y: ROW[2], w: 100, steps: true },
  { id: "geometric", name: "Geometric", x: M, y: ROW[2], w: 100, steps: true },
  { id: "exponential", name: "Exponential", x: R, y: ROW[2], w: 100 },
  { id: "poisson", name: "Poisson", x: L, y: ROW[3], w: 100, steps: true },
  { id: "negative-binomial", name: "Neg. binomial", x: M, y: ROW[3], w: 100, steps: true },
  { id: "gamma", name: "Gamma", x: R, y: ROW[3], w: 100 },
  { id: "lognormal", name: "Lognormal", x: L, y: ROW[4], w: 100 },
  { id: "normal", name: "Normal", x: M, y: ROW[4], w: 100 },
  { id: "beta", name: "Beta", x: 345, y: ROW[4], w: 50 },
  { id: "cauchy", name: "Cauchy", x: L, y: ROW[5], w: 100 },
  { id: "student-t", name: "Student t", x: M, y: ROW[5], w: 100 },
  { id: "chi-square", name: "Chi-square", x: R, y: ROW[5], w: 100 },
];

const v = <T>(s: T) => `<tspan font-style="italic">${s}</tspan>`;
const down = (x: number, row: number, x2 = x): [number, number, number, number] => [x, ROW[row] + H, x2, ROW[row + 1] - H];

export const ARROWS: Arrow[] = [
  { from: "uniform-on-a-range", to: "bernoulli", how: [`1 if ${v("U")} &lt; ${v("p")}`], line: down(M - 14, 0), at: [M - 20, 66, "end"] },
  { from: "uniform-on-a-range", to: "exponential", how: [`−ln ${v("U")}`], line: [M + 40, ROW[0] + H, 272, ROW[2] - H], at: [246, 62, "start"] },
  { from: "hypergeometric", to: "binomial", how: [`${v("N")} large`, `against ${v("n")}`], limit: true, line: down(L - 24, 1), at: [L - 18, 150, "start"] },
  { from: "bernoulli", to: "binomial", how: [`sum of ${v("n")}`], line: [M - 24, ROW[1] + H, L + 34, ROW[2] - H], at: [M - 55, 138, "end"] },
  { from: "bernoulli", to: "geometric", how: ["tries until", "the first 1"], line: down(M, 1), at: [M + 6, 150, "start"] },
  { from: "exponential", to: "pareto", how: [`${v("m")} ${v("e")}<tspan dy="-4" font-size="9" font-style="italic">X</tspan>`], line: [298, ROW[2] - H, 290, ROW[1] + H], at: [289, 145, "end"] },
  { from: "exponential", to: "laplace", how: [`${v("X")} − ${v("Y")}`], line: [337, ROW[2] - H, 345, ROW[1] + H], at: [336, 145, "end"] },
  { from: "geometric", to: "exponential", how: [`${v("p")} → 0`], limit: true, line: [M + 50, ROW[2], R - 50, ROW[2]], at: [251, ROW[2] - 6, "middle"] },
  { from: "binomial", to: "poisson", how: [`${v("p")} → 0,`, `${v("np")} = μ`], limit: true, line: down(L - 24, 2), at: [L - 18, 240, "start"] },
  { from: "binomial", to: "normal", how: [`${v("np")}(1−${v("p")})`, "large"], limit: true, line: [L + 42, ROW[2] + H, 150, ROW[4] - H], at: [111, 234, "start"] },
  { from: "geometric", to: "negative-binomial", how: [`sum of ${v("r")}`], line: down(M + 8, 2), at: [M + 14, 247, "start"] },
  { from: "exponential", to: "gamma", how: [`sum of ${v("k")}`], line: down(R, 2), at: [R + 6, 247, "start"] },
  { from: "negative-binomial", to: "gamma", how: [`${v("p")} → 0`], limit: true, line: [M + 50, ROW[3], R - 50, ROW[3]], at: [251, ROW[3] - 6, "middle"] },
  { from: "poisson", to: "normal", how: ["μ large"], limit: true, line: [L + 20, ROW[3] + H, 136, ROW[4] - 6], at: [L + 26, 343, "end"] },
  { from: "gamma", to: "normal", how: [`${v("k")} large`], limit: true, line: [R - 40, ROW[3] + H, M + 40, ROW[4] - H], at: [238, 328, "end"] },
  { from: "gamma", to: "beta", how: [`${v("G")}/(${v("G")}+${v("H")})`], line: [345, ROW[3] + H, 345, ROW[4] - H], at: [340, 337, "end"] },
  { from: "gamma", to: "chi-square", how: [`${v("k")} = ${v("v")}/2,`, "λ = 1/2"], line: [280, ROW[3] + H, 280, ROW[5] - H], at: [286, 416, "start"] },
  { from: "normal", to: "lognormal", how: [`${v("e")}<tspan dy="-4" font-size="9" font-style="italic">X</tspan>`], line: [M - 50, ROW[4], L + 50, ROW[4]], at: [119, ROW[4] - 6, "middle"] },
  { from: "normal", to: "chi-square", how: ["sum of", `${v("v")} squares`], line: [M + 34, ROW[4] + H, 272, ROW[5] - H], at: [M + 30, 432, "end"] },
  { from: "normal", to: "student-t", how: [], line: down(M - 30, 4), at: [0, 0, "start"] },
  { from: "chi-square", to: "student-t", how: [`${v("Z")} / √(${v("C")}/${v("v")})`], line: [R - 50, ROW[5], M + 50, ROW[5]], at: [251, ROW[5] + 27, "middle"] },
  { from: "student-t", to: "cauchy", how: [`${v("v")} = 1`], line: [M - 50, ROW[5], L + 50, ROW[5]], at: [119, ROW[5] - 6, "middle"] },
];

function head([x1, y1, x2, y2]: Arrow["line"]): string {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const p = (turn: number) => `${(x2 - 7 * Math.cos(a + turn)).toFixed(1)} ${(y2 - 7 * Math.sin(a + turn)).toFixed(1)}`;
  return `M${p(0.42)}L${x2} ${y2}L${p(-0.42)}Z`;
}

export function render(): string {
  const arrows = ARROWS.map((a) => {
    const [x1, y1, x2, y2] = a.line;
    const words = a.how.filter(Boolean).map((h, i) => `<text class="fm-how fm-${a.at[2]}" x="${a.at[0]}" y="${a.at[1] + i * 13}">${h}</text>`).join("");
    return `<g${a.limit ? ' class="fm-limit"' : ""}><path class="fm-line" d="M${x1} ${y1}L${x2} ${y2}"/><path class="fm-head" d="${head(a.line)}"/>${words}</g>`;
  }).join("");
  const nodes = NODES.map(
    (n) =>
      `<a href="#${n.id}"${n.steps ? ' class="fm-steps"' : ""}><rect x="${n.x - n.w / 2}" y="${n.y - H}" width="${n.w}" height="${2 * H}" rx="${n.steps ? 0 : 13}"/><text x="${n.x}" y="${n.y + 4}">${n.name}</text></a>`,
  ).join("");
  return `<svg viewBox="0 0 372 500" role="group" aria-label="Map of ${NODES.length} distributions, with an arrow from each to those it turns into">${arrows}${nodes}</svg>
<ul class="fm-key"><li><span class="fm-box fm-steps"></span>whole numbers</li><li><span class="fm-box"></span>any number</li><li><svg viewBox="0 0 26 8" aria-hidden="true"><path class="fm-line" d="M0 4H26"/></svg>exact</li><li class="fm-limit"><svg viewBox="0 0 26 8" aria-hidden="true"><path class="fm-line" d="M0 4H26"/></svg>in the limit</li></ul>`;
}
