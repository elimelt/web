// Markup for the tickets figure. Every record is a dot: its views across, its
// random number up, both on log scales. Views are whole, so the records of w
// views are spread over the column from w to w + 1. Changing the ticket moves
// the line and never the dots.

import { count } from "#lib/format.ts";
import { type Draw, N, type Sample, type Ticket, VIEWS, W, draw, generator, sample } from "./model.ts";

/** Drawing size. Phones squeeze it sideways, so all words are outside the SVG. */
export const WIDTH = 640;
export const HEIGHT = 400;
const DOUBLINGS = 13;
const DECADES = 4.8;
/** Sizes the slider stops at. */
export const STOPS = [10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 400, 500, 700, 1000, 1500, 2000, 3000, 4000];
export const START = 100;
export const SEED = 1;

const spread = Float64Array.from(W, ((next) => () => next())(generator(99)));
const across = (w: number): number => (Math.log2(w) / DOUBLINGS) * WIDTH;
export const x = (i: number): number => across(W[i] + spread[i] * 0.999);
export const y = (u: number): number => Math.min(HEIGHT, (-Math.log10(u) / DECADES) * HEIGHT);
/** The random number at a height of the drawing. */
export const uAt = (py: number): number => 10 ** ((-py / HEIGHT) * DECADES);
/** The number of views at a place across. */
export const viewsAt = (px: number): number => Math.max(1, Math.floor(2 ** ((px / WIDTH) * DOUBLINGS)));

/** All dots as one path of points. Where they crowd, one dot per 2 × 2 cell looks the same. */
export function dotsPath(d: Draw): string {
  const rows = new Map<number, Set<number>>();
  for (let i = 0; i < N; i++) {
    const row = Math.round(y(d.u[i]) / 2);
    if (!rows.has(row)) rows.set(row, new Set());
    rows.get(row)!.add(Math.round(x(i) / 2));
  }
  return [...rows].sort((a, b) => a[0] - b[0]).map(([row, cells]) => {
    let at = -1;
    return [...cells].sort((a, b) => a - b).map((c) => {
      const step = at < 0 ? `M${c * 2} ${row * 2}h.1` : `m${((c - at) * 2 - 0.1).toFixed(1)} 0h.1`;
      at = c;
      return step;
    }).join("");
  }).join("");
}

export const keptPath = (d: Draw, ids: ArrayLike<number>): string => Array.from(ids, (i) => `M${x(i).toFixed(1)} ${y(d.u[i]).toFixed(1)}h.1`).join("");

/** u = t, or u = wt until it reaches 1. A stair where whole numbers of views show, then straight. */
export function linePath(kind: Ticket, t: number): string {
  if (kind === "plain") return `M0 ${y(t).toFixed(1)}L${WIDTH} ${y(t).toFixed(1)}`;
  const at: string[] = [];
  const point = (px: number, u: number) => at.push(`${px.toFixed(1)} ${Math.max(0, y(Math.min(1, u))).toFixed(1)}`);
  for (let w = 1; w <= 40 && w * t < 1; w++) {
    point(across(w), w * t);
    point(across(w + 1), w * t);
  }
  const end = 2 ** DOUBLINGS;
  if (40 * t < 1 && end * t > 1) point(across(1 / t), 1);
  point(WIDTH, end * t);
  return `M${at.join("L")}`;
}

/** The 1,364.2 in 1/1,364.2. With the decimal, "from 1,365 views" agrees with it. */
const odds = (t: number): string => (1 / t).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const LEFT = (px: number): string => `${((px / WIDTH) * 100).toFixed(2)}%`;
const TOP = (py: number): string => `${((py / HEIGHT) * 100).toFixed(2)}%`;

