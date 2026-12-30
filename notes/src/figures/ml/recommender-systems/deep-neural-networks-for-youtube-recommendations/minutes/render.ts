// Markup for the two videos and the three ways to rank them. Lengths are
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

// ---- The three rankings
/** Seconds a full bar stands for, in every state. A longer time runs off the end. */
export const FULL = 120;
/** Length of a bar in percent. */
export const length = (seconds: number): number => Math.min(100, (100 * seconds) / FULL);

/** One ranking: its name, who comes first, and a bar for each video. */
function ranking(name: string, values: number[], show: (x: number) => string, bar: (v: number) => string): string {
  const win = first(values[0], values[1]);
  const lines = values.map(
    (x, v) => `<p class="ym-line-of ym-${NAMES[v]}${win === v ? " ym-win" : ""}"><span class="ym-letter">${NAMES[v]}</span><span class="ym-track">${bar(v)}</span><span class="ym-num">${show(x)}</span></p>`,
  );
  return `<div class="ym-ranking"><p class="ym-what"><span>${name}</span><b>${win === null ? "a tie" : `${NAMES[win]} first`}</b></p>${lines.join("")}</div>`;
}

const piece = (kind: string, width: number): string => `<span class="${kind}" style="width:${f(width)}%"></span>`;

export function rankings(s: State): string {
  const r = s.videos.map((v) => read(v, s.second));
  const time = (v: number, x: number): string => {
    const cut = x > FULL ? '<span class="ym-cut"></span>' : "";
    const truth = length(r[v].average);
    return piece("ym-solid", truth) + piece("ym-extra", Math.max(0, length(x) - truth)) + cut;
  };
  const over = r.some((x) => x.output > x.average * 1.001);
  return (
    ranking("By clicks per impression", r.map((x) => x.rate), (x) => `${Math.round(x * 100)}%`, (v) => piece("ym-solid", 100 * r[v].rate)) +
    ranking("By watch time per impression, the truth", r.map((x) => x.average), duration, (v) => time(v, r[v].average)) +
    ranking(`By what the classifier says${over ? '<span class="ym-key"> (pale: too much)</span>' : ""}`, r.map((x) => x.output), duration, (v) => time(v, r[v].output))
  );
}

export function render(): string {
  const videos = OPENING.videos
    .map(
      (v, i) => `<div class="ym-video ym-${NAMES[i]}">
<p class="ym-name">Video ${NAMES[i]}</p>
<svg data-part="strip${i}" width="100%" height="${BASE + 13}" role="img" aria-label="${stripLabel(i, v)}">${strip(i, v)}</svg>
<label><span>Clicked <output name="clicks-out${i}">${v.clicks} of ${SHOWN} times</output></span><input type="range" name="clicks${i}" min="1" max="${SHOWN - 1}" step="1" value="${v.clicks}" aria-label="Clicks on video ${NAMES[i]}" disabled></label>
<label><span>Watched per click <output name="seconds-out${i}">${duration(v.seconds)}</output></span><input type="range" name="seconds${i}" min="0" max="${TIMES.length - 1}" step="1" value="${TIMES.indexOf(v.seconds)}" aria-label="Time watched after a click on video ${NAMES[i]}" aria-valuetext="${duration(v.seconds)}" disabled></label>
</div>`,
    )
    .join("");
  return `<p class="ym-note">Each square is one time the video was shown. The bar above a click is the time watched.</p>
<div class="ym-videos">${videos}</div>
<div class="ym-ranks" data-part="ranks" aria-live="polite">${rankings(OPENING)}</div>
<label class="ym-second"><input type="checkbox" name="second" disabled> Count every click once more, as a non-click</label>`;
}
