// Markup for the equal-loss figure: tokens needed against size, and under it, on the same sizes, the bill.
// It is drawn twice, once for a wide column and once for a phone, and the style sheet shows one.

import { FAR, GOALS, VOLUMES, about, amount, bill, cheapest, goal, loss, tokensFor, wall } from "./model.ts";

export interface State {
  of: string;
  n: number;
  served: number;
}

export const START: State = { of: "llama", n: 7e9, served: 1e12 };
export const STEPS = 400;
export const N = [1e9, 4e11];
const D = [5e10, 3e13];
const TOP = 4;
/** Room at the right for half the handle. */
export const EDGE = 9;

const span = (x: number, [a, b]: number[]) => Math.log(x / a) / Math.log(b / a);
export const toStep = (n: number): number => Math.round(span(n, N) * STEPS);
export const toSize = (step: number): number => N[0] * (N[1] / N[0]) ** (step / STEPS);

const f = (x: number): string => x.toFixed(1);
const path = (points: number[][]): string => points.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");

/** Where the curve leaves the top of the chart. The handle stops there. */
export function least(s: State): number {
  const l = loss(goal(s.of).n, goal(s.of).d);
  let lo = wall(l);
  let hi = goal(s.of).n;
  for (let i = 0; i < 40; i++) {
    const mid = Math.sqrt(lo * hi);
    if (tokensFor(mid, l) > D[1]) lo = mid;
    else hi = mid;
  }
  return hi;
}

export interface Shape {
  w: number;
  tokens: number;
  gap: number;
  bill: number;
  left: number;
}
export const SHAPES: Record<string, Shape> = {
  wide: { w: 656, tokens: 225, gap: 34, bill: 165, left: 44 },
  phone: { w: 350, tokens: 205, gap: 36, bill: 165, left: 36 },
};

/** A label with a rim of the paper's colour behind it, for where it crosses a line. */
const named = (kind: string, x: number, y: number, anchor: string, words: string): string =>
  ["el-rim", `el-${kind}-name`].map((c) => `<text class="${c}" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${words}</text>`).join("");

export function chart(s: State, g: Shape): string {
  const own = goal(s.of);
  const l = loss(own.n, own.d);
  const best = cheapest(l, s.served);
  const x = (n: number) => g.left + span(n, N) * (g.w - g.left - EDGE);
  const y = (d: number) => 6 + g.tokens - span(d, D) * g.tokens;
  const base = 6 + g.tokens + g.gap + g.bill;
  const c = (v: number) => base - (v / TOP) * g.bill;
  const small = g.w < 500;
  const right = x(N[1]);
  const sizes = Array.from({ length: 161 }, (_, i) => wall(l) * 1.0005 * (N[1] / (wall(l) * 1.0005)) ** ((i / 160) ** 1.6));

  const curve = sizes.map((n) => [n, tokensFor(n, l)]).filter(([, d]) => d < D[1] * 1.6);
  const seen = curve.findIndex(([n, d]) => d / n <= FAR);
  const draw = (part: number[][]) => path(part.map(([n, d]) => [x(n), y(d)]));
  // Only sizes whose bill fits the chart are filled; the rest is labelled, so that a cut top can't pass for a plateau.
  const fits = Array.from({ length: 241 }, (_, i) => wall(l) * 1.0005 * (N[1] / (wall(l) * 1.0005)) ** (i / 240)).map((n) => bill(n, l, s.served)).filter((b) => b.total <= best.total * TOP);
  const bills = fits;
  const zero = [`L${f(x(bills.at(-1)!.n))} ${f(base)}`, `L${f(x(bills[0].n))} ${f(base)}Z`].join("");
  // Serving stands on the axis, because it is the straight one; training is stacked on it.
  const serve = bills.map((b) => [x(b.n), c(b.serve / best.total)]);
  const total = bills.map((b) => [x(b.n), c(b.total / best.total)]);
  const here = bill(s.n, l, s.served);
  const times = here.total / best.total;
  const xb = x(best.n);
  const xh = x(s.n);

  const dTicks = [1e11, 1e12, 1e13].map((d) => `<path class="el-grid" d="M${g.left} ${f(y(d))}H${f(right)}"/><text class="el-tick" x="${g.left - 6}" y="${f(y(d) + 4)}" text-anchor="end">${amount(d)}</text>`).join("");
  const cTicks = [1, 2, 3, 4].map((v) => `<path class="el-grid${v === 1 ? " el-one" : ""}" d="M${g.left} ${f(c(v))}H${f(right)}"/><text class="el-tick" x="${g.left - 6}" y="${f(c(v) + 4)}" text-anchor="end">${v}×</text>`).join("");
  const nTicks = (small ? [1e9, 1e10, 1e11] : [1e9, 3e9, 1e10, 3e10, 1e11, 3e11]).map((n) => `<text class="el-tick" x="${f(x(n))}" y="${f(base + 17)}" text-anchor="middle">${amount(n)}</text>`).join("");

  const dots = GOALS.filter((o) => o.id !== own.id)
    .map((o) => `<circle class="el-other" cx="${f(x(o.n))}" cy="${f(y(o.d))}" r="3.5"/><text class="el-other-name" x="${f(x(o.n) + (o.n > 2e11 ? 6 : 0))}" y="${f(y(o.d) + (o.n > 2e11 ? 18 : -9))}" text-anchor="${o.n > 2e11 ? "end" : "middle"}">${o.name}</text>`)
    .join("");
  const wallX = x(wall(l));
  // As many lines as fit the narrowest gap, set against the curve's own wall.
  const words = wallX - g.left > 60 ? ["by this fit,", "no number", "of tokens", "is enough"] : ["by this", "fit,", "never"];
  const over = [[wallX, x(fits[0].n)], [x(fits.at(-1)!.n), right]]
    .filter(([a, b]) => b - a > 42)
    .map(([a, b]) => `<text class="el-tick" x="${f((a + b) / 2)}" y="${f(c(TOP) + 16)}" text-anchor="middle">over ${TOP}×</text>`)
    .join("");
  // Beside the dashed part, where the curve is at 6 trillion tokens.
  const far = curve.find(([, d]) => d < 6e12)!;
  const never = words.map((t, i) => `<text class="el-never-name" x="${f(wallX - 6)}" y="${f(y(3e11) - (words.length - 1) * 7 + 4 + i * 14)}" text-anchor="end">${t}</text>`).join("");
  const edge = own.n > 2e11;
  const top = 6 + g.tokens + g.gap - 12;
  return `<svg viewBox="0 0 ${g.w} ${f(base + 24)}" class="el-${small ? "phone" : "wide"}" aria-hidden="true">
<clipPath id="el-clip-${g.w}"><rect x="${g.left}" y="0" width="${f(right - g.left)}" height="${f(6 + g.tokens)}"/></clipPath>
${dTicks}<rect class="el-never" x="${g.left}" y="6" width="${f(wallX - g.left)}" height="${f(base - 6)}"/>${never}
<g clip-path="url(#el-clip-${g.w})"><path class="el-curve el-far" d="${draw(curve.slice(0, seen + 1))}"/><path class="el-curve" d="${draw(curve.slice(seen))}"/></g><text class="el-tick" x="${f(x(far[0]) + 9)}" y="${f(y(far[1]))}">dashed: past the fitted runs</text>
${dots}<circle class="el-own" cx="${f(x(own.n))}" cy="${f(y(own.d))}" r="3.5"/>${named("own", x(own.n) + (edge ? 8 : 9), y(own.d) - (edge ? 12 : 7), edge ? "end" : "start", own.name)}
<text class="el-title" x="${f(right)}" y="18" text-anchor="end">Training tokens it takes</text>
<path class="el-train" d="${path(total)}${zero}"/><path class="el-serve" d="${path(serve)}${zero}"/>${over}
${cTicks}<text class="el-title" x="${f(right)}" y="${f(top)}" text-anchor="end">Compute, against the cheapest size</text>
<path class="el-best" d="M${f(xb)} ${f(c(1) - 3)}l-4.5 -8h9z"/><path class="el-axis" d="M${g.left} ${f(base)}H${f(right)}"/>${nTicks}
<g class="el-hand"><path d="M${f(xh)} ${f(y(here.d))}V${f(base)}"/><circle cx="${f(xh)}" cy="${f(y(here.d))}" r="7"/>${times <= TOP ? `<circle cx="${f(xh)}" cy="${f(c(times))}" r="4"/>` : ""}</g>
${named("best", xb, c(1) - 17, "middle", `cheapest, ${about(best.n)}`)}
</svg>`;
}