/** The words that belong to the line and move with it. */
export function marksHtml(kind: Ticket, s: Sample): string {
  // Over the line and to its left, where it can't hide a kept record.
  const px = kind === "plain" ? WIDTH * 0.8 : across(1 / s.t) * 0.72;
  const u = kind === "plain" ? s.t : 2 ** ((px / WIDTH) * DOUBLINGS) * s.t;
  const near = `<span class="tk-mark" style="left:${LEFT(px)};top:${TOP(y(u))}"><i>u</i> = ${kind === "plain" ? "<i>t</i>" : "<i>w</i> · <i>t</i>"}</span>`;
  if (kind === "plain" || 1 / s.t >= 2 ** DOUBLINGS) return near;
  // The words go to whichever side has room and few kept records.
  return `${near}<span class="tk-sure${across(1 / s.t) < WIDTH * 0.6 ? " tk-right" : ""}" style="left:${LEFT(across(1 / s.t))}"><span>from ${count(Math.ceil(1 / s.t))} views<br>all kept</span></span>`;
}

export function readHtml(kind: Ticket, k: number, s: Sample): string {
  const off = Math.round((s.estimate / VIEWS - 1) * 100);
  const how = off === 0 ? "within 1% of" : `${Math.abs(off)}% ${off < 0 ? "below" : "above"}`;
  return `<i>t</i> is 1/${odds(s.t)}. The estimate from ${count(k)} kept records is <b>${count(Math.round(s.estimate))}</b> views, ${how} the true ${count(VIEWS)}.`;
}

export const split = (s: Sample, kind: Ticket): { lucky: number[]; sure: number[] } => {
  const lucky: number[] = [];
  const sure: number[] = [];
  for (const i of s.kept) (kind === "weighted" && W[i] * s.t >= 1 ? sure : lucky).push(i);
  return { lucky, sure };
};

export function render(): string {
  const d = draw(SEED);
  const kind: Ticket = "weighted";
  const s = sample(d, kind, START);
  const { lucky, sure } = split(s, kind);
  const ys = [1, 0.1, 0.01, 0.001, 0.0001].map((u) => `<span style="top:${TOP(y(u))}">${u}</span>`).join("");
  const xs = [1, 10, 100, 1000].map((w) => `<span style="left:${LEFT(across(w))}">${count(w)}</span>`).join("");
  const radio = (value: Ticket, words: string) => `<label><input type="radio" name="ticket" value="${value}"${value === kind ? " checked" : ""} disabled><span>${words}</span></label>`;
  return `<div class="tk-bar"><span class="tk-pick" role="radiogroup" aria-label="Ticket"><span class="tk-name">ticket =</span>${radio("plain", "<i>u</i>")}${radio("weighted", "<i>u</i> / <i>w</i>")}</span><button type="button" name="again" disabled>New random numbers</button><label class="tk-size"><span>keep</span><input type="range" name="size" min="0" max="${STOPS.length - 1}" step="1" value="${STOPS.indexOf(START)}" aria-label="Records kept" aria-valuetext="${START}" disabled><output name="k">${START}</output></label></div>
<p class="tk-axis">random number <i>u</i> (both scales are logarithmic)</p>
<div class="tk-frame"><div class="tk-ys" aria-hidden="true">${ys}</div><div class="tk-plot" data-part="plot"><svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="${count(N)} records by views and random number, with the threshold as a line. Records under the line are kept."><path class="tk-all" data-part="all" d="${dotsPath(d)}"/><path class="tk-line-back" data-part="back" d="${linePath(kind, s.t)}"/><path class="tk-lucky" data-part="lucky" d="${keptPath(d, lucky)}"/><path class="tk-certain" data-part="sure" d="${keptPath(d, sure)}"/><path class="tk-line" data-part="line" d="${linePath(kind, s.t)}"/></svg><div data-part="marks">${marksHtml(kind, s)}</div></div></div>
<div class="tk-xs" aria-hidden="true">${xs}<span class="tk-xname">views <i>w</i></span></div>
<p class="tk-read" data-part="read" aria-live="polite">${readHtml(kind, START, s)}</p>`;
}
