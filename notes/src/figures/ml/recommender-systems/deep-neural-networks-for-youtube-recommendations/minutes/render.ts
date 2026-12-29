// Markup for the two videos and the three ways to rank them. Positions are
// percentages, so the drawing fits any width and its labels keep their size.

import { OPENING, SHOWN, TIMES, first, read, type State, type Video } from "./model.ts";

const NAMES = ["A", "B"];
/** Which of the twenty impressions are clicked first, second, ... */
const ORDER = [
  [6, 13, 2, 17, 9, 0, 15, 4, 11, 19, 7, 1, 14, 10, 5, 18, 3, 12, 8, 16],
  [2, 9, 15, 6, 18, 12, 4, 0, 10, 16, 7, 13, 1, 19, 5, 11, 8, 17, 3, 14],
];

// ---- The impressions
const BAR = 46;
const TOP = 6;
const BASE = TOP + BAR;

const f = (x: number): string => x.toFixed(2);

export function strip(v: number, { clicks, seconds }: Video): string {
  const clicked = new Set(ORDER[v].slice(0, clicks));
  const pitch = 100 / SHOWN;
  let s = "";
  for (let i = 0; i < SHOWN; i++) {
    const x = f(i * pitch + pitch * 0.12);
    const w = f(pitch * 0.76);
    if (clicked.has(i)) {
      const h = Math.max((seconds / 600) * BAR, 1.5);
      s += `<rect class="ym-bar" x="${x}%" y="${f(BASE - h)}" width="${w}%" height="${f(h)}"/><rect class="ym-on" x="${x}%" y="${BASE + 3}" width="${w}%" height="9"/>`;
    } else s += `<rect class="ym-off" x="${x}%" y="${BASE + 3}" width="${w}%" height="9"/>`;
  }
  return `<line class="ym-line" x1="0" x2="100%" y1="${BASE + 0.5}" y2="${BASE + 0.5}"/>${s}`;
}

export const stripLabel = (v: number, { clicks, seconds }: Video): string =>
  `Video ${NAMES[v]}: ${clicks} of ${SHOWN} impressions clicked, ${duration(seconds)} watched after each click`;

// ---- Numbers
export function duration(s: number): string {
  if (s < 19.95) return `${s.toFixed(1).replace(/\.0$/, "")} s`;
  if (s < 599.5) return `${Math.round(s)} s`;
  if (s < 5970) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1).replace(/\.0$/, "")} h`;
}

const LOW = Math.log(0.35);
const HIGH = Math.log(16000);
/** Place of a time on the axis, in percent of its width. */
export const X = (s: number): number => (100 * (Math.log(s) - LOW)) / (HIGH - LOW);

// ---- The three rankings
const R = 8;
/** A sits on the line and B hangs from it, so neither hides the other. */
const mark = (v: number, x: number, y: number): string => {
  const cy = v === 0 ? y - R : y + R;
  return `<circle class="ym-dot ym-${NAMES[v]}" cx="${f(x)}%" cy="${cy}" r="${R}"/><text class="ym-letter" x="${f(x)}%" y="${cy + 4}">${NAMES[v]}</text>`;
};

const Y1 = 18;
const Y2 = 92;

export function rateSvg(s: State): string {
  const [a, b] = s.videos.map((v) => read(v, false).rate);
  // The marks keep clear of the ends of the line.
  const x = (r: number) => 3 + 94 * r;
  return `<line class="ym-line" x1="0" x2="100%" y1="${Y1}" y2="${Y1}"/>${mark(0, x(a), Y1)}${mark(1, x(b), Y1)}`;
}

export function timeSvg(s: State): string {
  const [a, b] = s.videos.map((v) => read(v, s.second));
  const ticks = [
    [1, "1 s"],
    [10, "10 s"],
    [60, "1 min"],
    [600, "10 min"],
    [3600, "1 h"],
  ] as const;
  const grid = ticks.map(([t, name]) => `<line class="ym-grid" x1="${f(X(t))}%" x2="${f(X(t))}%" y1="${Y1}" y2="${Y2 + 20}"/><text class="ym-tick" x="${f(X(t))}%" y="${Y2 + 34}">${name}</text>`).join("");
  const join = [a, b].map((r, v) => `<line class="ym-join ym-${NAMES[v]}" x1="${f(X(r.average))}%" x2="${f(X(r.output))}%" y1="${Y1}" y2="${Y2}"/>`).join("");
  const axes = [Y1, Y2].map((y) => `<line class="ym-line" x1="0" x2="100%" y1="${y}" y2="${y}"/>`).join("");
  return grid + axes + join + mark(0, X(a.average), Y1) + mark(1, X(b.average), Y1) + mark(0, X(a.output), Y2) + mark(1, X(b.output), Y2);
}

export interface Words {
  rate: string;
  average: string;
  output: string;
}

export function words(s: State): Words {
  const [a, b] = s.videos.map((v) => read(v, s.second));
  const line = (label: string, x: number, y: number, show: (n: number) => string): string => {
    const win = first(x, y);
    return `<span>${label}</span><span class="ym-num">${show(x)}</span><span class="ym-num">${show(y)}</span><b>${win === null ? "a tie" : `${NAMES[win]} first`}</b>`;
  };
  return {
    rate: line("Clicks per impression", a.rate, b.rate, (r) => `${Math.round(r * 100)}%`),
    average: line("Watch time per impression", a.average, b.average, duration),
    output: line("What the classifier says", a.output, b.output, duration),
  };
}

export function render(): string {
  const w = words(OPENING);
  const videos = OPENING.videos
    .map(
      (v, i) => `<div class="ym-video ym-${NAMES[i]}">
<p class="ym-name">Video ${NAMES[i]}</p>
<svg data-part="strip${i}" width="100%" height="${BASE + 13}" role="img" aria-label="${stripLabel(i, v)}">${strip(i, v)}</svg>
<label><span>Clicked <output name="clicks-out${i}">${v.clicks} of ${SHOWN} times</output></span><input type="range" name="clicks${i}" min="1" max="${SHOWN - 1}" step="1" value="${v.clicks}" aria-label="Clicks on video ${NAMES[i]}" disabled></label>
<label><span>Watched <output name="seconds-out${i}">${duration(v.seconds)}</output></span><input type="range" name="seconds${i}" min="0" max="${TIMES.length - 1}" step="1" value="${TIMES.indexOf(v.seconds)}" aria-label="Time watched after a click on video ${NAMES[i]}" aria-valuetext="${duration(v.seconds)}" disabled></label>
</div>`,
    )
    .join("");
  const row = (name: string, html: string) => `<p class="ym-row" data-part="${name}">${html}</p>`;
  return `<div class="ym-videos">${videos}</div>
<div class="ym-ranks" aria-live="polite">
<p class="ym-row ym-head" aria-hidden="true"><span></span><span class="ym-num ym-A">A</span><span class="ym-num ym-B">B</span><b></b></p>
${row("rate", w.rate)}
<svg data-part="rate-svg" width="100%" height="36" aria-hidden="true">${rateSvg(OPENING)}</svg>
${row("average", w.average)}
<svg data-part="time-svg" width="100%" height="130" aria-hidden="true">${timeSvg(OPENING)}</svg>
${row("output", w.output)}
</div>
<label class="ym-second"><input type="checkbox" name="second" disabled> Count every click once more, as a non-click</label>`;
}
