// Markup for the lottery and stride figure, a static figure computed at build
// time from the model. Three panels, each a task's quanta received minus its
// ticket share against the quantum:
//
//   1. lottery, 3 : 2 : 1 tickets: task A in 20 independent draws, with the
//      ±2σ band of its binomial error;
//   2. stride, 3 : 2 : 1 tickets, on the same scale: which task ran in each
//      quantum, and every task's error;
//   3. stride, 5 : 1 : 1 : 1 : 1 : 1 tickets, the first 40 quanta on a finer
//      scale: task A's absolute error reaches 2.5 while every pairwise error
//      stays below one quantum.

import { esc, num } from "../../shared/format";
import { N, NAMES, PRESETS, pairBound, run, sigma, type Run, type Trace } from "./model";

export interface Props {
  caption?: unknown;
}

const COLORS = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)", "var(--fig-red)", "var(--darkgray)"];
export const color = (i: number): string => COLORS[i % COLORS.length];

/** Lottery draws overlaid in the first panel (seeds 1 to DRAWS). */
export const DRAWS = 20;
/** Quanta shown in the third panel; the stride pattern repeats every 10. */
export const ZOOM = 40;

const W = 440;
const X0 = 34;
const X1 = 434;
const STRIP_H = 7;
const CHART_H = 84;

const f1 = (v: number) => v.toFixed(1);
const q2 = (v: number) => num(v, 2);

interface Frame {
  n: number;
  ymax: number;
  top: number;
}

const xOf = (f: Frame, k: number) => X0 + ((X1 - X0) * k) / f.n;
const yOf = (f: Frame, e: number) => f.top + CHART_H / 2 - (e / f.ymax) * (CHART_H / 2);

function axes(f: Frame, ticks: number[]): string {
  const out: string[] = [];
  for (const e of [f.ymax, f.ymax / 2, 0, -f.ymax / 2, -f.ymax]) {
    const yy = f1(yOf(f, e));
    out.push(`<line class="${e === 0 ? "shs-zero" : "shs-grid"}" x1="${X0}" x2="${X1}" y1="${yy}" y2="${yy}"/>`);
    if (e !== f.ymax / 2 && e !== -f.ymax / 2) out.push(`<text class="shs-tick" x="${X0 - 4}" y="${f1(yOf(f, e) + 3.5)}" text-anchor="end">${e > 0 ? "+" : ""}${num(e, 0)}</text>`);
  }
  const base = f.top + CHART_H;
  out.push(`<line class="shs-axis" x1="${X0}" x2="${X1}" y1="${base}" y2="${base}"/>`);
  for (const q of ticks) {
    out.push(`<line class="shs-axis" x1="${f1(xOf(f, q))}" x2="${f1(xOf(f, q))}" y1="${base}" y2="${base + 4}"/>`);
    out.push(`<text class="shs-tick" x="${f1(xOf(f, q))}" y="${base + 15}" text-anchor="${q === 0 ? "start" : q === f.n ? "end" : "middle"}">${q}</text>`);
  }
  out.push(`<text class="shs-tick shs-unit" x="${X1}" y="${base + 28}" text-anchor="end">quantum</text>`);
  return out.join("");
}

function strip(f: Frame, seq: number[], y: number): string {
  const w = (X1 - X0) / f.n;
  const out = [`<rect class="shs-track" x="${X0}" y="${y}" width="${X1 - X0}" height="${STRIP_H}"/>`];
  for (let q = 0; q < f.n; q++) out.push(`<rect x="${f1(xOf(f, q))}" y="${y}" width="${(w + 0.05).toFixed(2)}" height="${STRIP_H}" style="fill:${color(seq[q])}"/>`);
  return out.join("");
}

function line(f: Frame, t: Trace, i: number, cls: string, every = 1): string {
  const pts: string[] = [];
  for (let q = 0; q <= f.n; q += every) pts.push(`${f1(xOf(f, q))},${f1(yOf(f, Math.max(-f.ymax, Math.min(f.ymax, t.err[q][i]))))}`);
  return `<polyline class="${cls}" points="${pts.join(" ")}" style="stroke:${color(i)}"/>`;
}

