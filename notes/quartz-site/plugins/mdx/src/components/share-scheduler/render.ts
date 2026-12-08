// Markup for the lottery and stride figure. The build renders the preset after
// all N quanta with every control disabled; the client redraws the same parts
// from these functions as the reader steps, plays or draws a new lottery.

import { esc, num } from "../../shared/format";
import { N, NAMES, PRESETS, pairBound, presetKey, run, sigma, type Run, type Trace } from "./model";

export interface Props {
  preset?: unknown;
  seed?: unknown;
  caption?: unknown;
}

const COLORS = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)", "var(--fig-red)", "var(--darkgray)"];
export const color = (i: number): string => COLORS[i % COLORS.length];

export const seedOf = (x: unknown): number => {
  const n = typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN;
  return Number.isInteger(n) && n >= 1 && n < 1e6 ? n : 1;
};

// Chart geometry (viewBox 440 x 254). Two panels share the x axis.
const X0 = 32;
const X1 = 434;
export const YMAX = 16;
const PANELS = [
  { name: "lottery", title: "Lottery (simulated): quanta received − share", top: 4 },
  { name: "stride", title: "Stride (simulated): quanta received − share", top: 118 },
] as const;
const STRIP_H = 7;
const CHART_TOP = 26; // from panel top
const CHART_H = 76;

const x = (k: number) => X0 + ((X1 - X0) * k) / N;
const f1 = (v: number) => v.toFixed(1);

function panel(r: Run, t: Trace, p: (typeof PANELS)[number], k: number, clip: string): string {
  const yMid = p.top + CHART_TOP + CHART_H / 2;
  const y = (e: number) => yMid - (e / YMAX) * (CHART_H / 2);
  const out: string[] = [];
  out.push(`<text class="shs-title" x="0" y="${p.top + 9}">${p.title}</text>`);
  // Strip: who ran in each quantum so far.
  const sy = p.top + 13;
  out.push(`<rect class="shs-track" x="${X0}" y="${sy}" width="${X1 - X0}" height="${STRIP_H}"/>`);
  const w = (X1 - X0) / N;
  for (let q = 0; q < k; q++) {
    out.push(`<rect x="${f1(x(q))}" y="${sy}" width="${(w + 0.05).toFixed(2)}" height="${STRIP_H}" style="fill:${color(t.seq[q])}"/>`);
  }
  // Axes and grid.
  for (const e of [YMAX, YMAX / 2, 0, -YMAX / 2, -YMAX]) {
    const yy = f1(y(e));
    out.push(`<line class="${e === 0 ? "shs-zero" : "shs-grid"}" x1="${X0}" x2="${X1}" y1="${yy}" y2="${yy}"/>`);
    if (e % YMAX === 0) out.push(`<text class="shs-tick" x="${X0 - 3}" y="${f1(y(e) + 3)}" text-anchor="end">${e > 0 ? "+" : ""}${num(e, 0)}</text>`);
  }
  // Lottery: task A's +-2 sigma band, the binomial spread of its error.
  if (p.name === "lottery") {
    const pA = r.weights[0] / r.weights.reduce((s, v) => s + v, 0);
    const up: string[] = [];
    const dn: string[] = [];
    for (let q = 0; q <= N; q += 4) {
      const s = Math.min(YMAX, 2 * sigma(pA, q));
      up.push(`${f1(x(q))},${f1(y(s))}`);
      dn.unshift(`${f1(x(q))},${f1(y(-s))}`);
    }
    out.push(`<polygon class="shs-band" points="${up.concat(dn).join(" ")}"/>`);
  }
  // Error lines, one per task, up to quantum k, clipped to the chart.
  // With many tasks, A is drawn heavier and the others lighter so A stands out.
  const many = r.weights.length > 3;
  const lines = r.weights.map((_, i) => {
    const pts: string[] = [];
    for (let q = 0; q <= k; q++) pts.push(`${f1(x(q))},${f1(y(t.err[q][i]))}`);
    const cls = many ? (i === 0 ? "shs-err shs-err-lead" : "shs-err shs-err-minor") : "shs-err";
    return `<polyline class="${cls}" points="${pts.join(" ")}" style="stroke:${color(i)}"/>`;
  });
  out.push(`<g clip-path="url(#${clip}-${p.name})">${lines.reverse().join("")}</g>`);
  return out.join("");
}

