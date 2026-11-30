// Markup for the ALOHA timeline: a window of simulated frames stacked by
// overlap, and the throughput curve with the closed form and a point measured
// from a longer run of the same simulation. The build renders the preset; the
// client redraws the same parts from these functions.

import { esc, num } from "../../shared/format";
import { closed, lanes, LOADS, measure, MEASURE_FRAMES, peak, windowFrames, type Mode } from "./model";

export interface Props {
  mode?: unknown;
  load?: unknown;
  seed?: unknown;
}

export interface State {
  mode: Mode;
  /** index into LOADS */
  li: number;
  seed: number;
}

export const W = 600;
export const W_NARROW = 380;
/** Figures narrower than this many pixels redraw with the narrow coordinates. */
export const NARROW_PX = 500;

const f1 = (v: number): string => v.toFixed(1);
const NAME: Record<Mode, string> = { pure: "Pure ALOHA", slotted: "Slotted ALOHA" };

export function initialState(props: Props): State {
  const mode: Mode = props.mode === "slotted" ? "slotted" : "pure";
  const want = Number(props.load);
  const def = mode === "pure" ? 0.5 : 1;
  const target = Number.isFinite(want) ? want : def;
  let li = 0;
  LOADS.forEach((g, i) => {
    if (Math.abs(g - target) < Math.abs(LOADS[li] - target)) li = i;
  });
  const seed = Number(props.seed);
  return { mode, li, seed: Number.isFinite(seed) ? seed : 2 };
}

export const loadText = (G: number): string => `${num(G, 2)}`;

// ---- timeline ----------------------------------------------------------------

export function timeline(s: State, width: number = W): string {
  const narrow = width < 500;
  const span = narrow ? 10 : 16;
  const G = LOADS[s.li];
  const frames = windowFrames(s.mode, G, span, s.seed);
  const lane = lanes(frames);
  const nLanes = Math.max(1, ...lane.map((l) => l + 1));
  const L = 8;
  const R = 8;
  const T = 6;
  const BAND = 92;
  const H = T + BAND + 30;
  const laneH = Math.min(18, BAND / nLanes);
  const x = (t: number): number => L + (t / span) * (width - L - R);
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="atl-timeline" role="img" aria-label="${esc(
      `${NAME[s.mode]} at offered load ${loadText(G)}: frames over ${span} frame times, stacked where they overlap`,
    )}">`,
  ];
  for (let k = 0; k <= span; k++) {
    const cls = s.mode === "slotted" ? "atl-slot" : "atl-tickline";
    out.push(`<line class="${cls}" x1="${f1(x(k))}" x2="${f1(x(k))}" y1="${T}" y2="${T + BAND + 4}"/>`);
    if (k % 2 === 0) {
      out.push(`<text class="atl-tick" x="${f1(x(k))}" y="${T + BAND + 17}" text-anchor="middle">${k}</text>`);
    }
  }
  // Frames cut by the window's edges are drawn clipped to it.
  frames.forEach((f, i) => {
    const y = T + BAND - (lane[i] + 1) * laneH;
    const cls = f.ok ? "atl-ok" : "atl-bad";
    const x0 = Math.max(x(f.t) + 0.75, L);
    const x1 = Math.min(x(f.t + 1) - 0.75, width - R);
    out.push(
      `<rect class="${cls}" x="${f1(x0)}" y="${f1(y + 1)}" width="${f1(Math.max(x1 - x0, 0))}" height="${f1(Math.max(laneH - 2, 2))}" rx="2"/>`,
    );
  });
  out.push(`<line class="atl-axis" x1="${L}" x2="${width - R}" y1="${T + BAND + 4}" y2="${T + BAND + 4}"/>`);
  out.push(
    `<text class="atl-axis-label" x="${width - R}" y="${H - 1}" text-anchor="end">time, in frame times${s.mode === "slotted" ? " (slot boundaries marked)" : ""}</text>`,
  );
  out.push(`</svg>`);
  return out.join("");
}

export function windowText(s: State, width: number = W): string {
  const span = width < 500 ? 10 : 16;
  const fs = windowFrames(s.mode, LOADS[s.li], span, s.seed).filter((f) => f.t >= 0);
  const ok = fs.filter((f) => f.ok).length;
  const sent = fs.length;
  const fr = (n: number) => `${n} frame${n === 1 ? "" : "s"}`;
  return `${fr(sent)} started in these ${span} frame times; ${ok} got through and ${sent - ok} collided.`;
}

// ---- throughput curve ------------------------------------------------------

const GMAX = 3;
const SMAX = 0.4;

