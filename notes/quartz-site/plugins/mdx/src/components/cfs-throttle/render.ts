// Markup for the CFS bandwidth figure. One burst of four threads, each needing
// 30 ms of CPU, is simulated under a preset cpu.max; a slider moves where the
// burst starts relative to the period refill. The timeline shows when each
// thread runs and when it is throttled; the strip below compares wall times
// over every start phase (simulation) with the 90 requests measured on Linux.

import { esc, num } from "../../shared/format";
import { MEASURED } from "./data";
import { PRESETS, quantile, simulate, wallsOverPhase, type Preset } from "./model";

export interface Props {
  /** limit1 | limit2 | half | period10 | burst */
  preset?: string;
  caption?: string;
}

export interface FigState {
  preset: string;
  phase: number;
}

const W = 640;
const LEFT = 64;
const RIGHT = 14;
const ROW = 20;

export function stateFrom(props: Props): FigState {
  const preset = props.preset && props.preset in PRESETS ? props.preset : "limit1";
  return { preset, phase: PRESETS[preset].phase };
}

const cache = new Map<string, { sim: number[]; axis: number }>();
export function overPhases(p: Preset): { sim: number[]; axis: number } {
  const key = JSON.stringify(p.config);
  let v = cache.get(key);
  if (!v) {
    const sim = wallsOverPhase(p.config, 100).sort((a, b) => a - b);
    const meas = MEASURED[p.measured]?.walls ?? [];
    const top = Math.max(sim[sim.length - 1], meas.length ? meas[meas.length - 1] : 0, 40);
    v = { sim, axis: Math.ceil(top / 20) * 20 };
    cache.set(key, v);
  }
  return v;
}

const ms = (t: number): string => `${num(t, t < 10 ? 1 : 0)} ms`;

export function chartHtml(s: FigState): string {
  const p = PRESETS[s.preset];
  const { sim, axis } = overPhases(p);
  const tr = simulate(p.config, s.phase);
  const x = (t: number) => LEFT + ((W - LEFT - RIGHT) * t) / axis;
  const T = p.config.threads;
  const top = 18;
  const strip0 = top + T * ROW + 30;
  const H = strip0 + 2 * 22 + 26;
  const parts: string[] = [];
  // grid and axis labels
  for (let t = 0; t <= axis + 1e-9; t += axis > 120 ? 40 : 20) {
    parts.push(`<line class="cft-grid" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${top - 4}" y2="${top + T * ROW}"/>`);
    parts.push(`<text class="cft-tick" x="${x(t).toFixed(1)}" y="${top + T * ROW + 13}">${num(t, 0)}</text>`);
  }
  parts.push(`<text class="cft-unit" x="${W - RIGHT}" y="${top + T * ROW + 25}">ms since the burst started</text>`);
  // refills, including the period grid beyond the end of this burst
  for (let t = p.config.period - s.phase; t <= axis + 1e-9; t += p.config.period) {
    parts.push(`<line class="cft-refill" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${top - 10}" y2="${top + T * ROW}"/>`);
  }
  const r0 = p.config.period - s.phase;
  if (r0 <= axis) parts.push(`<text class="cft-refilllabel" x="${Math.min(x(r0) + 3, W - 60).toFixed(1)}" y="${top - 6}">refill</text>`);
  for (let i = 0; i < T; i++) {
    const y = top + i * ROW;
    parts.push(`<text class="cft-rowlabel" x="${LEFT - 8}" y="${y + ROW / 2 + 1}">thread ${i + 1}</text>`);
    parts.push(`<line class="cft-guide" x1="${LEFT}" x2="${W - RIGHT}" y1="${y + ROW / 2}" y2="${y + ROW / 2}"/>`);
  }
  for (const g of tr.segments) {
    const y = top + g.thread * ROW;
    const w = Math.max(0.6, x(g.end) - x(g.start));
    parts.push(`<rect class="cft-${g.state}" x="${x(g.start).toFixed(1)}" y="${y + 3}" width="${w.toFixed(1)}" height="${ROW - 6}"><title>${esc(`thread ${g.thread + 1}: ${g.state === "run" ? "running" : "throttled"} ${num(g.start, 1)} to ${num(g.end, 1)} ms`)}</title></rect>`);
  }
  parts.push(`<line class="cft-end" x1="${x(tr.wall).toFixed(1)}" x2="${x(tr.wall).toFixed(1)}" y1="${top - 4}" y2="${top + T * ROW + 2}"/>`);
  // distribution strip: simulated over all phases, then measured
  const meas = MEASURED[p.measured]?.walls ?? [];
  const rows: [string, number[], string][] = [
    ["simulated", sim, "cft-dot-sim"],
    ["measured", meas, "cft-dot-meas"],
  ];
  rows.forEach(([label, xs, cls], k) => {
    const y = strip0 + k * 22;
    parts.push(`<text class="cft-rowlabel" x="${LEFT - 8}" y="${y + 4}">${label}</text>`);
    parts.push(`<line class="cft-guide" x1="${LEFT}" x2="${W - RIGHT}" y1="${y}" y2="${y}"/>`);
    for (const v of xs) parts.push(`<circle class="${cls}" cx="${x(Math.min(v, axis)).toFixed(1)}" cy="${y}" r="2.6"/>`);
    if (xs.length) {
      const p50 = quantile(xs, 0.5), p90 = quantile(xs, 0.9);
      parts.push(`<line class="cft-q" x1="${x(p50).toFixed(1)}" x2="${x(p50).toFixed(1)}" y1="${y - 7}" y2="${y + 7}"><title>p50 ${ms(p50)}</title></line>`);
      parts.push(`<line class="cft-q" x1="${x(p90).toFixed(1)}" x2="${x(p90).toFixed(1)}" y1="${y - 7}" y2="${y + 7}"><title>p90 ${ms(p90)}</title></line>`);
    }
  });
  parts.push(`<circle class="cft-now" cx="${x(tr.wall).toFixed(1)}" cy="${strip0}" r="5"><title>this start phase: ${ms(tr.wall)}</title></circle>`);
  return `<svg class="cft-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`CFS bandwidth timeline, ${p.title}`)}">${parts.join("")}</svg>`;
}

