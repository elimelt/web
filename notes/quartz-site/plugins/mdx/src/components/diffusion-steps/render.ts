// Markup for the diffusion figures, in two modes.
//
//   mode="forward"  static. The closed-form noising q(x_t | x_0) of real data
//                   points at six timesteps, one row per schedule (linear and
//                   cosine), every panel from the same noise draw, above the
//                   two alpha-bar curves. Computed at build time; no script.
//   mode="reverse"  a grid of samplers (DDIM, DDPM with sigma^2 = beta-tilde,
//                   DDPM with sigma^2 = beta) by step count (1, 3, 10, 100,
//                   1,000), all from the same starting noise, beside a large
//                   plot of the selected run. Choosing a cell plays that run's
//                   trajectory, with the network's x0 estimates if shown, and
//                   its timeline scrubs it. The build runs the trained network
//                   for every cell up to 100 steps; the browser reruns the
//                   selected run to play it, and runs the 1,000-step cells
//                   only when they are selected.

import { esc, num } from "../../shared/format";
import { gaussians, linearAlphaBars, cosineAlphaBars, noised, sampler, T, timesteps, type Eta, type Net } from "./model";

export interface Props {
  mode?: string;
  data?: string;
  sampler?: string;
  steps?: number;
  show?: string;
  seed?: number;
  src?: string;
  caption?: string;
}

export type SamplerName = "ddim" | "ddpm" | "ddpm-beta";
export const SAMPLERS: SamplerName[] = ["ddim", "ddpm", "ddpm-beta"];
export const STEPS = [1, 3, 10, 100, 1000];
/** Step counts the build runs; the rest run in the browser when selected. */
export const BUILD_MAX = 100;
export const N_REVERSE = 300;
export const N_FORWARD = 600;
export const FORWARD_TS = [0, 100, 300, 500, 700, 1000];

export const SAMPLER_NAMES: Record<SamplerName, string> = {
  ddim: "DDIM, η = 0",
  ddpm: "DDPM, σ² = β̃ (η = 1)",
  "ddpm-beta": "DDPM, σ² = β",
};
const SAMPLER_SHORT: Record<SamplerName, string> = { ddim: "DDIM", ddpm: "σ² = β̃", "ddpm-beta": "σ² = β" };
const DATA_NAMES: Record<string, string> = { moons: "two moons", eight: "eight Gaussians", spiral: "spiral" };

export const etaOf = (s: SamplerName): Eta => (s === "ddim" ? 0 : s === "ddpm-beta" ? "beta" : 1);
/** Fresh noise for step i of a run, the same for every sampler and step count. */
export const noiseFor = (seed: number) => (step: number, count: number) => gaussians(count, (seed * 7919 + step + 1) | 0);
const fmt = (k: number) => k.toLocaleString("en-US");
const stepsLabel = (k: number) => `${fmt(k)} step${k === 1 ? "" : "s"}`;

// ---------------------------------------------------------------------------
// Points as dots: one path of zero-length round-capped segments, far smaller
// than one circle per point. The plot shows [-LIM, LIM]^2 in data units.

export const LIM = 3.2;
export function dotPath(xy: ArrayLike<number>, size: number, digits: number): string {
  const s = (v: number) => (Math.max(-0.02, Math.min(1.02, (v + LIM) / (2 * LIM))) * size).toFixed(digits);
  const parts: string[] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) parts.push(`M${s(xy[i])} ${s(-xy[i + 1])}h0`);
  return parts.join("");
}
const flat = (points: number[][]): number[] => points.flatMap((p) => [p[0], p[1]]);

// ---------------------------------------------------------------------------
// Forward mode.

const alphaBar = (ab: Float64Array, t: number) => (t === 0 ? 1 : ab[t - 1]);
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
/** alpha-bar to two significant figures, in scientific notation below 0.001. */
export function abLabel(a: number): string {
  if (a >= 0.01) return num(a, 3);
  if (a >= 0.001) return a.toPrecision(2);
  const [m, e] = a.toExponential(1).split("e");
  return `${m} × 10⁻${[...e.replace("-", "")].map((d) => SUP[d]).join("")}`;
}

