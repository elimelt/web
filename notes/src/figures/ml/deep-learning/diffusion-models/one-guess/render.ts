// Markup for the one-guess figure: the data shaded by how likely each point is
// to be the origin of the noisy point, and their weighted average.
import { EIGHT } from "../data.ts";
import { average, shares, step } from "../model.ts";

const SIZE = 400;
/** The plane shown runs from -LIM to LIM both ways. */
export const LIM = 3;
export const px = (v: number): number => ((v + LIM) / (2 * LIM)) * SIZE;
export const LOW = 0.05;
export const HIGH = 8;

export interface State {
  x: number;
  y: number;
  sigma: number;
  /** Where earlier steps stood, oldest first. */
  trail: [number, number][];
}
export const START: State = { x: 2.4, y: 1.7, sigma: 3, trail: [] };

export const toSlider = (sigma: number): number => Math.log2(sigma);
export const sigmaText = (s: number): string => (s >= 1 ? s.toFixed(1) : s.toFixed(2));

const guess = average(EIGHT);
export const guessAt = (s: State): [number, number] => {
  const g = guess(Float64Array.of(s.x, s.y), s.sigma);
  return [g[0], g[1]];
};

/** Half of the way to the guess, half of the noise. */
export function half(s: State): State {
  const next = step(Float64Array.of(s.x, s.y), Float64Array.from(guessAt(s)), 2, 1);
  return { x: next[0], y: next[1], sigma: s.sigma / 2, trail: [...s.trail, [s.x, s.y]] };
}
export const finished = (s: State): boolean => s.sigma / 2 < LOW;

/** How many of the points it takes to hold nine tenths of the weight. */
export function candidates(s: State): number {
  const w = shares(s.x, s.y, s.sigma, EIGHT).sort().reverse();
  let sum = 0;
  let n = 0;
  while (sum < 0.9) sum += w[n++];
  return n;
}
export const candidatesText = (s: State): string => {
  const n = candidates(s);
  return `${n} of the 200 points ${n === 1 ? "holds" : "hold"} nine tenths of the weight.`;
};

const f = (v: number): string => v.toFixed(1);

export function inner(s: State): string {
  const w = shares(s.x, s.y, s.sigma, EIGHT);
  const top = Math.max(...w);
  const [gx, gy] = guessAt(s).map((v, i) => px(i ? -v : v));
  const [x, y] = [px(s.x), px(-s.y)];
  const dots = [...w].map((v, i) => `<circle cx="${f(px(EIGHT[2 * i]))}" cy="${f(px(-EIGHT[2 * i + 1]))}" r="${f(2.4 + 1.2 * (v / top))}" fill-opacity="${(0.14 + 0.86 * (v / top)).toFixed(2)}"/>`).join("");
  const path = [...s.trail, [s.x, s.y]].map(([a, b]) => `${f(px(a))} ${f(px(-b))}`);
  const trail = s.trail.length ? `<path class="dg-trail" d="M${path.join("L")}"/>${s.trail.map(([a, b]) => `<circle class="dg-past" cx="${f(px(a))}" cy="${f(px(-b))}" r="3"/>`).join("")}` : "";
  // Labels stay on the side away from the other mark, and inside the plane.
  const right = x >= gx;
  const side = (cx: number, toRight: boolean) => (toRight ? cx < SIZE - 90 : cx < 90);
  const label = (cx: number, cy: number, toRight: boolean, text: string, cls: string) => {
    const r = side(cx, toRight);
    return `<text class="dg-label ${cls}" x="${f(cx + (r ? 12 : -12))}" y="${f(Math.min(SIZE - 6, Math.max(14, cy + 4)))}" text-anchor="${r ? "start" : "end"}">${text}</text>`;
  };
  // A trail comes in from the side, so then the label goes underneath.
  const near = Math.abs(y - gy) < 16 && side(x, right) === side(gx, !right);
  const noisyLabel = s.trail.length
    ? `<text class="dg-label dg-t-noisy" x="${f(x)}" y="${f(y + (y > SIZE - 40 ? -14 : 24))}" text-anchor="middle">noisy point</text>`
    : label(x, near ? gy - 18 : y, right, "noisy point", "dg-t-noisy");
  return `<g class="dg-data">${dots}</g>
<circle class="dg-ring" cx="${f(x)}" cy="${f(y)}" r="${f((s.sigma / (2 * LIM)) * SIZE)}"/>
<path class="dg-line" d="M${f(x)} ${f(y)}L${f(gx)} ${f(gy)}"/>${trail}
<circle class="dg-noisy" cx="${f(x)}" cy="${f(y)}" r="8"/>
<path class="dg-guess" d="M${f(gx)} ${f(gy - 6.5)}l6.5 6.5l-6.5 6.5l-6.5 -6.5z"/>
${noisyLabel}${label(gx, gy, !right, "best guess", "dg-t-guess")}`;
}

export const place = (s: State): string => `noisy point at ${s.x.toFixed(1)}, ${s.y.toFixed(1)}; best guess at ${guessAt(s).map((v) => v.toFixed(1)).join(", ")}`;

export function render(s = START): string {
  return `<svg viewBox="0 0 ${SIZE} ${SIZE}" data-part="plane" role="application" aria-roledescription="plane" aria-label="Move the noisy point with the arrow keys. ${place(s)}">${inner(s)}</svg>
<div class="dg-side">
<label class="dg-noise"><span>Noise <i>σ</i> <output name="sigma">${sigmaText(s.sigma)}</output></span><input type="range" name="noise" min="${toSlider(LOW).toFixed(3)}" max="${toSlider(HIGH)}" step="0.01" value="${toSlider(s.sigma).toFixed(2)}" aria-label="Noise" aria-valuetext="${sigmaText(s.sigma)}" disabled></label>
<p class="dg-key">The dashed ring has radius <i>σ</i>. The likelier a clean point is to be the origin, the more it stands out.</p>
<p class="dg-key" data-part="count" aria-live="polite">${candidatesText(s)}</p>
<p class="dg-buttons"><button type="button" name="step" disabled>Take a step</button> <button type="button" name="again" disabled hidden>Start again</button></p>
<p class="dg-key">A step goes half of the way to the guess and halves the noise.</p>
</div>`;
}