export function readoutHtml(s: FigState): string {
  const p = PRESETS[s.preset];
  const tr = simulate(p.config, s.phase);
  const { sim } = overPhases(p);
  const meas = MEASURED[p.measured];
  const unl = p.config.work;
  const thr = tr.throttledPeriods ? `throttled in ${tr.throttledPeriods} period${tr.throttledPeriods > 1 ? "s" : ""}` : "never throttled";
  const m = meas ? `measured p50 ${ms(quantile(meas.walls, 0.5))}, p90 ${ms(quantile(meas.walls, 0.9))}` : "";
  return `This burst ends after <b>${ms(tr.wall)}</b> (${esc(thr)}; ${ms(unl)} without a limit). Over all start phases: simulated p50 ${ms(quantile(sim, 0.5))}, p90 ${ms(quantile(sim, 0.9))}; ${m}.`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const p = PRESETS[s.preset];
  const c = p.config;
  const caption = props.caption ?? `Simulation of CFS bandwidth control: ${c.threads} threads each need ${c.work} ms of CPU under ${p.title}. Bars show when each thread runs (blue) and is throttled (orange); dashed lines are period refills. The strip compares wall times over 100 start phases (simulated) with 90 requests measured on Linux 6.18.`;
  const step = c.period / 100;
  return `<figure class="cft" data-state="${esc(JSON.stringify(s))}">
<div class="cft-controls">
<span class="cft-title">${esc(p.title)}</span>
<label class="cft-slider">burst starts <input type="range" name="phase" min="0" max="${c.period - step}" step="${step}" value="${s.phase}" disabled/> <output name="phase">${ms(s.phase)}</output> after a refill</label>
</div>
<div data-part="chart">${chartHtml(s)}</div>
<p class="cft-readout" data-part="readout">${readoutHtml(s)}</p>
<div class="cft-legend"><span><i class="cft-key cft-key-run"></i>running</span><span><i class="cft-key cft-key-throttled"></i>throttled</span><span><i class="cft-key cft-key-refill"></i>quota refill</span><span><i class="cft-key cft-key-sim"></i>simulated, one dot per start phase</span><span><i class="cft-key cft-key-meas"></i>measured, one dot per request</span></div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
