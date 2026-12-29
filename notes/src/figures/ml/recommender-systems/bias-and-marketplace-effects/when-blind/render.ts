// Five estimators judge the better and the worse model on the same recorded
// logs. Each strip is a histogram of their estimates; grey marks the logs
// that show no choice of the judged model's own. data.json holds the counts,
// from gain.py by way of figure_data.py.

import { count } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

export type Model = "better" | "worse";
export interface Cell {
  /** Share of logs in which it says the new model is better, and in which it says nothing. */
  yes: number;
  none: number;
  blind: number[][];
  seen: number[][];
}
type Side = { truth: number; blind: number } & Record<string, Cell>;
export interface Setting {
  eps: number;
  n: number;
  better: Side;
  worse: Side;
}

export const settings = data.settings as unknown as Setting[];
export const RATES = [...new Set(settings.map((s) => s.eps))];
export const SIZES = [...new Set(settings.map((s) => s.n))];
export const REPS = data.reps;
export const find = (eps: number, n: number): Setting => settings.find((s) => s.eps === eps && s.n === n)!;

const ROWS: [string, string, string][] = [
  ["ips", "IPS", "missing rows count as 0"],
  ["snips", "SNIPS", "missing rows count as the average of the rest"],
  ["dm", "Direct method", "a model predicts every row"],
  ["dr", "Doubly robust", "a model predicts, the log corrects"],
  ["differ", "SNIPS, differing rows", "missing rows mean no answer"],
];

/** The axis, in points. Estimates beyond it are drawn at its ends. */
export const LOW = -20;
export const HIGH = 50;
const W = 350;
const H = 46;
const x = (points: number): number => ((points - LOW) / (HIGH - LOW)) * W;
/** A bar this share of all logs is as tall as the strip. */
const FULL = 0.45;

export function strip(cell: Cell, truth: number): string {
  const blind = new Map<number, number>();
  const seen = new Map<number, number>();
  const step = data.step;
  for (const [list, to] of [[cell.blind, blind], [cell.seen, seen]] as const) {
    for (const [i, c] of list) {
      const left = Math.min(HIGH - step, Math.max(LOW, data.from + i * step));
      to.set(left, (to.get(left) ?? 0) + c / REPS);
    }
  }
  const bar = (left: number, from: number, share: number, cls: string) => {
    const [y0, y1] = [from, from + share].map((s) => H - Math.min(1, s / FULL) * H);
    return y0 - y1 < 0.15 ? "" : `<rect class="${cls}" x="${(x(left) + 0.6).toFixed(1)}" y="${y1.toFixed(1)}" width="${(x(step) - x(0) - 1.2).toFixed(1)}" height="${(y0 - y1).toFixed(1)}"/>`;
  };
  let out = "";
  for (const [left, share] of blind) out += bar(left, 0, share, "wb-blind");
  for (const [left, share] of seen) out += bar(left, blind.get(left) ?? 0, share, "wb-seen");
  return `<svg viewBox="0 -4 ${W} ${H + 6}" preserveAspectRatio="none" aria-hidden="true"><path class="wb-base" d="M0 ${H}H${W}"/><path class="wb-zero" d="M${x(0)} -4V${H}"/>${out}<path class="wb-truth" d="M${x(truth).toFixed(1)} -4V${H + 2}"/></svg>`;
}

const percent = (s: number): string => (s > 0 && s < 0.005 ? "under 1%" : s < 1 && s > 0.995 ? "over 99%" : `${Math.round(100 * s)}%`);

export function gridHtml(s: Setting): string {
  const head = (m: Model) => `<p class="wb-head">The new model is <b>${m}</b> <span>by ${Math.abs(s[m].truth).toFixed(1)} ${m === "better" ? "points" : "point"}</span></p>`;
  const cell = (key: string, m: Model) => {
    const c = s[m][key];
    return `<div class="wb-cell">${strip(c, s[m].truth)}<p>says ship in <b>${percent(c.yes)}</b>${c.none ? `, no answer in ${percent(c.none)}` : ""}</p></div>`;
  };
  const axis = `<div class="wb-axis" aria-hidden="true">${[0, 25, 50].map((v) => `<span style="left:${((v - LOW) / (HIGH - LOW)) * 100}%">${v ? `+${v}` : 0}</span>`).join("")}</div>`;
  return `<div class="wb-grid"><span></span>${head("better")}${head("worse")}${ROWS.map(([key, name, how]) => `<p class="wb-name"><b>${name}</b><span>${how}</span></p>${cell(key, "better")}${cell(key, "worse")}`).join("")}<span class="wb-unit">estimated gain, points</span>${axis}${axis}</div>`;
}

export function keyHtml(s: Setting): string {
  return `<span><i class="wb-k-seen"></i>the log shows a choice of the new model’s own</span><span><i class="wb-k-blind"></i>a blind log, ${percent(s.better.blind)}</span><span><i class="wb-k-truth"></i>the truth</span>`;
}

const pick = (name: string, values: number[], chosen: number, show: (v: number) => string, says: string) =>
  `<select name="${name}" aria-label="${says}" disabled>${values.map((v) => `<option value="${v}"${v === chosen ? " selected" : ""}>${show(v)}</option>`).join("")}</select>`;

export function render(): string {
  const s = find(0.05, 1000);
  return `<p class="wb-setting">${count(REPS)} logs of ${pick("size", SIZES, s.n, count, "Rows in each log")} rows, with ${pick("rate", RATES, s.eps, (v) => `${Math.round(100 * v)}%`, "Share of random answers")} random answers</p>
<p class="wb-key" data-part="key">${keyHtml(s)}</p><div data-part="grid">${gridHtml(s)}</div>`;
}