function abCurves(lin: Float64Array, cos: Float64Array): string {
  // Margins leave room for the phone's 22px tick labels (style.scss).
  const Wc = 600;
  const Hc = 130;
  const L = 48;
  const R = 26;
  const top = 10;
  const bottom = 30;
  const x = (t: number) => L + (t / T) * (Wc - L - R);
  const y = (a: number) => top + (1 - a) * (Hc - top - bottom);
  const curve = (ab: Float64Array) => {
    let d = `M${x(0)} ${y(1)}`;
    for (let t = 10; t <= T; t += 10) d += `L${x(t).toFixed(1)} ${y(alphaBar(ab, t)).toFixed(1)}`;
    return d;
  };
  const parts = [
    `<path class="dfs-axis" d="M${L} ${top}V${Hc - bottom}H${Wc - R}"/>`,
    `<path class="dfs-half" d="M${L} ${y(0.5)}H${Wc - R}"/>`,
    `<text class="dfs-tick" x="${L - 5}" y="${y(1) + 4}" text-anchor="end">1</text>`,
    `<text class="dfs-tick" x="${L - 5}" y="${y(0.5) + 4}" text-anchor="end">0.5</text>`,
    `<text class="dfs-tick" x="${L - 5}" y="${y(0) + 4}" text-anchor="end">0</text>`,
  ];
  for (const t of FORWARD_TS) {
    parts.push(`<path class="dfs-mark" d="M${x(t)} ${top}V${Hc - bottom}"/>`);
    parts.push(`<text class="dfs-tick" x="${x(t)}" y="${Hc - 6}" text-anchor="middle">${t}</text>`);
  }
  parts.push(`<path class="dfs-curve dfs-lin" d="${curve(lin)}"/>`, `<path class="dfs-curve dfs-cos" d="${curve(cos)}"/>`);
  // Below and left of the falling linear curve, where neither curve passes.
  parts.push(`<text class="dfs-cl dfs-lin" x="${x(200) - 6}" y="${y(alphaBar(lin, 200)) + 20}" text-anchor="end">linear</text>`);
  parts.push(`<text class="dfs-cl dfs-cos" x="${x(560)}" y="${y(alphaBar(cos, 560)) - 6}">cosine</text>`);
  const aria = "ᾱ against t for both schedules; the linear schedule crosses 0.5 at t = 260 and the cosine schedule at t = 497.";
  return `<svg class="dfs-ab" viewBox="0 0 ${Wc} ${Hc}" role="img" aria-label="${aria}">${parts.join("")}</svg>`;
}

function forward(props: Props, pointsByData: Record<string, number[][]>): string {
  const data = props.data && props.data in DATA_NAMES ? props.data : "moons";
  const seed = typeof props.seed === "number" ? props.seed : 1;
  const points = pointsByData[data].slice(0, N_FORWARD);
  const eps = gaussians(2 * points.length, seed);
  const lin = linearAlphaBars();
  const cos = cosineAlphaBars();
  const rows = (["linear", "cosine"] as const).map((name) => {
    const ab = name === "linear" ? lin : cos;
    const panels = FORWARD_TS.map((t) => {
      const a = alphaBar(ab, t);
      const label = t === 0 ? "t = 0, data" : `t = ${t}, ᾱ = ${abLabel(a)}`;
      const shown = t === 0 ? "t = 0<br>data" : `t = ${t}<br>ᾱ = ${abLabel(a)}`;
      return `<div class="dfs-panel"><svg viewBox="0 0 100 100" role="img" aria-label="${esc(`${name} schedule, ${label}`)}"><rect class="dfs-frame" width="100" height="100"/><path class="dfs-dots dfs-pt" d="${dotPath(noised(points, eps, ab, t), 100, 0)}"/></svg><span>${shown}</span></div>`;
    });
    return `<div class="dfs-row"><p class="dfs-rowname dfs-${name === "linear" ? "lin" : "cos"}">${name}</p><div class="dfs-panels">${panels.join("")}</div></div>`;
  });
  const caption = props.caption
    ? esc(props.caption)
    : `The forward process on ${N_FORWARD} held-out points of the ${DATA_NAMES[data]} data, computed from the closed form for q(x<sub>t</sub> | x<sub>0</sub>) with one noise draw per point shared by every panel. Below: ᾱ<sub>t</sub> for both schedules, with the panels' timesteps marked.`;
  return [`<figure class="dfst dfs-fwd" data-mode="forward">`, ...rows, abCurves(lin, cos), `<figcaption>${caption}</figcaption>`, `</figure>`].join("");
}

// ---------------------------------------------------------------------------
// Reverse mode.

export interface Cell {
  sampler: SamplerName;
  steps: number;
}

