// Markup for the pre-copy migration figure, a static figure computed at build
// time: one small chart per measured setting, each with pages left to send
// against time on a log scale, the simulation as a stepped line (pages dirty
// at the start of each round), the measured QEMU run as dots and the stop
// threshold as a dashed line; a sixth panel runs auto-converge with a
// CPU-bound writer, which was not measured; a table sets the simulated totals
// beside the measured ones. Nothing here runs in the browser.

import { esc, num } from "../../shared/format";
import { MEASURED, type Measured } from "./data";
import { B, calibrateRate, DOWNTIME_S, LIMIT_S, simulate, W, type Pattern, type Result, type Writer } from "./model";

export interface Props {
  caption?: unknown;
}

export interface State {
  rate: number;
  pattern: Pattern;
  autoConverge: boolean;
  writer: Writer;
}

export const PRESETS = ["r4000", "r8000", "r12000", "hot12000", "r12000ac"] as const;
export type PresetName = (typeof PRESETS)[number];

const calibrated = new Map<string, number>();
/** The preset's write rate, calibrated from QEMU's measured dirty rate over the run's own sync times. */
export function presetRate(name: PresetName): number {
  let r = calibrated.get(name);
  if (r === undefined) {
    const m = MEASURED[name];
    r = Math.round(calibrateRate(m.qemuDirtyRate, m.syncTimes, m.pattern));
    calibrated.set(name, r);
  }
  return r;
}

export function presetState(name: PresetName, writer: Writer = "wall"): State {
  const m = MEASURED[name];
  // The measured writer is paced by the wall clock.
  return { rate: presetRate(name), pattern: m.pattern, autoConverge: m.autoConverge, writer };
}

export const run = (s: State): Result =>
  simulate({ rate: s.rate, pattern: s.pattern, autoConverge: s.autoConverge, writer: s.writer });

/** One small chart: a simulated setting and, when one exists, the measured run at the same setting. */
export interface Panel {
  key: string;
  title: string;
  state: State;
  measured: Measured | null;
}

export const PANELS: Panel[] = [
  { key: "r4000", title: "4,000 writes/s", state: presetState("r4000"), measured: MEASURED.r4000 },
  { key: "r8000", title: "8,000 writes/s", state: presetState("r8000"), measured: MEASURED.r8000 },
  { key: "r12000", title: "12,000 writes/s", state: presetState("r12000"), measured: MEASURED.r12000 },
  { key: "hot12000", title: "12,000 writes/s, hot set", state: presetState("hot12000"), measured: MEASURED.hot12000 },
  { key: "r12000ac", title: "12,000 writes/s, auto-converge", state: presetState("r12000ac"), measured: MEASURED.r12000ac },
  { key: "r12000ac-cpu", title: "12,000 writes/s, auto-converge, CPU-bound writer", state: presetState("r12000ac", "cpu"), measured: null },
];

/** Integer with thousands separators, independent of the locale. */
export const int = (v: number) => {
  const r = Math.round(v);
  return (r < 0 ? "−" : "") + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};

const secs = (v: number) => `${num(v, v >= 100 ? 0 : 1)} s`;

// Panel geometry.
export const CW = 320;
export const CH = 200;
const M = { left: 44, right: 8, top: 10, bottom: 30 };
const YMIN = 100;
const YMAX = W;
const PW = CW - M.left - M.right;
const PH = CH - M.top - M.bottom;
const x = (t: number) => M.left + (Math.min(Math.max(t, 0), LIMIT_S) / LIMIT_S) * PW;
const y = (v: number) => {
  const c = Math.min(Math.max(v, YMIN), YMAX);
  return M.top + ((Math.log(YMAX) - Math.log(c)) / (Math.log(YMAX) - Math.log(YMIN))) * PH;
};
const f1 = (v: number) => v.toFixed(1);

/** The simulation's stepped line: D_i held through round i, then the stop-and-copy. */
export function simPath(res: Result): string {
  const parts = [`M${f1(x(0))} ${f1(y(res.rounds[0].pages))}`];
  for (let i = 0; i < res.rounds.length; i++) {
    const r = res.rounds[i];
    if (r.start >= LIMIT_S) break;
    parts.push(`H${f1(x(r.end))}`);
    if (r.end >= LIMIT_S) break;
    const next = i + 1 < res.rounds.length ? res.rounds[i + 1].pages : res.finalPages;
    parts.push(`V${f1(y(next))}`);
  }
  if (res.converged) parts.push(`H${f1(x(res.totalS))}V${f1(y(YMIN))}`);
  return parts.join("");
}

/** Start times of the rounds at which the simulated throttle changes, with the new percentage. */
export function throttleSteps(res: Result): { t: number; pct: number }[] {
  const out: { t: number; pct: number }[] = [];
  let last = 0;
  for (const r of res.rounds) {
    if (r.throttle !== last && r.start < LIMIT_S) out.push({ t: r.start, pct: r.throttle });
    last = r.throttle;
  }
  return out;
}

