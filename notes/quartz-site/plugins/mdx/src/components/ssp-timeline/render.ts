// Markup for the SSP timeline: four simulated parameter-server workers, one
// lane each, a bar per iteration and a red segment wherever a worker waits for
// the staleness bound. Below the lanes, the clock gap (fastest worker's clock
// minus the slowest's) over time, crossed by the bound s as a line the reader
// drags. The reader also slows single iterations (click a bar) or a whole
// worker (click its label), and the run is simulated again.

import { esc } from "../../shared/format";
import {
  applySlowdowns,
  BASE_MS,
  BOUNDS,
  delayCap,
  durations,
  ITERS,
  PERSISTENT_X,
  SCENARIOS,
  TRANSIENT_X,
  WINDOW_MS,
  WORKERS,
  windowRun,
  type Scenario,
  type WindowRun,
} from "./model";

export interface Props {
  scenario?: unknown;
  bound?: unknown;
  seed?: unknown;
  caption?: unknown;
}

export interface State {
  seed: number;
  /** Index into BOUNDS. */
  bound: number;
  /** "w:c" keys of iterations made TRANSIENT_X slower. */
  slow: string[];
  /** Workers made PERSISTENT_X slower on every iteration. */
  straggler: boolean[];
  /** The bar that holds the lanes' one tab stop, as "w:c". */
  focus?: string;
}

export const W = 620;
export const W_NARROW = 360;
/** Figures narrower than this many pixels redraw with the narrow layout. */
export const NARROW_PX = 520;
/** The gap strip plots clock gaps up to this value; larger gaps are drawn at the top. */
export const GAP_MAX = 6;

const BOUND_NAMES = (b: number): string => (b === 0 ? "BSP (s = 0)" : Number.isFinite(b) ? `SSP with s = ${b}` : "asynchronous updates");
const knobText = (b: number): string => (b === 0 ? "BSP" : Number.isFinite(b) ? `s = ${b}` : "async");

/** The reader's starting point: the scenario's slow iterations drawn from the device-time model. */
export function initialState(props: Props): State {
  const sc: Scenario = (SCENARIOS as readonly string[]).includes(String(props.scenario)) ? (props.scenario as Scenario) : "transient";
  const raw = String(props.bound ?? "0");
  const want = raw === "inf" || raw === "async" ? Infinity : Number(raw);
  const idx = BOUNDS.findIndex((b) => b === want);
  const seed = Number.isFinite(Number(props.seed)) ? Math.floor(Number(props.seed)) : 1;
  const slow: string[] = [];
  if (sc === "transient") {
    const flags = durations("transient", seed, WORKERS, ITERS).slowed;
    flags.forEach((row, w) => row.forEach((f, c) => f && slow.push(`${w}:${c}`)));
  }
  const straggler = Array.from({ length: WORKERS }, (_, w) => sc === "persistent" && w === WORKERS - 1);
  return { seed, bound: idx < 0 ? 0 : idx, slow, straggler };
}

export interface Computed {
  /** The jitter-only device times; the reader's slowdowns multiply these. */
  base: number[][];
  ms: number[][];
  run: WindowRun;
  bsp: WindowRun;
}

/** The jitter-only draw is the same for every scenario: the scenarios only multiply it. */
export function baseTimes(seed: number): number[][] {
  return durations("jitter", seed, WORKERS, ITERS).ms;
}

export function compute(s: State, base: number[][] = baseTimes(s.seed)): Computed {
  const ms = applySlowdowns(base, new Set(s.slow), s.straggler);
  const run = windowRun(ms, BOUNDS[s.bound]);
  const bsp = s.bound === 0 ? run : windowRun(ms, 0);
  return { base, ms, run, bsp };
}

const f1 = (v: number): string => v.toFixed(1);

export interface Geometry {
  width: number;
  label: number;
  right: number;
  row: number;
  top: number;
  stripTop: number;
  unit: number;
  axisY: number;
  height: number;
  x: (t: number) => number;
  /** The y of a gap level in the strip. */
  y: (level: number) => number;
  /** The inverse of y, for dragging the bound. */
  level: (y: number) => number;
}

export function geometry(width: number = W): Geometry {
  const narrow = width < 500;
  const label = narrow ? 36 : 44;
  const right = narrow ? 46 : 52;
  const row = narrow ? 24 : 24;
  const top = 4;
  const lanesEnd = top + WORKERS * row;
  const stripTop = lanesEnd + 22;
  const unit = 8;
  const stripBottom = stripTop + (GAP_MAX + 1.2) * unit;
  const axisY = stripBottom + 4;
  const height = axisY + 34;
  const x = (t: number): number => label + (Math.min(Math.max(t, 0), WINDOW_MS) / WINDOW_MS) * (width - label - right);
  const y = (level: number): number => stripBottom - (level + 0.3) * unit;
  const level = (py: number): number => (stripBottom - py) / unit - 0.3;
  return { width, label, right, row, top, stripTop, unit, axisY, height, x, y, level };
}

