// Markup for the pre-copy migration figure: pages left to send against time
// on a log scale, the simulation as a stepped line (pages dirty at the start
// of each round), the measured QEMU run as dots, the stop threshold as a
// dashed line, and a table setting the simulation beside the measured run.
// The build draws the preset; the client redraws from the same functions.

import { esc, num } from "../../shared/format";
import { MEASURED, type Measured } from "./data";
import { B, calibrateRate, DOWNTIME_S, LIMIT_S, simulate, W, type Pattern, type Result, type Writer } from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

export interface State {
  rate: number;
  pattern: Pattern;
  autoConverge: boolean;
  writer: Writer;
}

export const PRESETS = ["r4000", "r8000", "r12000", "r12000ac", "hot12000"] as const;
export type PresetName = (typeof PRESETS)[number];
export const RATE_MAX = 12000;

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

export function presetName(p: unknown): PresetName {
  return (PRESETS as readonly string[]).includes(String(p)) ? (p as PresetName) : "r4000";
}

export function presetState(name: PresetName): State {
  const m = MEASURED[name];
  // The measured writer is paced by the wall clock, so every preset starts with that writer.
  return { rate: Math.min(RATE_MAX, presetRate(name)), pattern: m.pattern, autoConverge: m.autoConverge, writer: "wall" };
}

export const sameState = (a: State, b: State) =>
  a.rate === b.rate && a.pattern === b.pattern && a.autoConverge === b.autoConverge && (!a.autoConverge || a.writer === b.writer);

export const run = (s: State): Result =>
  simulate({ rate: s.rate, pattern: s.pattern, autoConverge: s.autoConverge, writer: s.writer });

/** Integer with thousands separators, independent of the locale. */
export const int = (v: number) => {
  const r = Math.round(v);
  return (r < 0 ? "−" : "") + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};
const secs = (v: number) => `${num(v, v >= 100 ? 0 : 1)} s`;

// Chart geometry.
export const CW = 640;
export const CH = 280;
const M = { left: 60, right: 14, top: 12, bottom: 38 };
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

export function chart(s: State, measured: Measured, dim: boolean): string {
  const res = run(s);
  const p: string[] = [];
  for (let t = 0; t <= LIMIT_S; t += 25) {
    const xx = f1(x(t));
    p.push(`<line class="ps-grid" x1="${xx}" x2="${xx}" y1="${M.top}" y2="${CH - M.bottom}"/>`);
    p.push(`<text class="ps-tick" x="${xx}" y="${CH - M.bottom + 15}" text-anchor="middle">${t}</text>`);
  }
  for (const v of [100, 1000, 10000, W]) {
    const yy = f1(y(v));
    p.push(`<line class="ps-grid" x1="${M.left}" x2="${CW - M.right}" y1="${yy}" y2="${yy}"/>`);
    p.push(`<text class="ps-tick" x="${M.left - 6}" y="${f1(y(v) + 4)}" text-anchor="end">${int(v)}</text>`);
  }
  p.push(`<line class="ps-axisline" x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${CH - M.bottom}"/>`);
  p.push(`<text class="ps-axis" x="${(M.left + CW - M.right) / 2}" y="${CH - 4}" text-anchor="middle">time since migration start (s)</text>`);
  const thr = f1(y(res.threshold));
  p.push(`<line class="ps-thr" x1="${M.left}" x2="${CW - M.right}" y1="${thr}" y2="${thr}"/>`);
  p.push(`<text class="ps-thr-label" x="${CW - M.right - 4}" y="${f1(y(res.threshold) - 5)}" text-anchor="end">stop threshold ${int(res.threshold)}</text>`);
  const dots = measured.traj
    .filter(([t]) => t <= LIMIT_S)
    .map(([t, rem]) => `<circle cx="${f1(x(t))}" cy="${f1(y(rem))}" r="2.4"/>`)
    .join("");
  p.push(`<g class="ps-meas${dim ? " ps-dim" : ""}">${dots}</g>`);
  p.push(`<path class="ps-sim" d="${simPath(res)}"/>`);
  if (!res.converged) {
    p.push(`<text class="ps-note" x="${CW - M.right - 4}" y="${CH - M.bottom - 8}" text-anchor="end">simulation: does not converge in ${LIMIT_S} s</text>`);
  }
  const label = res.converged
    ? `Simulated pre-copy at ${int(s.rate)} pages per second: converges after ${res.rounds.length} rounds in ${secs(res.totalS)}.`
    : `Simulated pre-copy at ${int(s.rate)} pages per second: does not converge within ${LIMIT_S} s.`;
  return `<svg class="ps-chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(label)}">${p.join("")}</svg>`;
}