export function curve(s: State, width: number = W): string {
  const narrow = width < 500;
  const L = narrow ? 38 : 44;
  const R = 12;
  const T = 20;
  const H = narrow ? 196 : 206;
  const B = H - 36;
  const x = (g: number): number => L + (g / GMAX) * (width - L - R);
  const y = (v: number): number => B - (v / SMAX) * (B - T);
  const G = LOADS[s.li];
  const other: Mode = s.mode === "pure" ? "slotted" : "pure";
  const path = (m: Mode): string => {
    const pts: string[] = [];
    for (let i = 0; i <= 150; i++) {
      const g = (i / 150) * GMAX;
      pts.push(`${i ? "L" : "M"}${f1(x(g))},${f1(y(closed(m, g)))}`);
    }
    return pts.join("");
  };
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="atl-curve" role="img" aria-label="${esc(
      `Throughput against offered load for ${NAME[s.mode]}, closed form and simulated point`,
    )}">`,
  ];
  for (const v of [0, 0.1, 0.2, 0.3, 0.4]) {
    out.push(`<line class="atl-grid" x1="${L}" x2="${width - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
    out.push(`<text class="atl-tick" x="${L - 6}" y="${f1(y(v) + 4)}" text-anchor="end">${v.toFixed(1)}</text>`);
  }
  for (const g of [0, 0.5, 1, 1.5, 2, 2.5, 3]) {
    if (narrow && g % 1 !== 0 && g !== 0.5) continue;
    out.push(`<text class="atl-tick" x="${f1(x(g))}" y="${B + 16}" text-anchor="middle">${g}</text>`);
  }
  out.push(`<text class="atl-axis-label" x="${f1((L + width - R) / 2)}" y="${H - 4}" text-anchor="middle">offered load G (attempts per frame time)</text>`);
  out.push(`<text class="atl-axis-label" x="${L - 6}" y="${T - 10}" text-anchor="end">S</text>`);
  out.push(`<path class="atl-other" d="${path(other)}"/>`);
  out.push(`<text class="atl-other-label" x="${f1(x(other === "slotted" ? 1.9 : 1.15))}" y="${f1(y(closed(other, other === "slotted" ? 1.9 : 1.15)) - 7)}" text-anchor="start">${other}</text>`);
  out.push(`<path class="atl-main" d="${path(s.mode)}"/>`);
  const pk = peak(s.mode);
  out.push(`<circle class="atl-peak" cx="${f1(x(pk.G))}" cy="${f1(y(pk.S))}" r="3"/>`);
  out.push(
    `<text class="atl-peak-label" x="${f1(x(pk.G) + 7)}" y="${f1(y(pk.S) - 6)}">max ${num(pk.S, 3)} at G = ${pk.G}</text>`,
  );
  // current load: closed form and measured point
  const m = measure(s.mode, G, MEASURE_FRAMES, s.seed);
  out.push(`<line class="atl-now" x1="${f1(x(G))}" x2="${f1(x(G))}" y1="${T}" y2="${B}"/>`);
  const ey0 = y(Math.max(m.S - 2 * m.se, 0));
  const ey1 = y(m.S + 2 * m.se);
  const mx = x(G);
  const my = y(m.S);
  out.push(
    `<g class="atl-meas"><line x1="${f1(mx)}" x2="${f1(mx)}" y1="${f1(ey1)}" y2="${f1(ey0)}"/>` +
      `<path d="M${f1(mx)},${f1(my - 5)}L${f1(mx + 5)},${f1(my)}L${f1(mx)},${f1(my + 5)}L${f1(mx - 5)},${f1(my)}Z"/></g>`,
  );
  out.push(`<line class="atl-axis" x1="${L}" x2="${width - R}" y1="${B}" y2="${B}"/>`);
  out.push(`</svg>`);
  return out.join("");
}

export function readout(s: State): string {
  const G = LOADS[s.li];
  const m = measure(s.mode, G, MEASURE_FRAMES, s.seed);
  const c = closed(s.mode, G);
  const lost = G > 0 ? 1 - c / G : 0;
  return (
    `<span class="atl-cell"><span>closed form S</span><b>${num(c, 3)}</b></span>` +
    `<span class="atl-cell"><span>simulated S</span><b>${num(m.S, 3)}</b> <small>± ${num(2 * m.se, 3)}</small></span>` +
    `<span class="atl-cell"><span>attempts lost</span><b>${Math.round(lost * 100)}%</b></span>`
  );
}

// ---- controls and figure ---------------------------------------------------

export function controls(s: State): string {
  const modes = (["pure", "slotted"] as Mode[])
    .map((m) => `<button type="button" name="mode" value="${m}" aria-pressed="${s.mode === m}" disabled>${NAME[m]}</button>`)
    .join("");
  return (
    `<div class="atl-modes">${modes}</div>` +
    `<label class="atl-slider"><span>Offered load G <output name="load-out">${loadText(LOADS[s.li])}</output></span>` +
    `<input type="range" name="load" min="0" max="${LOADS.length - 1}" step="1" value="${s.li}" disabled></label>` +
    `<button type="button" name="resample" class="atl-resample" disabled>New sample</button>`
  );
}

export const CAPTION =
  "Simulation of the infinite-population model: attempts, new and retried, arrive as a Poisson process with G attempts per frame time, and every frame lasts one frame time. Blue frames got through; red frames overlapped another frame and were lost. The curves are the closed forms S = G·exp(−2G) for pure ALOHA and S = G·exp(−G) for slotted; the diamond is the throughput measured from a separate 20,000-frame-time run at the same load, with bars at ±2 standard errors.";

export function body(s: State): string {
  return (
    `<form class="atl-controls">${controls(s)}</form>` +
    `<p class="atl-window" data-part="window" aria-live="polite">${esc(windowText(s))}</p>` +
    `<div class="atl-plot" data-part="timeline">${timeline(s)}</div>` +
    `<ul class="atl-legend"><li><span class="atl-key atl-key-ok"></span>got through</li><li><span class="atl-key atl-key-bad"></span>collided</li><li><span class="atl-key atl-key-meas"></span>simulated S (±2 SE)</li></ul>` +
    `<div class="atl-plot" data-part="curve">${curve(s)}</div>` +
    `<div class="atl-readout" data-part="readout">${readout(s)}</div>`
  );
}

export function render(props: Props = {}): string {
  const s = initialState(props);
  return `<figure class="atl" data-mode="${s.mode}" data-load="${LOADS[s.li]}" data-seed="${s.seed}">${body(s)}<figcaption>${esc(CAPTION)}</figcaption></figure>`;
}
