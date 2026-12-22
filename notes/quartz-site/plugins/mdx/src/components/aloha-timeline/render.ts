// Markup for the ALOHA vulnerable-period figure: one sampled run of the other
// stations' frames on a timeline, and one orange frame the reader places. The
// figure shades the orange frame's vulnerable period, marks the frames that
// start inside it, and draws under the axis every start time at which a frame
// would get through. The build renders the preset; the client redraws the
// same parts from these functions as the frame moves.

import { esc, num } from "../../shared/format";
import { hits, lanes, LOADS, LONG, longRun, others, safeIntervals, safeShare, survival, vulnerable, type Mode } from "./model";

export interface Props {
  mode?: unknown;
  load?: unknown;
  seed?: unknown;
  /** Start of the orange frame, in frame times. */
  at?: unknown;
}

export interface State {
  mode: Mode;
  /** index into LOADS */
  li: number;
  seed: number;
  /** start of the orange frame */
  t: number;
}

export const W = 600;
export const W_NARROW = 380;
/** A plot narrower than this many pixels redraws with the narrow coordinates;
 * style.scss reserves the narrow drawing's height below the same width. */
export const NARROW_PX = 465;

export const spanFor = (width: number): number => (width < 500 ? 10 : 16);

const f1 = (v: number): string => v.toFixed(1);
const NAME: Record<Mode, string> = { pure: "Pure ALOHA", slotted: "Slotted ALOHA" };

/** Keeps the orange frame inside the window, on a slot boundary when slotted. */
export function place(mode: Mode, t: number, span: number): number {
  const c = Math.min(Math.max(t, 0), span - 1);
  return mode === "slotted" ? Math.round(c) : Math.round(c * 20) / 20;
}

export function initialState(props: Props): State {
  const mode: Mode = props.mode === "slotted" ? "slotted" : "pure";
  const want = Number(props.load);
  const target = Number.isFinite(want) ? want : 0.5;
  let li = 0;
  LOADS.forEach((g, i) => {
    if (Math.abs(g - target) < Math.abs(LOADS[li] - target)) li = i;
  });
  const seed = Number(props.seed);
  const at = Number(props.at);
  return { mode, li, seed: Number.isFinite(seed) ? seed : 2, t: place(mode, Number.isFinite(at) ? at : 2, spanFor(W)) };
}

/** The other frames that overlap the window [0, span), from a run with margins so edge frames are drawn. */
export function windowStarts(s: State, span: number): number[] {
  return others(s.mode, LOADS[s.li], -2, span + 1, s.seed);
}

// ---- timeline ----------------------------------------------------------------

const L = 8;
const R = 8;
const T = 6;
const ME = 20; // height of the orange frame's lane
const GAP = 10;
const BAND = 78; // the other frames
const AXIS = T + ME + GAP + BAND + 4;
const STRIP = AXIS + 20;
export const H = STRIP + 30;

export function timeline(s: State, width: number = W): string {
  const span = spanFor(width);
  const t = place(s.mode, s.t, span);
  const x = (v: number): number => L + (v / span) * (width - L - R);
  const clipX = (v: number): number => Math.min(Math.max(x(v), L), width - R);
  const starts = windowStarts(s, span);
  const shown = starts.map((u, i) => [u, i] as const).filter(([u]) => u > -1 && u < span);
  const lane = lanes(shown.map(([u]) => u));
  const nLanes = Math.max(1, ...lane.map((l) => l + 1));
  const laneH = Math.min(18, BAND / nLanes);
  const hit = new Set(hits(s.mode, t, starts));
  const [v0, v1] = vulnerable(s.mode, t);
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="atl-timeline"${width === W ? ` style="--atl-narrow:${W_NARROW} / ${H}"` : ""} role="img" aria-label="${esc(ariaText(s, span))}">`,
    `<rect class="atl-bg" data-part="track" x="${L}" y="${T}" width="${width - L - R}" height="${AXIS - T}"/>`,
    `<rect class="atl-vuln" x="${f1(clipX(v0))}" y="${T - 2}" width="${f1(clipX(v1) - clipX(v0))}" height="${AXIS - T + 2}"/>`,
  ];
  for (let k = 0; k <= span; k++) {
    const cls = s.mode === "slotted" ? "atl-slot" : "atl-tickline";
    out.push(`<line class="${cls}" x1="${f1(x(k))}" x2="${f1(x(k))}" y1="${T + ME + GAP}" y2="${AXIS}"/>`);
    if (k % 2 === 0) out.push(`<text class="atl-tick" x="${f1(x(k))}" y="${AXIS + 13}" text-anchor="middle">${k}</text>`);
  }
  // Frames cut by the window's edges are drawn clipped to it.
  shown.forEach(([u, i], j) => {
    const y = T + ME + GAP + BAND - (lane[j] + 1) * laneH;
    const x0 = Math.max(x(u) + 0.75, L);
    const x1 = Math.min(x(u + 1) - 0.75, width - R);
    out.push(`<rect class="${hit.has(i) ? "atl-hit" : "atl-other"}" x="${f1(x0)}" y="${f1(y + 1)}" width="${f1(Math.max(x1 - x0, 0))}" height="${f1(Math.max(laneH - 2, 2))}" rx="2"/>`);
  });
  out.push(`<line class="atl-axis" x1="${L}" x2="${width - R}" y1="${AXIS}" y2="${AXIS}"/>`);
  // The orange frame, which the client makes draggable.
  const ok = hit.size === 0;
  out.push(
    `<g class="atl-me ${ok ? "atl-me-ok" : "atl-me-bad"}" data-part="me"><rect x="${f1(x(t) + 0.75)}" y="${T}" width="${f1(x(t + 1) - x(t) - 1.5)}" height="${ME}" rx="3"/>` +
      `<path class="atl-grip" d="M${f1(x(t + 0.5) - 4)},${T + 6}v8M${f1(x(t + 0.5))},${T + 6}v8M${f1(x(t + 0.5) + 4)},${T + 6}v8"/></g>`,
  );
  // Safe start times under the axis.
  out.push(`<rect class="atl-strip-bg" x="${L}" y="${STRIP}" width="${width - L - R}" height="7"/>`);
  for (const [a, b] of safeIntervals(s.mode, starts, 0, span)) {
    out.push(`<rect class="atl-safe" x="${f1(x(a))}" y="${STRIP}" width="${f1(Math.max(x(b) - x(a), 0.8))}" height="7"/>`);
  }
  out.push(`<line class="atl-pin" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${STRIP - 3}" y2="${STRIP + 10}"/>`);
  out.push(`<text class="atl-axis-label" x="${L}" y="${H - 3}">safe start times</text>`);
  out.push(`<text class="atl-axis-label" x="${width - R}" y="${H - 3}" text-anchor="end">time, in frame times</text>`);
  out.push(`</svg>`);
  return out.join("");
}