export function readout(s: State, m: Measured): string {
  const res = run(s);
  const meas = (v: number | null, f: (v: number) => string) => (v === null ? "–" : f(v));
  const rows: [string, string, string][] = [
    [
      "Outcome",
      res.converged ? "converges" : `does not converge in ${LIMIT_S} s`,
      (m.status === "completed" ? "completed" : `timed out at ${LIMIT_S} s`) + ` (${m.completedSeeds} of ${m.seeds} runs completed)`,
    ],
    ["Total time", res.converged ? secs(res.totalS) : "–", meas(m.totalS, secs)],
    [
      "Rounds / bitmap syncs",
      `${int(res.rounds.length)} rounds${res.converged ? "" : ` by ${LIMIT_S} s`}`,
      `${int(m.syncs)} syncs${m.syncsAtLimit ? ` by ${LIMIT_S} s` : ""}`,
    ],
    ["Data sent", `${int(res.sentMB)} MB`, meas(m.sentMB, (v) => `${int(v)} MB`)],
    ["Downtime", res.converged ? `${int(res.downtimeS * 1000)} ms` : "–", meas(m.downtimeMs, (v) => `${int(v)} ms`)],
  ];
  if (s.autoConverge || m.autoConverge) {
    rows.push(["Peak throttle", s.autoConverge ? `${res.maxThrottle}%` : "off", m.autoConverge ? `${m.maxThrottle}%` : "off"]);
  }
  const what = `${int(m.rate)} writes/s${m.pattern === "hot" ? ", hot set" : ""}${m.autoConverge ? ", auto-converge" : ""}`;
  const head = `<tr><th></th><th>Simulation</th><th>Measured QEMU (${esc(what)})</th></tr>`;
  const body = rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("");
  return `<table class="ps-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

export function note(name: PresetName): string {
  const m = MEASURED[name];
  return `Preset rate ${int(presetRate(name))} pages/s, calibrated from QEMU's measured dirty rate (${int(m.qemuDirtyRate)} pages/s, averaged over each sync period) for a writer set to ${int(m.rate)} writes/s.`;
}

export const rateText = (r: number) => `${int(r)} pages/s`;

const pressed = (b: boolean) => `aria-pressed="${b}"`;

export function controls(s: State): string {
  return (
    `<label class="ps-slider"><span>Write rate <output name="rate-out">${rateText(s.rate)}</output></span>` +
    `<input type="range" name="rate" min="0" max="${RATE_MAX}" step="1" value="${s.rate}" disabled></label>` +
    `<div class="ps-buttons">` +
    `<div class="ps-group" role="group" aria-label="Write pattern">` +
    `<button type="button" name="uniform" ${pressed(s.pattern === "uniform")} disabled>Uniform</button>` +
    `<button type="button" name="hot" ${pressed(s.pattern === "hot")} disabled>Hot set</button></div>` +
    `<button type="button" name="ac" ${pressed(s.autoConverge)} disabled>Auto-converge</button>` +
    `<div class="ps-group" role="group" aria-label="Writer" data-part="writer"${s.autoConverge ? "" : " hidden"}>` +
    `<button type="button" name="cpu" ${pressed(s.writer === "cpu")} disabled>CPU-bound writer</button>` +
    `<button type="button" name="wall" ${pressed(s.writer === "wall")} disabled>Wall-clock writer</button></div>` +
    `</div>`
  );
}

export const LEGEND =
  `<span class="ps-key ps-key-sim">simulation: pages dirty at the start of each round</span>` +
  `<span class="ps-key ps-key-meas">measured: pages QEMU still had to send</span>` +
  `<span class="ps-key ps-key-thr">stop threshold</span>`;

export const CAPTION =
  `Simulation of pre-copy rounds, computed in the page from expected values: ${int(W)} pages (256 MiB) written at random pages, ` +
  `a link of ${int(B)} pages/s (32 MiB/s), a ${int(DOWNTIME_S * 1000)} ms downtime limit, so the guest stops once the pages dirtied in a round fit in ${int(B * DOWNTIME_S)} pages. ` +
  `The hot set is 10% of the pages receiving 90% of the writes. Auto-converge follows QEMU 8.2's defaults: throttle 20%, then +10 points, up to 99%. ` +
  `Dots are a QEMU 8.2.2 migration of a 1 GiB TCG guest at the same bandwidth and limit; its first pass also covers the rest of guest memory, so it runs past 8 s and its points start above the chart.`;

export function render(props: Props): string {
  const name = presetName(props.preset);
  const s = presetState(name);
  const m = MEASURED[name];
  const caption = typeof props.caption === "string" && props.caption ? props.caption : CAPTION;
  return [
    `<figure class="ps" data-preset="${name}">`,
    `<div class="ps-controls">${controls(s)}</div>`,
    `<div class="ps-legend" aria-hidden="true">${LEGEND}</div>`,
    `<div class="ps-plot" data-part="chart">${chart(s, m, false)}</div>`,
    `<p class="ps-calib">${esc(note(name))}</p>`,
    `<div class="ps-readout" data-part="readout" aria-live="polite">${readout(s, m)}</div>`,
    `<figcaption>${esc(caption)}</figcaption>`,
    `</figure>`,
  ].join("");
}
