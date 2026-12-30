// The minute in which the recorded process changes its behaviour, with the
// timeout an adaptive detector sets after every heartbeat.

import { timeouts, windowStats, zForPhi } from "../Silences/model.ts";
import { gaps, starts } from "../Silences/render.ts";

/** Heartbeats that fill the window before the detector is judged. */
export const FULL = 1000;
/** The stretch drawn, in ms from the first heartbeat. */
export const FROM = 172_000;
export const TO = 206_000;
export const FLOOR = 50;
export const START = { phi: 8, floor: false };
export type State = typeof START;

const stats = windowStats(starts, FULL);
const JUDGED = gaps.length - FULL;

export interface Replay {
  /** The timeout in force after heartbeat FULL + i. */
  tau: Float64Array;
  /** Heartbeats after which it raised a false alarm. */
  alarms: number[];
  /** Those of them that are drawn. */
  here: number;
  /** The median timeout while the process was quiet, before the workload. */
  quiet: number;
}

export function replay({ phi, floor }: State): Replay {
  const tau = timeouts("phiNormal", phi, stats, FULL, floor ? FLOOR : 0);
  const alarms: number[] = [];
  const quiet: number[] = [];
  for (let k = FULL; k < gaps.length; k++) {
    if (gaps[k] > tau[k - FULL]) alarms.push(k);
    if (starts[k] < 180_000) quiet.push(tau[k - FULL]);
  }
  quiet.sort((a, b) => a - b);
  return { tau, alarms, here: alarms.filter((k) => starts[k] >= FROM && starts[k] < TO).length, quiet: quiet[quiet.length >> 1] };
}

export interface Shape {
  name: "wide" | "narrow";
  width: number;
  left: number;
  right: number;
}
export const SHAPES: Shape[] = [
  { name: "wide", width: 656, left: 34, right: 650 },
  { name: "narrow", width: 342, left: 30, right: 338 },
];
const TOP = 24;
const FOOT = 268;
const HEIGHT = 306;
const MAX = 620;
const y = (ms: number): number => FOOT - ((FOOT - TOP) * Math.min(ms, MAX)) / MAX;
const f = (n: number): string => n.toFixed(1);
const first = starts.findIndex((t) => t >= FROM);
const last = starts.findIndex((t) => t >= TO);

export function movingSvg(s: Shape, r: Replay): string {
  const x = (t: number) => s.left + ((s.right - s.left) * (t - FROM)) / (TO - FROM);
  let line = "";
  let over = "";
  for (let k = first; k < last; k++) {
    const at = r.tau[k - FULL];
    line += `${line ? "L" : "M"}${f(x(starts[k]))} ${f(y(at))}H${f(x(starts[k + 1]))}`;
    if (gaps[k] > at) over += `M${f(x(starts[k]))} ${f(y(at))}V${f(y(gaps[k]))}`;
  }
  const a = r.tau[first - FULL];
  const b = r.tau[last - 1 - FULL];
  return `<path class="ch-over" d="${over}"/><path class="ch-line" d="${line}"/>
<text class="ch-tag" x="${s.left + 6}" y="${f(y(a) - 8)}">${s.name === "wide" ? "timeout " : ""}${Math.round(a)} ms</text>
<text class="ch-tag" x="${s.right}" y="${f(y(b) - 8)}" text-anchor="end">${Math.round(b)} ms</text>`;
}

function stillSvg(s: Shape): string {
  const x = (t: number) => s.left + ((s.right - s.left) * (t - FROM)) / (TO - FROM);
  let needles = "";
  for (let k = first; k < last; k++) needles += `M${f(x(starts[k]))} ${FOOT}V${f(y(gaps[k]))}`;
  const rows = [0, 200, 400, 600].map((v) => `<path class="ch-grid" d="M${s.left} ${f(y(v))}H${s.right}"/><text x="${s.left - 6}" y="${f(y(v) + 4)}" text-anchor="end">${v}</text>`).join("");
  const ticks = [180, 190, 200].map((t) => `<text x="${f(x(t * 1000))}" y="${FOOT + 17}" text-anchor="middle">3:${String(t - 180).padStart(2, "0")}</text>`).join("");
  return `<rect class="ch-work" x="${f(x(180_000))}" y="${TOP}" width="${f(s.right - x(180_000))}" height="${FOOT - TOP}"/>
<text x="${f(x(180_000))}" y="${TOP - 9}">garbage collector busy</text><text x="${s.left}" y="${FOOT + 34}">each silence, in ms${s.name === "wide" ? "" : ", and the timeout as a line"}</text>${rows}${ticks}<path class="ch-needle ch-${s.name}-needle" d="${needles}"/>`;
}

const power = (phi: number): string => (phi <= 6 ? (10 ** phi).toLocaleString("en-US") : `10<sup>${phi}</sup>`);

export function scoreHtml(state: State, r: Replay): string {
  const n = r.alarms.length;
  return `Expected: one false alarm in ${power(state.phi)} heartbeats. Raised: <b>${n}</b> in the ${JUDGED.toLocaleString("en-US")} after the first thousand${n ? `, ${r.here === n ? (n === 1 ? "drawn here" : "all drawn here") : `${r.here} of them drawn here`}` : ""}.`;
}

export const phiText = (phi: number): string => `${phi}, ${zForPhi(phi).toFixed(1)} standard deviations`;

export function render(): string {
  const r = replay(START);
  const plots = SHAPES.map((s) => `<svg class="ch-${s.name}" viewBox="0 0 ${s.width} ${HEIGHT}" aria-hidden="true">${stillSvg(s)}<g data-part="moving-${s.name}">${movingSvg(s, r)}</g></svg>`).join("");
  return `${plots}
<p class="ch-score" data-part="score" aria-live="polite">${scoreHtml(START, r)}</p>
<div class="ch-set"><label class="ch-phi"><span>Φ</span> <input type="range" name="phi" min="1" max="16" step="1" value="${START.phi}" disabled> <output data-part="phi-now">${START.phi}</output></label>
<label class="ch-floor"><input type="checkbox" name="floor" disabled> assume a standard deviation of ${FLOOR} ms or more</label></div>`;
}