export function chart(p: Panel): string {
  const res = run(p.state);
  const o: string[] = [];
  for (let t = 0; t <= LIMIT_S; t += 50) {
    const xx = f1(x(t));
    o.push(`<line class="pcs-grid" x1="${xx}" x2="${xx}" y1="${M.top}" y2="${CH - M.bottom}"/>`);
    o.push(`<text class="pcs-tick" x="${xx}" y="${CH - M.bottom + 14}" text-anchor="middle">${t}</text>`);
  }
  for (const v of [100, 1000, 10000]) {
    const yy = f1(y(v));
    o.push(`<line class="pcs-grid" x1="${M.left}" x2="${CW - M.right}" y1="${yy}" y2="${yy}"/>`);
    o.push(`<text class="pcs-tick" x="${M.left - 5}" y="${f1(y(v) + 4)}" text-anchor="end">${int(v)}</text>`);
  }
  o.push(`<text class="pcs-tick" x="${M.left - 5}" y="${f1(y(W) + 8)}" text-anchor="end">${int(W)}</text>`);
  o.push(`<line class="pcs-axisline" x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${CH - M.bottom}"/>`);
  o.push(`<text class="pcs-axis" x="${(M.left + CW - M.right) / 2}" y="${CH - 3}" text-anchor="middle">seconds since migration start</text>`);
  const thr = f1(y(res.threshold));
  o.push(`<line class="pcs-thr" x1="${M.left}" x2="${CW - M.right}" y1="${thr}" y2="${thr}"/>`);
  if (p.measured) {
    const dots = p.measured.traj
      .filter(([t]) => t <= LIMIT_S)
      .map(([t, rem]) => `<circle cx="${f1(x(t))}" cy="${f1(y(rem))}" r="1.9"/>`)
      .join("");
    o.push(`<g class="pcs-meas">${dots}</g>`);
  }
  o.push(`<path class="pcs-sim" d="${simPath(res)}"/>`);
  if (p.state.autoConverge) {
    for (const s of throttleSteps(res)) {
      const xx = f1(x(s.t));
      o.push(`<line class="pcs-throttle" x1="${xx}" x2="${xx}" y1="${CH - M.bottom - 7}" y2="${CH - M.bottom}"/>`);
    }
    o.push(`<text class="pcs-note pcs-note-thr" x="${CW - M.right - 3}" y="${CH - M.bottom - 10}" text-anchor="end">throttle steps to ${res.maxThrottle}%</text>`);
  }
  if (!res.converged) {
    o.push(`<text class="pcs-note" x="${CW - M.right - 3}" y="${M.top + 12}" text-anchor="end">simulation: no convergence in ${LIMIT_S} s</text>`);
  }
  const label = res.converged
    ? `${p.title}: the simulation at ${int(p.state.rate)} pages per second converges after ${res.rounds.length} rounds in ${secs(res.totalS)}.`
    : `${p.title}: the simulation at ${int(p.state.rate)} pages per second does not converge within ${LIMIT_S} s.`;
  return `<svg class="pcs-chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(label)}">${o.join("")}</svg>`;
}

export function panel(p: Panel): string {
  const sub = `simulated at ${int(p.state.rate)} pages/s${p.measured ? "" : "; not measured"}`;
  return `<div class="pcs-panel" data-panel="${p.key}"><p class="pcs-ptitle"><b>${esc(p.title)}</b> <span>${esc(sub)}</span></p>${chart(p)}</div>`;
}

export function simText(res: Result): string {
  if (!res.converged) return `no convergence in ${LIMIT_S} s (${int(res.rounds.length)} rounds)`;
  return `${secs(res.totalS)}, ${int(res.rounds.length)} rounds, ${int(res.downtimeS * 1000)} ms down${res.maxThrottle ? `, throttle ${res.maxThrottle}%` : ""}`;
}

export function measText(m: Measured | null): string {
  if (!m) return "not measured";
  const runs = `${m.completedSeeds} of ${m.seeds} runs completed`;
  if (m.status !== "completed" || m.totalS === null) return `timed out at ${LIMIT_S} s (${runs})`;
  return `${secs(m.totalS)}, ${int(m.syncs)} syncs, ${int(m.downtimeMs ?? 0)} ms down${m.autoConverge ? `, throttle ${m.maxThrottle}%` : ""} (${runs})`;
}

export function table(): string {
  const head = `<tr><th>Setting</th><th>Simulation</th><th>Measured QEMU, run shown</th></tr>`;
  const body = PANELS.map((p) => `<tr><td>${esc(p.title)}</td><td>${esc(simText(run(p.state)))}</td><td>${esc(measText(p.measured))}</td></tr>`).join("");
  return `<table class="pcs-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

export const LEGEND =
  `<span class="pcs-key pcs-key-sim">simulation: pages dirty at the start of each round</span>` +
  `<span class="pcs-key pcs-key-meas">measured: pages QEMU still had to send</span>` +
  `<span class="pcs-key pcs-key-thr">stop threshold, ${int(B * DOWNTIME_S)} pages</span>`;

export const CAPTION =
  `Simulation of pre-copy rounds from expected values: ${int(W)} pages (256 MiB) written at random pages, ` +
  `a link of ${int(B)} pages/s (32 MiB/s) and a ${int(DOWNTIME_S * 1000)} ms downtime limit, so the guest stops once the pages dirtied in a round fit in ${int(B * DOWNTIME_S)} pages. ` +
  `Each simulated rate is calibrated from QEMU's measured dirty rate for that run. The hot set is 10% of the pages receiving 90% of the writes. Auto-converge follows QEMU 8.2's defaults (throttle 20%, then +10 points, up to 99%); ticks on the time axis mark the simulated throttle steps. ` +
  `Dots are a QEMU 8.2.2 migration of a 1 GiB TCG guest at the same bandwidth and limit; its first pass also covers the rest of guest memory, so its points start after 8 s.`;

export function render(props: Props = {}): string {
  const caption = typeof props.caption === "string" && props.caption ? props.caption : CAPTION;
  return [
    `<figure class="pcs" aria-label="Simulated and measured pre-copy migrations at six settings">`,
    `<div class="pcs-legend" aria-hidden="true">${LEGEND}</div>`,
    `<div class="pcs-grid-panels">${PANELS.map(panel).join("")}</div>`,
    `<div class="pcs-readout">${table()}</div>`,
    `<figcaption>${esc(caption)}</figcaption>`,
    `</figure>`,
  ].join("");
}