const svg = (h: number, label: string, body: string) =>
  `<svg class="shs-chart" viewBox="0 0 ${W} ${h}" style="aspect-ratio:${W} / ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;

/** Lottery runs of 3 : 2 : 1, one per seed. */
export const lotteryRuns = (): Run[] => Array.from({ length: DRAWS }, (_, s) => run("3-2-1", s + 1));

export function lotteryPanel(runs: Run[]): string {
  const f: Frame = { n: N, ymax: 20, top: 4 };
  const w = runs[0].weights;
  const pA = w[0] / w.reduce((s, v) => s + v, 0);
  const up: string[] = [];
  const dn: string[] = [];
  for (let q = 0; q <= N; q += 4) {
    const s = 2 * sigma(pA, q);
    up.push(`${f1(xOf(f, q))},${f1(yOf(f, s))}`);
    dn.unshift(`${f1(xOf(f, q))},${f1(yOf(f, -s))}`);
  }
  const body = [
    `<polygon class="shs-band" points="${up.concat(dn).join(" ")}"/>`,
    axes(f, [0, 50, 100, 150, 200]),
    // every second quantum is enough at this scale (an error moves by at most one quantum per step)
    ...runs.map((r) => line(f, r.lottery, 0, "shs-err shs-draw", 2)),
  ].join("");
  const maxA = runs.map((r) => Math.max(...r.lottery.err.map((e) => Math.abs(e[0]))));
  const pair = runs.map((r) => r.lottery.maxPair[N]);
  const head = `<div class="shs-head"><b>Lottery, 3 : 2 : 1</b> <span>task A in ${runs.length} draws, with ±2σ</span></div>`;
  const stat = `<p class="shs-stat">Over ${N} quanta, A's largest absolute error was ${num(Math.min(...maxA), 1)} to ${num(Math.max(...maxA), 1)} quanta across the ${runs.length} draws, and the largest pairwise error ${q2(Math.min(...pair))} to ${q2(Math.max(...pair))}.</p>`;
  const label = `Lottery scheduling of 3 : 2 : 1 tickets, simulated ${runs.length} times for ${N} quanta: task A's quanta received minus its share wander within a band of plus or minus two standard deviations that widens as the square root of the quantum.`;
  return `<div class="shs-panel">${head}${svg(f.top + CHART_H + 32, label, body)}${stat}</div>`;
}

export function stridePanel(key: string, n: number, ymax: number, ticks: number[]): string {
  const r = run(key, 1);
  const t = r.stride;
  const f: Frame = { n, ymax, top: 14 };
  const many = r.weights.length > 3;
  const lines = r.weights.map((_, i) => line(f, t, i, many ? (i === 0 ? "shs-err shs-err-lead" : "shs-err shs-err-minor") : "shs-err")).reverse();
  const body = [strip(f, t.seq, 2), axes(f, ticks), ...lines].join("");
  let maxAbs = 0;
  let task = 0;
  let maxPair = 0;
  for (let k = 0; k <= n; k++) {
    if (t.maxAbs[k] > maxAbs) {
      maxAbs = t.maxAbs[k];
      task = t.maxAbsTask[k];
    }
    maxPair = Math.max(maxPair, t.maxPair[k]);
  }
  const tickets = r.weights.join(" : ");
  const shown = n < N ? `, first ${n} quanta` : "";
  const head = `<div class="shs-head"><b>Stride, ${tickets}</b> <span>every task${shown}${n < N ? ", finer scale" : ""}</span></div>`;
  const stat = `<p class="shs-stat">Largest absolute error ${q2(maxAbs)} quanta (${NAMES[task]}); largest pairwise error ${q2(maxPair)}, bound max(wᵢ, wⱼ)/(wᵢ + wⱼ) = ${q2(pairBound(r.weights))}.</p>`;
  const label = `Stride scheduling of ${PRESETS[key].label}${shown}: which task ran in each quantum, and each task's quanta received minus its share. Largest absolute error ${q2(maxAbs)} quanta, largest pairwise error ${q2(maxPair)}.`;
  return `<div class="shs-panel">${head}${svg(f.top + CHART_H + 32, label, body)}${stat}</div>`;
}

/** Chips naming each task and its colour. */
export function legend(): string {
  const chips = NAMES.map((name, i) => `<span class="shs-chip"><span class="shs-sw" style="background:${color(i)}"></span><span>${name}</span></span>`);
  chips.push(`<span class="shs-chip"><span class="shs-sw shs-sw-band"></span><span>A ±2σ, lottery</span></span>`);
  return chips.join("");
}

export function render(props: Props = {}): string {
  const caption = typeof props.caption === "string" ? props.caption : "";
  return `<figure class="shs">
<div class="shs-legend" aria-hidden="true">${legend()}</div>
${lotteryPanel(lotteryRuns())}
${stridePanel("3-2-1", N, 20, [0, 50, 100, 150, 200])}
${stridePanel("5-1", ZOOM, 3, [0, 10, 20, 30, 40])}
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}