const power = (v: number): string => {
  if (v === 0) return "0";
  const e = Math.floor(Math.log10(v) + 1e-9);
  const up = [...String(e)].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)]).join("");
  return `${(v / 10 ** e).toFixed(1)} × 10${up}`;
};

export function reading(s: State): string {
  const own = goal(s.of);
  const l = loss(own.n, own.d);
  const b = bill(s.n, l, s.served);
  const best = cheapest(l, s.served);
  const times = b.total / best.total;
  const verdict = times < 1.005 ? "the least any size needs" : `${times < 9.95 ? times.toFixed(times < 1.095 ? 2 : 1) : Math.round(times)} times the least`;
  return `<b>${about(s.n)}</b> parameters need <b>${about(b.d)}</b> tokens. FLOPs to <span class="el-k-train">train</span> ${power(b.train)}, to <span class="el-k-serve">serve</span> ${power(b.serve)}: ${verdict}.`;
}

export const volume = (v: number): string => (v ? `${amount(v)} tokens` : "nothing");

export function render(): string {
  const s = START;
  return `<fieldset class="el-goals" disabled><legend>Reach the loss of</legend>${GOALS.map((g) => `<label><input type="radio" name="of" value="${g.id}"${g.id === s.of ? " checked" : ""}>${g.name}</label>`).join("")}</fieldset>
<div class="el-chart" data-part="chart">${Object.values(SHAPES).map((g) => chart(s, g)).join("")}</div>
<p class="el-x">Parameters</p>
<p class="el-reading" data-part="reading">${reading(s)}</p>
<div class="el-sliders"><label><span>Size <output name="n-out">${about(s.n)}</output></span><input type="range" name="n" min="0" max="${STEPS}" value="${toStep(s.n)}" aria-label="Parameters" aria-valuetext="${about(s.n)}" disabled></label>
<label><span>Served over its life <output name="served-out">${volume(s.served)}</output></span><input type="range" name="served" min="0" max="${VOLUMES.length - 1}" value="${VOLUMES.indexOf(s.served)}" aria-label="Tokens served over its life" aria-valuetext="${volume(s.served)}" disabled></label></div>`;
}
