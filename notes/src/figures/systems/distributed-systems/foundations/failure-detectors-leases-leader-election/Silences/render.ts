// Ten recorded minutes as an SVG: every silence between two heartbeats as an
// upright line, the timeout as one line across, and beside it, on the same
// height axis, how many silences are longer than each height.

import { decodeIntervals, longer } from "./model.ts";
import { TRACE } from "./data.ts";

export const MIN = 110;
export const MAX = 620;
export const START = 300;

const arrivals = decodeIntervals(TRACE.intervals, TRACE.unit);
/** gaps[k] is the silence after heartbeat k, which arrived at arrivals[k]. */
export const gaps = Float64Array.from({ length: arrivals.length - 1 }, (_, k) => arrivals[k + 1] - arrivals[k]);
export const starts = arrivals;
const END = arrivals[arrivals.length - 1];
const LONG = gaps.reduce<number[]>((out, g, k) => (g > MIN ? [...out, k] : out), []);

export interface Shape {
  name: "wide" | "narrow";
  width: number;
  /** Left and right edge of the recording, then of the count beside it. */
  left: number;
  right: number;
  from: number;
  to: number;
}

export const SHAPES: Shape[] = [
  { name: "wide", width: 656, left: 34, right: 496, from: 524, to: 650 },
  { name: "narrow", width: 342, left: 30, right: 240, from: 256, to: 338 },
];

const TOP = 24;
const FOOT = 268;
export const HEIGHT = 306;
export const y = (ms: number): number => FOOT - ((FOOT - TOP) * ms) / MAX;
export const msAt = (py: number): number => ((FOOT - py) * MAX) / (FOOT - TOP);
/** Height of the band around the line that a finger can take hold of. */
export const GRAB = 48;
const COUNT_MAX = 260;
const f = (n: number): string => n.toFixed(1);

const alarms = (n: number): string => `${n} false alarm${n === 1 ? "" : "s"}`;

/** What moves with the timeout. */
export function movingSvg(s: Shape, timeout: number): string {
  const x = (t: number) => s.left + ((s.right - s.left) * t) / END;
  const cx = (n: number) => s.from + (s.to - s.from) * Math.sqrt(n / COUNT_MAX);
  const n = longer(gaps, timeout);
  const over = LONG.filter((k) => gaps[k] > timeout).map((k) => `M${f(x(starts[k]))} ${f(y(timeout))}V${f(y(gaps[k]))}`).join("");
  const at = y(timeout);
  const tag = cx(n) > (s.from + s.to) / 2 ? `<text class="si-n" x="${f(cx(n) - 8)}" y="${f(at - 8)}" text-anchor="end">${n}</text>` : `<text class="si-n" x="${f(cx(n) + 9)}" y="${f(at - 8)}">${n}</text>`;
  // The narrow drawing has room for one word before the first long silence, so the label takes two lines.
  // Near the top those would run into "garbage collector busy".
  const label =
    s.name === "wide"
      ? `<text class="si-tag" x="${s.left + 6}" y="${f(at - 7)}">timeout ${timeout} ms</text>`
      : at < TOP + 28
        ? `<text class="si-tag" x="${s.right - 18}" y="${f(at + 16)}" text-anchor="end">timeout ${timeout} ms</text>`
        : `<text class="si-tag" x="${s.left + 6}" y="${f(at - 22)}">timeout<tspan x="${s.left + 6}" dy="15">${timeout} ms</tspan></text>`;
  return `<path class="si-over" d="${over}"/>
<path class="si-line" d="M${s.left} ${f(at)}H${s.to}"/>
<path class="si-grip" d="M${s.right - 12} ${f(at - 6)}l5 -7l5 7zM${s.right - 12} ${f(at + 6)}l5 7l5 -7z"/>
${label}
<circle class="si-dot" cx="${f(cx(n))}" cy="${f(at)}" r="4.5"/>${tag}`;
}

function stillSvg(s: Shape): string {
  const x = (t: number) => s.left + ((s.right - s.left) * t) / END;
  const cx = (n: number) => s.from + (s.to - s.from) * Math.sqrt(n / COUNT_MAX);
  const [w0, w1] = TRACE.workload;
  const rows = [0, 200, 400, 600]
    .map((v) => `<path class="si-grid" d="M${s.left} ${f(y(v))}H${s.right}M${s.from} ${f(y(v))}H${s.to}"/><text x="${s.left - 6}" y="${f(y(v) + 4)}" text-anchor="end">${v}</text>`)
    .join("");
  const minutes = [0, 3, 7, 10].map((m) => `<text x="${f(x(m * 60000))}" y="${FOOT + 17}" text-anchor="${m === 0 ? "start" : m === 10 ? "end" : "middle"}">${m === 10 ? "10 min" : m}</text>`).join("");
  const needles = LONG.map((k) => `M${f(x(starts[k]))} ${f(y(100))}V${f(y(gaps[k]))}`).join("");
  let curve = "";
  for (let v = MAX; v >= MIN; v -= 2) curve += `${curve ? "L" : "M"}${f(cx(longer(gaps, v)))} ${f(y(v))}`;
  const counts = [0, 10, 50, 250].map((c) => `<text x="${f(cx(c))}" y="${FOOT + 17}" text-anchor="${c === 250 ? "end" : "middle"}">${c}</text>`).join("");
  return `<rect class="si-work" x="${f(x(w0))}" y="${TOP}" width="${f(x(w1) - x(w0))}" height="${FOOT - TOP}"/>
<text x="${f((x(w0) + x(w1)) / 2)}" y="${TOP - 9}" text-anchor="middle">garbage collector busy</text>
${rows}${minutes}${counts}
<text x="${s.to}" y="${FOOT + 34}" text-anchor="end">${s.name === "wide" ? "number of longer silences (square-root scale)" : "longer ones, root scale"}</text>
<text x="${s.left}" y="${FOOT + 34}">${s.name === "wide" ? "silence after each heartbeat, in ms" : "each silence, in ms"}</text>
<rect class="si-usual" x="${s.left}" y="${f(y(100))}" width="${s.right - s.left}" height="${f(FOOT - y(100))}"/>
<path class="si-needle" d="${needles}"/>
<path class="si-curve" d="${curve}"/>`;
}

export function scoreHtml(timeout: number): string {
  const n = longer(gaps, timeout);
  return `Timeout ${timeout} ms: <b>${alarms(n)}</b> in ten minutes, and a crash goes undetected for up to ${timeout} ms.`;
}

export const valueText = (timeout: number): string => `${timeout} milliseconds, ${alarms(longer(gaps, timeout))}`;

export function render(): string {
  const plots = SHAPES.map(
    (s) =>
      `<svg class="si-${s.name}" data-shape="${s.name}" viewBox="0 0 ${s.width} ${HEIGHT}" aria-hidden="true">${stillSvg(s)}<g data-part="moving-${s.name}">${movingSvg(s, START)}</g><rect class="si-grab" data-part="grab-${s.name}" x="0" y="${f(y(START) - GRAB / 2)}" width="${s.width}" height="${GRAB}"/></svg>`,
  ).join("");
  return `<div class="si-plot" data-part="plot" role="slider" aria-label="Timeout" aria-orientation="vertical" aria-valuemin="${MIN}" aria-valuemax="${MAX}" aria-valuenow="${START}" aria-valuetext="${valueText(START)}">${plots}</div>
<p class="si-score" data-part="score" aria-live="polite">${scoreHtml(START)}</p>`;
}
