// Markup for the SSP timeline: four simulated parameter-server workers, one
// row each, a bar per iteration and a red segment wherever a worker waits for
// the staleness bound. The reader picks the device-time scenario (jitter only,
// transient stragglers, or one persistent straggler) and the bound.

import { esc } from "../../shared/format";
import {
  BASE_MS,
  BOUNDS,
  delayCap,
  durations,
  P_TRANSIENT,
  PERSISTENT_X,
  runAll,
  SCENARIOS,
  TOTAL,
  TRANSIENT_X,
  WORKERS,
  type Durations,
  type Scenario,
  type Summary,
} from "./model";

export interface Props {
  scenario?: unknown;
  bound?: unknown;
  seed?: unknown;
  caption?: unknown;
}

export interface State {
  scenario: Scenario;
  /** Index into BOUNDS. */
  bound: number;
  seed: number;
}

export const W = 620;
export const W_NARROW = 360;
/** Figures narrower than this many pixels redraw with the narrow layout. */
export const NARROW_PX = 520;
/** The timeline shows this many ms from the start of the run. */
export const WINDOW_MS = 600;

const BOUND_LABELS = ["BSP", "s = 1", "s = 3", "Async"];
const SCENARIO_LABELS: Record<Scenario, string> = { jitter: "Jitter only", transient: "Transient", persistent: "Persistent" };
const BOUND_NAMES = ["BSP (s = 0)", "SSP with s = 1", "SSP with s = 3", "asynchronous updates"];

export function initialState(props: Props): State {
  const sc = (SCENARIOS as readonly string[]).includes(String(props.scenario)) ? (props.scenario as Scenario) : "transient";
  const raw = String(props.bound ?? "0");
  const want = raw === "inf" || raw === "async" ? Infinity : Number(raw);
  const idx = BOUNDS.findIndex((b) => b === want);
  const seed = Number.isFinite(Number(props.seed)) ? Math.floor(Number(props.seed)) : 1;
  return { scenario: sc, bound: idx < 0 ? 0 : idx, seed };
}

export interface Computed {
  table: Durations;
  runs: Summary[];
}

export function compute(s: State): Computed {
  const table = durations(s.scenario, s.seed, WORKERS, TOTAL + 8);
  return { table, runs: runAll(table) };
}

const f1 = (v: number): string => v.toFixed(1);
const plural = (k: number, one: string, many: string): string => `${k} ${k === 1 ? one : many}`;

export function chart(s: State, c: Computed, width: number = W): string {
  const narrow = width < 500;
  const LABEL = narrow ? 34 : 42;
  const RIGHT = narrow ? 10 : 14;
  const TOP = 6;
  const ROW = narrow ? 20 : 22;
  const n = WORKERS;
  const H = TOP + n * ROW + 44;
  const x = (t: number): number => LABEL + (Math.min(t, WINDOW_MS) / WINDOW_MS) * (width - LABEL - RIGHT);
  const run = c.runs[s.bound];
  const persistent = s.scenario === "persistent";
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="rzssp-svg" role="img" aria-label="${esc(
      `Timeline of the first ${WINDOW_MS} ms of ${WORKERS} parameter-server workers under ${BOUND_NAMES[s.bound]}, ${scenarioName(s.scenario)}: ${Math.round(
        run.pushesPerS,
      )} gradients per second, ${Math.round(run.idleFrac * 100)}% of worker time spent waiting`,
    )}">`,
  ];
  for (let w = 0; w < n; w++) {
    const y = TOP + w * ROW;
    const slowRow = persistent && w === n - 1;
    out.push(`<text class="rzssp-wlabel${slowRow ? " rzssp-wslow" : ""}" x="${LABEL - 6}" y="${f1(y + ROW / 2 + 3.5)}" text-anchor="end">w${w}</text>`);
  }
  // Waiting segments: from one iteration's end to the next one's start on the same worker.
  const last = new Array<number>(n).fill(0);
  const bars: string[] = [];
  const waits: string[] = [];
  for (const sp of run.result.spans) {
    if (sp.start >= WINDOW_MS) continue;
    const y = TOP + sp.worker * ROW;
    if (sp.start - last[sp.worker] > 0.05) {
      const a = x(last[sp.worker]);
      const b = x(sp.start);
      waits.push(
        `<line class="rzssp-wait" x1="${f1(a)}" x2="${f1(b)}" y1="${f1(y + ROW / 2)}" y2="${f1(y + ROW / 2)}"><title>${esc(
          `Worker ${sp.worker} waits ${(sp.start - last[sp.worker]).toFixed(1)} ms before iteration ${sp.iter}`,
        )}</title></line>`,
      );
    }
    last[sp.worker] = sp.end;
    const slowed = c.table.slowed[sp.worker][sp.iter];
    const x0 = x(sp.start) + 0.6;
    const wd = Math.max(0.8, x(sp.end) - x(sp.start) - 1.2);
    bars.push(
      `<rect class="rzssp-bar${slowed ? " rzssp-slowed" : ""}" x="${f1(x0)}" y="${y + 4}" width="${f1(wd)}" height="${ROW - 8}" rx="2"><title>${esc(
        `Worker ${sp.worker}, iteration ${sp.iter}: ${(sp.end - sp.start).toFixed(1)} ms; ${plural(sp.delay, "gradient", "gradients")} applied between its read and its push`,
      )}</title></rect>`,
    );
  }
  out.push(...waits, ...bars);
  const yAxis = TOP + n * ROW + 2;
  out.push(`<line class="rzssp-axis" x1="${LABEL}" x2="${width - RIGHT}" y1="${yAxis}" y2="${yAxis}"/>`);
  for (let t = 0; t <= WINDOW_MS; t += 100) {
    out.push(`<line class="rzssp-tick" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${yAxis}" y2="${yAxis + 4}"/>`);
    const anchor = t === WINDOW_MS ? "end" : t === 0 ? "start" : "middle";
    out.push(`<text class="rzssp-ticklabel" x="${f1(x(t))}" y="${yAxis + 16}" text-anchor="${anchor}">${t}</text>`);
  }
  out.push(`<text class="rzssp-ticklabel" x="${f1((LABEL + width - RIGHT) / 2)}" y="${yAxis + 31}" text-anchor="middle">time since the start (ms)</text>`);
  out.push(`</svg>`);
  return out.join("");
}