/** The two panels and the shared x axis. */
export function chart(r: Run, k: number, clip: string): string {
  const parts = [panel(r, r.lottery, PANELS[0], k, clip), panel(r, r.stride, PANELS[1], k, clip)];
  const base = PANELS[1].top + CHART_TOP + CHART_H;
  parts.push(`<line class="shs-axis" x1="${X0}" x2="${X1}" y1="${base}" y2="${base}"/>`);
  for (const q of [0, 50, 100, 150, 200]) {
    parts.push(`<line class="shs-axis" x1="${f1(x(q))}" x2="${f1(x(q))}" y1="${base}" y2="${base + 4}"/><text class="shs-tick" x="${f1(x(q))}" y="${base + 15}" text-anchor="${q === 0 ? "start" : q === N ? "end" : "middle"}">${q}</text>`);
  }
  parts.push(`<text class="shs-tick" x="${(X0 + X1) / 2}" y="${base + 28}" text-anchor="middle">quantum</text>`);
  if (k > 0 && k < N) parts.push(`<line class="shs-now" x1="${f1(x(k))}" x2="${f1(x(k))}" y1="${PANELS[0].top + 13}" y2="${base}"/>`);
  return parts.join("");
}

export function defs(clip: string): string {
  return PANELS.map((p) => `<clipPath id="${clip}-${p.name}"><rect x="${X0}" y="${p.top + CHART_TOP}" width="${X1 - X0}" height="${CHART_H}"/></clipPath>`).join("");
}

/** Chips naming each task and its tickets, and the band. */
export function legend(r: Run): string {
  const chips = r.weights.map((w, i) => `<span class="shs-chip"><span class="shs-sw" style="background:${color(i)}"></span><span>${NAMES[i]}: ${w}</span></span>`);
  chips.push(`<span class="shs-chip"><span class="shs-sw shs-sw-band"></span><span>A ±2σ, lottery</span></span>`);
  return chips.join("");
}

const q2 = (v: number) => num(v, 2);

/** Three status lines: progress, and each policy's largest errors so far. */
export function stats(r: Run, k: number): string {
  const line = (name: string, t: Trace, extra: string) =>
    `<span>${name}: largest error so far <b>${q2(t.maxAbs[k])}</b> quanta${k > 0 ? ` (${NAMES[t.maxAbsTask[k]]})` : ""}; largest pairwise error <b>${q2(t.maxPair[k])}</b>${extra}.</span>`;
  return `<span>Quantum <b>${k}</b> of ${N}; lottery draw ${r.seed}.</span>
${line("Lottery", r.lottery, "")}
${line("Stride", r.stride, `, bound ${q2(pairBound(r.weights))}`)}`;
}

export function aria(r: Run, k: number): string {
  return `Lottery and stride scheduling of ${PRESETS[r.key].label}, simulated for ${k} of ${N} quanta. Largest absolute error: lottery ${q2(r.lottery.maxAbs[k])} quanta, stride ${q2(r.stride.maxAbs[k])} quanta.`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const seed = seedOf(props.seed);
  const r = run(key, seed);
  const caption = typeof props.caption === "string" ? props.caption : "";
  const clip = "shs-clip";
  const options = Object.entries(PRESETS)
    .map(([k, p]) => `<option value="${k}"${k === key ? " selected" : ""}>${esc(p.label)}</option>`)
    .join("");
  return `<figure class="shs" data-preset="${key}" data-seed="${seed}">
<div class="shs-controls">
<label class="shs-select"><span>Tickets</span><select name="preset" disabled>${options}</select></label>
<span class="shs-buttons"><button type="button" name="reset" disabled>Reset</button><button type="button" name="step" disabled>Step</button><button type="button" name="play" class="shs-play" disabled>Play</button><button type="button" name="draw" disabled>New draw</button></span>
</div>
<div class="shs-legend" data-part="legend">${legend(r)}</div>
<svg class="shs-chart" viewBox="0 0 440 254" role="img" aria-label="${esc(aria(r, N))}" data-part="chart"><defs data-part="defs">${defs(clip)}</defs><g data-part="plot">${chart(r, N, clip)}</g></svg>
<div class="shs-stats" data-part="stats" aria-live="polite">${stats(r, N)}</div>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}