/** Where the bound's line sits in the strip: halfway between s and s + 1, so a gap above it means a worker waits. */
export const boundLevel = (b: number): number => (Number.isFinite(b) ? b + 0.5 : GAP_MAX + 0.7);

/** The bound index nearest a strip level, for a drag. */
export function boundAt(level: number): number {
  let best = 0;
  BOUNDS.forEach((b, i) => {
    if (Math.abs(boundLevel(b) - level) < Math.abs(boundLevel(BOUNDS[best]) - level)) best = i;
  });
  return best;
}

export function chart(s: State, c: Computed, width: number = W, interactive = false): string {
  const g = geometry(width);
  const { x, y, row, top, label } = g;
  const b = BOUNDS[s.bound];
  const run = c.run;
  const slow = new Set(s.slow);
  // The build's copy is not focusable; the script redraws it with tab stops.
  const tab = (on: boolean): string => (interactive ? `tabindex="${on ? 0 : -1}"` : `aria-disabled="true"`);
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${f1(g.height)}" class="rzssp-svg" role="group" aria-label="${esc(
      `The first ${WINDOW_MS} ms of ${WORKERS} parameter-server workers under ${BOUND_NAMES(b)}: ${run.applied} gradients applied, ${Math.round(
        run.idleFrac * 100,
      )}% of worker time spent waiting`,
    )}">`,
  ];
  // Worker labels, which toggle a persistent straggler.
  for (let w = 0; w < WORKERS; w++) {
    const y0 = top + w * row;
    const on = s.straggler[w];
    out.push(
      `<g class="rzssp-wbtn" data-worker="${w}" role="button" ${tab(true)} aria-pressed="${on}" aria-label="${esc(
        `Worker ${w}: every iteration ${PERSISTENT_X} times slower`,
      )}"><rect x="1" y="${y0 + 3}" width="${label - 8}" height="${row - 6}" rx="4"/><text x="${f1((label - 6) / 2)}" y="${f1(y0 + row / 2 + 3.5)}" text-anchor="middle">${on ? `w${w}×${PERSISTENT_X}` : `w${w}`}</text></g>`,
    );
  }
  for (const wt of run.waits) {
    const yy = top + wt.worker * row + row / 2;
    out.push(
      `<line class="rzssp-wait" x1="${f1(x(wt.from))}" x2="${f1(x(wt.to))}" y1="${f1(yy)}" y2="${f1(yy)}"><title>${esc(
        `Worker ${wt.worker} waits ${(wt.to - wt.from).toFixed(1)} ms`,
      )}</title></line>`,
    );
  }
  const bars = [...run.spans].sort((p, q) => p.worker - q.worker || p.iter - q.iter);
  const focus = s.focus && bars.some((sp) => `${sp.worker}:${sp.iter}` === s.focus) ? s.focus : `${bars[0].worker}:${bars[0].iter}`;
  for (const sp of bars) {
    const key = `${sp.worker}:${sp.iter}`;
    const y0 = top + sp.worker * row;
    const pressed = slow.has(key);
    const cls = ["rzssp-bar", pressed ? "rzssp-slowed" : "", s.straggler[sp.worker] ? "rzssp-straggler" : ""].filter(Boolean).join(" ");
    const x0 = x(sp.start) + 0.6;
    const wd = Math.max(0.8, x(sp.end) - x(sp.start) - 1.2);
    const lbl = `Worker ${sp.worker}, iteration ${sp.iter}: ${(sp.end - sp.start).toFixed(1)} ms${pressed ? `, slowed ${TRANSIENT_X} times` : ""}`;
    out.push(
      `<rect class="${cls}" data-key="${key}" role="button" ${tab(key === focus)} aria-pressed="${pressed}" aria-label="${esc(lbl)}" x="${f1(x0)}" y="${y0 + 4}" width="${f1(wd)}" height="${row - 8}" rx="2"/>`,
    );
  }

  // The clock-gap strip.
  const xl = x(0);
  const xr = x(WINDOW_MS);
  out.push(`<text class="rzssp-ticklabel" x="${xl}" y="${f1(g.stripTop - 6)}">clock gap (fastest − slowest worker)</text>`);
  const line = y(boundLevel(b));
  if (Number.isFinite(b)) {
    out.push(`<rect class="rzssp-zone" x="${f1(xl)}" y="${f1(y(GAP_MAX + 0.9))}" width="${f1(xr - xl)}" height="${f1(line - y(GAP_MAX + 0.9))}"/>`);
  }
  // A transparent target over the strip, so a press anywhere on it moves the bound.
  out.push(`<rect class="rzssp-drag" data-part="drag" x="${f1(xl)}" y="${f1(y(GAP_MAX + 1.1))}" width="${f1(g.width - xl)}" height="${f1(y(-0.3) - y(GAP_MAX + 1.1))}"/>`);
  for (let k = 0; k <= GAP_MAX; k += 1) {
    out.push(`<line class="rzssp-grid" x1="${f1(xl)}" x2="${f1(xr)}" y1="${f1(y(k))}" y2="${f1(y(k))}"/>`);
    if (k % 2 === 0) out.push(`<text class="rzssp-ticklabel" x="${xl - 5}" y="${f1(y(k) + 3.5)}" text-anchor="end">${k}</text>`);
  }
  let d = "";
  run.gap.forEach(([t, v], i) => {
    const yy = f1(y(Math.min(v, GAP_MAX + 0.3)));
    d += i === 0 ? `M${f1(x(t))} ${yy}` : ` H${f1(x(t))} V${yy}`;
  });
  d += ` H${f1(xr)}`;
  out.push(`<path class="rzssp-gap" d="${d}"/>`);
  out.push(`<line class="rzssp-bound" x1="${f1(xl)}" x2="${f1(xr)}" y1="${f1(line)}" y2="${f1(line)}"/>`);
  const kw = g.right - 8;
  const kx = xr + 4;
  out.push(
    `<g class="rzssp-knob" role="slider" ${tab(true)} aria-label="Staleness bound" aria-valuemin="0" aria-valuemax="${BOUNDS.length - 1}" aria-valuenow="${s.bound}" aria-valuetext="${esc(
      BOUND_NAMES(b),
    )}"><rect x="${f1(kx)}" y="${f1(line - 8)}" width="${kw}" height="16" rx="8"/><text x="${f1(kx + kw / 2)}" y="${f1(line + 3.5)}" text-anchor="middle">${knobText(b)}</text></g>`,
  );

  // Time axis.
  out.push(`<line class="rzssp-axis" x1="${xl}" x2="${f1(xr)}" y1="${f1(g.axisY)}" y2="${f1(g.axisY)}"/>`);
  for (let t = 0; t <= WINDOW_MS; t += 100) {
    out.push(`<line class="rzssp-tick" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${f1(g.axisY)}" y2="${f1(g.axisY + 4)}"/>`);
    const anchor = t === WINDOW_MS ? "end" : t === 0 ? "start" : "middle";
    out.push(`<text class="rzssp-ticklabel" x="${f1(x(t))}" y="${f1(g.axisY + 16)}" text-anchor="${anchor}">${t}</text>`);
  }
  out.push(`<text class="rzssp-ticklabel" x="${f1((xl + xr) / 2)}" y="${f1(g.axisY + 31)}" text-anchor="middle">time since the start (ms)</text>`);
  out.push(`</svg>`);
  return out.join("");
}