/** Runs one cell from the shared start: the whole trajectory. */
export function runCell(net: Net, cell: Cell, seed: number, n = N_REVERSE, ab = linearAlphaBars()) {
  const s = sampler(net, gaussians(2 * n, seed), cell.steps, etaOf(cell.sampler), ab, noiseFor(seed));
  while (s.step());
  return s.trajectory;
}

// The build may render the same figure more than once (tests, two copies of
// a page); the grid depends only on the network, the seed and n.
const finalsCache = new Map<string, Map<string, Float64Array>>();
export const cellKey = (c: Cell) => `${c.sampler}-${c.steps}`;

function buildFinals(net: Net, cacheKey: string, seed: number): Map<string, Float64Array> {
  let finals = finalsCache.get(cacheKey);
  if (finals) return finals;
  finals = new Map();
  const ab = linearAlphaBars();
  for (const s of SAMPLERS) for (const k of STEPS) if (k <= BUILD_MAX) finals.set(cellKey({ sampler: s, steps: k }), runCell(net, { sampler: s, steps: k }, seed, N_REVERSE, ab).states[k]);
  finalsCache.set(cacheKey, finals);
  return finals;
}

export const BIG = 300;

/** Real data drawn behind each thumbnail: enough points to show the shape. */
export const THUMB_DATA = 100;

export const thumbDots = (xy: ArrayLike<number>): string => `<path class="dfs-dots dfs-pt" d="${dotPath(xy, 100, 0)}"/>`;

export function thumb(xy: ArrayLike<number> | null, data: number[]): string {
  const body = xy ? thumbDots(xy) : `<text class="dfs-wait" x="50" y="45">runs when</text><text class="dfs-wait" x="50" y="64">selected</text>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect class="dfs-frame" width="100" height="100"/><path class="dfs-dots dfs-data" d="${dotPath(data.slice(0, 2 * THUMB_DATA), 100, 0)}"/>${body}</svg>`;
}

/** Paper timestep of the state after `done` steps of a k-step run. */
export function stateT(k: number, done: number, t: number[] = timesteps(k)): number {
  return done >= k ? 0 : t[done] + 1;
}

export const TL = { W: 300, pad: 8 };
export const tlX = (t: number): number => TL.pad + ((T - t) / T) * (TL.W - 2 * TL.pad);

/**
 * The timeline under the large plot, which is also its control: t runs from
 * T on the left to 0 on the right, with a mark at every state of the run
 * (up to 100 steps) and a handle at the state shown.
 */
export function timelineInner(k: number, done: number): string {
  const t = timesteps(k);
  const marks: string[] = [];
  if (k <= 100) for (let j = 0; j <= k; j++) marks.push(`<path class="dfs-step" d="M${tlX(stateT(k, j, t)).toFixed(1)} 9v10"/>`);
  const at = tlX(stateT(k, done, t)).toFixed(1);
  return [
    `<rect class="dfs-hit" x="0" y="0" width="${TL.W}" height="40"/>`,
    `<path class="dfs-axis" d="M${TL.pad} 14H${TL.W - TL.pad}"/>`,
    `<path class="dfs-done" d="M${TL.pad} 14H${at}"/>`,
    ...marks,
    `<circle class="dfs-handle" cx="${at}" cy="14" r="6"/>`,
    `<text class="dfs-tick" x="${TL.pad}" y="35">t = ${fmt(T)}</text>`,
    `<text class="dfs-tick" x="${TL.W - TL.pad}" y="35" text-anchor="end">t = 0</text>`,
  ].join("");
}

export function timelineAttrs(k: number, done: number): Record<string, string> {
  return { "aria-valuemin": "0", "aria-valuemax": String(k), "aria-valuenow": String(done), "aria-valuetext": `${fmt(done)} of ${stepsLabel(k)}, t = ${fmt(stateT(k, done))}` };
}

export function reverseReadout(cell: Cell, done: number, t: number[] = timesteps(cell.steps)): string {
  const k = cell.steps;
  const name = `${SAMPLER_NAMES[cell.sampler]}, ${stepsLabel(k)}`;
  if (done === 0) return `${name}: pure noise, t = ${fmt(T)}.`;
  if (done >= k) return `${name}: done, t = 0.`;
  return `${name}: step ${fmt(done)} of ${fmt(k)}, t = ${fmt(t[done] + 1)}.`;
}