function scenarioName(sc: Scenario): string {
  if (sc === "jitter") return "jitter only";
  if (sc === "transient") return "transient stragglers";
  return "one persistent straggler";
}

export function stats(s: State, c: Computed): string {
  const run = c.runs[s.bound];
  const bsp = c.runs[0];
  const ratio = run.pushesPerS / bsp.pushesPerS;
  const vs = s.bound === 0 ? "" : ` <span class="rzssp-vs">(${ratio.toFixed(2)}× BSP)</span>`;
  const b = BOUNDS[s.bound];
  const cap = Number.isFinite(b) ? `cap ${delayCap(b, WORKERS)}` : "no cap";
  const delay =
    b === 0
      ? `0 / 0 <span class="rzssp-vs">(averaged per step)</span>`
      : `${run.meanDelay.toFixed(1)} / ${run.maxDelay} <span class="rzssp-vs">(${cap})</span>`;
  return [
    `<div><span class="rzssp-k">Gradients per second</span><span class="rzssp-v">${Math.round(run.pushesPerS)}${vs}</span></div>`,
    `<div><span class="rzssp-k">Worker time waiting</span><span class="rzssp-v">${(run.idleFrac * 100).toFixed(1)}%</span></div>`,
    `<div><span class="rzssp-k">Delay, mean / max</span><span class="rzssp-v">${delay}</span></div>`,
  ].join("");
}

/** Legend entries for what the current timeline can show: no slowed bars under jitter, no waiting without a bound. */
export function legend(s: State): string {
  const slowed = s.scenario !== "jitter";
  const waits = Number.isFinite(BOUNDS[s.bound]);
  return (
    `<span><i class="rzssp-sw rzssp-sw-bar"></i>iteration</span>` +
    `<span${slowed ? "" : " hidden"}><i class="rzssp-sw rzssp-sw-slowed"></i>slowed iteration</span>` +
    `<span${waits ? "" : " hidden"}><i class="rzssp-sw rzssp-sw-wait"></i>${s.bound === 0 ? "waiting at the barrier" : "waiting for the bound"}</span>`
  );
}

function buttons(s: State): string {
  return BOUND_LABELS.map(
    (label, i) => `<button type="button" name="bound-${i}" data-bound="${i}" aria-pressed="${i === s.bound}" disabled>${label}</button>`,
  ).join("");
}

function scenarioButtons(s: State): string {
  return SCENARIOS.map(
    (sc) => `<button type="button" name="scenario-${sc}" data-scenario="${sc}" aria-pressed="${sc === s.scenario}" disabled>${SCENARIO_LABELS[sc]}</button>`,
  ).join("");
}

export function render(props: Props): string {
  const s = initialState(props);
  const c = compute(s);
  const caption =
    typeof props.caption === "string"
      ? props.caption
      : `Simulation of ${WORKERS} workers and one server, using the device-time model of the measured runs (lognormal, median ${BASE_MS} ms) and no compute or network time. Transient: ${Math.round(P_TRANSIENT * 100)}% of iterations take ${TRANSIENT_X} times longer. Persistent: the last worker is always ${PERSISTENT_X} times slower. The timeline shows the first ${WINDOW_MS} ms; the numbers cover ${TOTAL} gradients. Delay counts the gradients applied between a worker's read and its push. "New run" draws new device times.`;
  return `<figure class="rzssp" data-state="${esc(JSON.stringify(s))}">
<div class="rzssp-controls" role="group" aria-label="Device times">${scenarioButtons(s)}</div>
<div class="rzssp-controls" role="group" aria-label="Staleness bound">${buttons(s)}<button type="button" name="reroll" class="rzssp-reroll" disabled>New run</button></div>
<div class="rzssp-chart" data-part="chart">${chart(s, c)}</div>
<div class="rzssp-legend" data-part="legend" aria-hidden="true">${legend(s)}</div>
<div class="rzssp-stats" data-part="stats" aria-live="polite">${stats(s, c)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