export function stats(s: State, c: Computed): string {
  const run = c.run;
  const b = BOUNDS[s.bound];
  const vs = s.bound === 0 || c.bsp.applied === 0 ? "" : ` <span class="rzssp-vs">(${(run.applied / c.bsp.applied).toFixed(2)}× BSP)</span>`;
  const cap = Number.isFinite(b) ? `cap ${delayCap(b, WORKERS)}` : "no cap";
  const delay =
    b === 0
      ? `0 / 0 <span class="rzssp-vs">(averaged per step)</span>`
      : `${run.meanDelay.toFixed(1)} / ${run.maxDelay} <span class="rzssp-vs">(${cap})</span>`;
  return [
    `<div><span class="rzssp-k">Gradients applied</span><span class="rzssp-v">${run.applied}${vs}</span></div>`,
    `<div><span class="rzssp-k">Worker time waiting</span><span class="rzssp-v">${(run.idleFrac * 100).toFixed(1)}%</span></div>`,
    `<div><span class="rzssp-k">Delay, mean / max</span><span class="rzssp-v">${delay}</span></div>`,
  ].join("");
}

export function render(props: Props): string {
  const s = initialState(props);
  const c = compute(s);
  const caption =
    typeof props.caption === "string"
      ? props.caption
      : `Simulation of ${WORKERS} workers and one server, with device times from the model of the measured runs (lognormal, median ${BASE_MS} ms) and no compute or network time. Click an iteration to make it ${TRANSIENT_X} times slower, or a worker's label to make all of its iterations ${PERSISTENT_X} times slower. Drag the bound in the lower strip, or focus it and use the arrow keys. A worker waits (red) whenever finishing an iteration would put the gap above the line. The numbers cover the first ${WINDOW_MS} ms; delay counts the gradients applied between a worker's read and its push.`;
  return `<figure class="rzssp" data-state="${esc(JSON.stringify(s))}">
<div class="rzssp-chart" data-part="chart">${chart(s, c)}</div>
<div class="rzssp-legend" aria-hidden="true"><span><i class="rzssp-sw rzssp-sw-bar"></i>iteration</span><span><i class="rzssp-sw rzssp-sw-slowed"></i>${TRANSIENT_X}× slower</span><span><i class="rzssp-sw rzssp-sw-straggler"></i>slow worker</span><span><i class="rzssp-sw rzssp-sw-wait"></i>waiting</span><span><i class="rzssp-sw rzssp-sw-zone"></i>gap above the bound</span></div>
<div class="rzssp-row"><div class="rzssp-stats" data-part="stats" aria-live="polite">${stats(s, c)}</div><button type="button" name="clear" disabled>Clear slowdowns</button></div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