function ariaText(s: State, span: number): string {
  return `${NAME[s.mode]} at load ${LOADS[s.li]}: ${span} frame times of other stations' frames, an orange frame starting at ${num(place(s.mode, s.t, span), 2)}, and its vulnerable period shaded. ${statusText(s, span)}`;
}

// ---- readout -------------------------------------------------------------------

export function statusText(s: State, span: number): string {
  const t = place(s.mode, s.t, span);
  const n = hits(s.mode, t, windowStarts(s, span)).length;
  const at = s.mode === "slotted" ? `in slot ${t}` : `at ${num(t, 2)}`;
  if (n === 0) return `The orange frame starts ${at}; no other frame starts in its vulnerable period, so it gets through.`;
  return `The orange frame starts ${at}; ${n} other frame${n === 1 ? " starts" : "s start"} in its vulnerable period, and all ${n + 1} are lost.`;
}

export function readout(s: State, width: number = W): string {
  const span = spanFor(width);
  const G = LOADS[s.li];
  const here = safeShare(s.mode, windowStarts(s, span), 0, span);
  const long = longRun(s.mode, G, s.seed);
  const p = survival(s.mode, G);
  const formula = s.mode === "pure" ? "e<sup>−2G</sup>" : "e<sup>−G</sup>";
  return (
    `<p class="atl-status">${esc(statusText(s, span))}</p>` +
    `<div class="atl-cells">` +
    `<span class="atl-cell"><span>safe start times, this window</span><b>${num(100 * here, 0)}%</b></span>` +
    `<span class="atl-cell"><span>over ${LONG.toLocaleString("en-US")} frame times</span><b>${num(100 * long, 1)}%</b></span>` +
    `<span class="atl-cell"><span>${formula} at G = ${num(G, 2)}</span><b>${num(100 * p, 1)}%</b></span>` +
    `<span class="atl-cell"><span>S = G · ${formula}</span><b>${num(G * p, 3)}</b></span>` +
    `</div>`
  );
}

// ---- controls and figure -------------------------------------------------------

export function controls(s: State): string {
  const modes = (["pure", "slotted"] as Mode[])
    .map((m) => `<button type="button" name="mode" value="${m}" aria-pressed="${s.mode === m}" disabled>${NAME[m]}</button>`)
    .join("");
  const loads = LOADS.map((g, i) => `<option value="${i}"${i === s.li ? " selected" : ""}>${num(g, 2)}</option>`).join("");
  return (
    `<div class="atl-modes" role="group" aria-label="Protocol">${modes}</div>` +
    `<label class="atl-load">other stations' load G <select name="load" disabled>${loads}</select></label>`
  );
}

export const CAPTION =
  "Simulation of the infinite-population model: the other stations' attempts arrive as a Poisson process with G attempts per frame time, and every frame lasts one frame time. Under slotted ALOHA the same arrivals wait for the next slot boundary. The shaded band is the orange frame's vulnerable period: a frame starting inside it overlaps the orange frame. Green marks the start times at which a frame overlaps nothing.";

export function render(props: Props = {}): string {
  const s = initialState(props);
  return (
    `<figure class="atl" data-mode="${s.mode}" data-load="${LOADS[s.li]}" data-seed="${s.seed}" data-at="${s.t}">` +
    `<form class="atl-controls">${controls(s)}</form>` +
    `<div class="atl-plot" data-part="timeline">${timeline(s)}</div>` +
    `<div class="atl-readout" data-part="readout" aria-live="polite">${readout(s)}</div>` +
    `<figcaption>${esc(CAPTION)}</figcaption></figure>`
  );
}
