// Markup of the chart: a job's own length along the bottom, the time until it
// is done up the side, both logarithmic. One line per policy.

import { ROWS, ranking, span, type Key } from "./model.ts";

interface Look {
  name: string;
  /** On the drawing, where the name is too long. */
  short?: string;
  /** What the policy goes by, which picks the colour. */
  by: "none" | "age" | "size" | "guess";
  /** Row the label stands at, and its shift in pixels. */
  at: number;
  dx: number;
  dy: number;
  anchor: "start" | "middle" | "end";
}
export const LOOK: Partial<Record<Key, Look>> = {
  fifo: { name: "FIFO", by: "none", at: 0, dx: 0, dy: -9, anchor: "start" },
  sjf: { name: "SJF", by: "size", at: 0, dx: 0, dy: -9, anchor: "start" },
  ps: { name: "Round robin", by: "none", at: 4, dx: -3, dy: -8, anchor: "end" },
  fb: { name: "FB", by: "age", at: 10, dx: -9, dy: -4, anchor: "end" },
  srpt: { name: "SRPT", by: "size", at: 3, dx: 9, dy: 12, anchor: "start" },
  mlfq: { name: "MLFQ, 8 queues", short: "MLFQ 8", by: "age", at: 6, dx: 12, dy: 24, anchor: "start" },
  mlfq16: { name: "MLFQ, 16 queues", short: "MLFQ 16", by: "age", at: 8, dx: 8, dy: 36, anchor: "start" },
  mlfq_boost1s: { name: "MLFQ, boosted", short: "boosted", by: "age", at: 2, dx: -14, dy: -27, anchor: "end" },
  srpt_est1: { name: "SRPT, guessed", by: "guess", at: 0, dx: 8, dy: -9, anchor: "start" },
  srpt_bounce1: { name: "Bounce", by: "guess", at: 7, dx: 12, dy: 18, anchor: "start" },
};
export const SETS = { main: ["fifo", "sjf", "ps", "fb", "srpt"], guess: ["ps", "srpt_est1", "srpt_bounce1", "srpt"] } satisfies Record<string, Key[]>;
export const EXTRA: Key[] = ["mlfq", "mlfq16", "mlfq_boost1s"];
export type SetName = keyof typeof SETS;
/** Row the figure opens on: jobs of 11 to 31 ms. */
export const START = 2;

export const WIDE = { w: 640, h: 430, l: 52, r: 14, t: 16, b: 44, cls: "bs-wide" };
export const PHONE = { w: 350, h: 380, l: 42, r: 8, t: 16, b: 44, cls: "bs-phone" };
type Box = typeof WIDE;

const LO = 0.0005;
const X = Math.log10(700 / LO);
const Y = Math.log10(11000 / LO);
export const px = (b: Box, s: number): number => b.l + (Math.log10(s / LO) / X) * (b.w - b.l - b.r);
const py = (b: Box, s: number): number => b.h - b.b - (Math.log10(s / LO) / Y) * (b.h - b.t - b.b);
const f = (x: number): string => x.toFixed(1);

const TICKS: [number, string][] = [[0.001, "1 ms"], [0.01, "10 ms"], [0.1, "0.1 s"], [1, "1 s"], [10, "10 s"], [60, "1 min"], [600, "10 min"], [3600, "1 h"]];

function line(b: Box, key: Key): string {
  const look = LOOK[key]!;
  const d = ROWS.map((r, i) => `${i ? "L" : "M"}${f(px(b, r.size))} ${f(py(b, r.time[key]))}`).join("");
  const r = ROWS[look.at];
  const name = look.short ?? look.name;
  // Keep a label that starts at its point from running off the right edge.
  const x = px(b, r.size) + look.dx;
  const at = look.anchor === "start" ? Math.min(x, b.w - b.r - name.length * 7.5) : x;
  return `<path class="bs-line bs-${look.by} bs-is-${key}" d="${d}"/><text class="bs-name bs-${look.by}" x="${f(at)}" y="${f(py(b, r.time[key]) + look.dy)}" text-anchor="${look.anchor}">${name}</text>`;
}