export function reverseConfig(props: Props) {
  const data = props.data && props.data in DATA_NAMES ? props.data : "moons";
  const s: SamplerName = props.sampler === "ddim" || props.sampler === "ddpm-beta" ? props.sampler : "ddpm";
  const steps = STEPS.includes(Number(props.steps)) ? Number(props.steps) : 1000;
  return { data, cell: { sampler: s, steps } as Cell, showX0: props.show === "x0", seed: typeof props.seed === "number" ? props.seed : 1, src: typeof props.src === "string" ? props.src : "" };
}

function reverse(props: Props, pointsByData: Record<string, number[][]>, nets: Record<string, Net>): string {
  const cfg = reverseConfig(props);
  const data = flat(pointsByData[cfg.data].slice(0, N_REVERSE));
  const finals = buildFinals(nets[cfg.data], `${cfg.data}-${cfg.seed}`, cfg.seed);
  const open = finals.get(cellKey(cfg.cell));
  const start = gaussians(2 * N_REVERSE, cfg.seed);
  const k = cfg.cell.steps;
  const done = open ? k : 0;
  const cells: string[] = [`<span></span>`, ...STEPS.map((s) => `<span class="dfs-colhead">${stepsLabel(s)}</span>`)];
  for (const s of SAMPLERS) {
    cells.push(`<span class="dfs-rowhead" title="${esc(SAMPLER_NAMES[s])}">${SAMPLER_SHORT[s]}</span>`);
    for (const steps of STEPS) {
      const c = { sampler: s, steps };
      const on = cellKey(c) === cellKey(cfg.cell);
      cells.push(
        `<button type="button" class="dfs-cell" name="run" value="${cellKey(c)}" aria-pressed="${on}" aria-label="${esc(`${SAMPLER_NAMES[s]}, ${stepsLabel(steps)}`)}" disabled>${thumb(finals.get(cellKey(c)) ?? null, data)}</button>`,
      );
    }
  }
  const caption = props.caption
    ? esc(props.caption)
    : `Every cell starts from the same ${N_REVERSE} points of noise and runs the network trained on the ${DATA_NAMES[cfg.data]} data; gray points are real data. Choose a cell to play its run in the large plot.`;
  return [
    `<figure class="dfst dfs-rev" data-mode="reverse" data-data="${cfg.data}" data-seed="${cfg.seed}" data-src="${esc(cfg.src)}" data-open="${cellKey(cfg.cell)}">`,
    `<div class="dfs-main">`,
    `<div class="dfs-big"><svg viewBox="0 0 ${BIG} ${BIG}" role="img" aria-label="${esc(`Large plot of the selected run: ${SAMPLER_NAMES[cfg.cell.sampler]}, ${stepsLabel(k)}`)}"><rect class="dfs-frame" width="${BIG}" height="${BIG}"/><path class="dfs-dots dfs-data dfs-big-data" d="${dotPath(data, BIG, 1)}"/><path class="dfs-dots dfs-x0" data-part="x0" d=""/><path class="dfs-dots dfs-pt" data-part="xt" d="${dotPath(open ?? start, BIG, 1)}"/></svg></div>`,
    `<div class="dfs-side">`,
    `<div class="dfs-scrub"><span class="dfs-scrublabel">Steps taken <output name="done">${fmt(done)} / ${fmt(k)}</output></span><svg class="dfs-tl" data-part="timeline" viewBox="0 0 ${TL.W} 40" role="slider" aria-label="Steps taken" aria-disabled="true"${Object.entries(timelineAttrs(k, done)).map(([a, v]) => ` ${a}="${esc(v)}"`).join("")}>${timelineInner(k, done)}</svg></div>`,
    `<label class="dfs-check"><input type="checkbox" name="x0"${cfg.showX0 ? " checked" : ""} disabled> <span class="dfs-key-x0">●</span> x̂<sub>0</sub>, the network's estimate of the clean point at each step</label>`,
    `<p class="dfs-readout" data-part="readout" aria-live="polite">${open ? reverseReadout(cfg.cell, k) : `${reverseReadout(cfg.cell, 0)} The run starts when the figure scrolls into view.`}</p>`,
    `<p class="dfs-timing" data-part="timing"></p>`,
    `</div>`,
    `</div>`,
    `<div class="dfs-grid" role="group" aria-label="Samplers by number of steps">${cells.join("")}</div>`,
    `<figcaption>${caption}</figcaption>`,
    `</figure>`,
  ].join("");
}

export function render(props: Props, pointsByData: Record<string, number[][]>, nets: Record<string, Net>): string {
  return props.mode === "reverse" ? reverse(props, pointsByData, nets) : forward(props, pointsByData);
}