/** The upright at the chosen length. Drawn under the lines, so that it doesn't strike through a name. */
export function upright(b: Box, row: number): string {
  const x = f(px(b, ROWS[row].size));
  return `<line class="bs-at" x1="${x}" x2="${x}" y1="${b.t}" y2="${b.h - b.b}"/>`;
}

export function mark(b: Box, row: number, keys: readonly Key[]): string {
  const r = ROWS[row];
  const x = f(px(b, r.size));
  return keys.map((k) => `<circle class="bs-${LOOK[k]!.by}" cx="${x}" cy="${f(py(b, r.time[k]))}" r="4"/>`).join("");
}

export const lines = (b: Box, keys: readonly Key[]): string => keys.map((k) => line(b, k)).join("");

export function chart(b: Box, row: number, keys: readonly Key[]): string {
  const y = TICKS.filter((_, i) => i !== 1 && i !== 2).map(([s, t]) => `<line class="bs-grid" x1="${b.l}" x2="${b.w - b.r}" y1="${f(py(b, s))}" y2="${f(py(b, s))}"/><text class="bs-tick" x="${b.l - 6}" y="${f(py(b, s) + 4)}" text-anchor="end">${t}</text>`);
  const x = TICKS.filter(([s]) => s <= 600 && (b === WIDE || s !== 0.01 && s !== 10)).map(([s, t]) => `<text class="bs-tick" x="${f(Math.min(px(b, s), b.w - 20))}" y="${b.h - b.b + 17}" text-anchor="middle">${t}</text>`);
  const [x0, x1] = [px(b, LO), px(b, 700)];
  const base = b.h - b.b;
  return `<svg class="${b.cls}" viewBox="0 0 ${b.w} ${b.h}" data-part="${b.cls}" role="img" aria-label="Mean time until done against job length, one line per policy; the list gives the values at the chosen length">
<path class="bs-never" d="M${f(x0)} ${f(py(b, LO))}L${f(x1)} ${f(py(b, 700))}V${base}H${f(x0)}Z"/>${y.join("")}${x.join("")}
<text class="bs-tick" x="${f((x0 + x1) / 2)}" y="${b.h - 6}" text-anchor="middle">how long the job runs</text>
<text class="bs-tick" x="${b.w - b.r - 6}" y="${base - 10}" text-anchor="end">sooner than the job’s own length</text>
<g data-upright>${upright(b, row)}</g><g data-lines>${lines(b, keys)}</g><g data-mark>${mark(b, row, keys)}</g></svg>`;
}

const times = (x: number): string => `${x < 9.95 ? x.toFixed(1) : Number(x.toPrecision(2)).toLocaleString("en-US")}×`;

export function head(row: number): string {
  const r = ROWS[row];
  return `A job of <strong>${span(r.size)}</strong> <small>${r.share}% of jobs run ${row ? `${span(r.from)} to ${span(r.to)}` : "1 ms or less"}</small>`;
}

export function table(row: number, keys: readonly Key[]): string {
  return ranking(row, keys)
    .map(({ key, time, slowdown }) => `<li><svg viewBox="0 0 28 8" aria-hidden="true"><path class="bs-line bs-${LOOK[key]!.by} bs-is-${key}" d="M0 4H28"/></svg><span>${LOOK[key]!.name}</span><b>${span(time)}</b><small>${times(slowdown)}</small></li>`)
    .join("");
}

export function render(set: SetName, row = START): string {
  const keys = SETS[set];
  const extra = set === "main" ? `<p class="bs-extra">Add ${EXTRA.map((k) => `<label><input type="checkbox" name="${k}" disabled> ${k === "mlfq_boost1s" ? "MLFQ, boosted: 8 queues, all to the top every second" : LOOK[k]!.name}</label>`).join("")}</p>` : "";
  return `<div class="bs-body"><div class="bs-chart"><p class="bs-side">time until it is done, on average</p>${chart(WIDE, row, keys)}${chart(PHONE, row, keys)}
<input type="range" name="row" min="0" max="${ROWS.length - 1}" step="1" value="${row}" aria-label="Job length" aria-valuetext="${span(ROWS[row].size)}" disabled></div>
<div class="bs-list"><p data-part="head">${head(row)}</p><div class="bs-cols"><ol data-part="table">${table(row, keys)}</ol>${extra}</div></div></div>`;
}
