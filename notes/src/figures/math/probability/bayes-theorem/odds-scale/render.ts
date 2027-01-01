// Markup for the scale of odds: one row for each piece of evidence, all rows on one scale.

import { count } from "#lib/format.ts";
import { PIECES, SHOWN, START, weigh, type Piece, type Setup } from "./model.ts";

/** Ends of the scale, in powers of ten. No setting of the controls goes past them. */
const LOW = -3;
const HIGH = 4;
const POWERS = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);
export const SLIDERS: { name: keyof Setup; text: string; min: number; max: number; step: number }[] = [
  { name: "flaky", text: "New failures that are flaky", min: 50, max: 95, step: 1 },
  { name: "again", text: "A flaky test fails on a healthy machine", min: 10, max: 50, step: 1 },
  { name: "shared", text: "Flaky failures that are the machine’s fault", min: 0, max: 60, step: 5 },
];

/** Place on the scale, in percent. */
export const place = (odds: number): number => ((Math.log10(odds) - LOW) / (HIGH - LOW)) * 100;

const digits = (x: number): string => (x >= 1000 ? count(Number(x.toPrecision(3))) : x >= 10 ? `${Math.round(x)}` : `${Number(x.toPrecision(2))}`);
export const times = (ratio: number): string => `× ${ratio > 1 && ratio < 9.95 ? Number(ratio.toFixed(ratio < 2 ? 2 : 1)) : digits(ratio)}`;
export function oddsText(odds: number): string {
  if (Math.abs(odds - 1) < 0.005) return "1 to 1";
  const n = (x: number) => (x < 9.95 ? `${Number(x.toPrecision(3))}` : digits(x));
  return odds > 1 ? `${n(odds)} to 1` : `1 to ${n(1 / odds)}`;
}
export function chanceText(odds: number): string {
  const p = (100 * odds) / (1 + odds);
  if (p > 99.95) return "over 99.9%";
  if (p < 0.1) return "under 0.1%";
  return p > 99 || p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

export interface Row {
  on: boolean;
  left: number;
  width: number;
  back: boolean;
  end: number;
  ratio: string;
}
export interface View {
  start: number;
  startText: string;
  rows: Record<Piece, Row>;
  odds: string;
  chance: string;
}

export function view(setup: Setup, seen: Piece[]): View {
  const { steps, odds } = weigh(setup, seen);
  const first = (1 - setup.flaky) / setup.flaky;
  let at = place(first);
  const rows = {} as Record<Piece, Row>;
  for (const { id } of PIECES) {
    const s = steps.find((x) => x.piece === id);
    const to = s ? place(s.to) : at;
    rows[id] = { on: !!s, left: Math.min(at, to), width: Math.abs(to - at), back: to < at, end: to, ratio: s ? times(s.ratio) : "" };
    at = to;
  }
  return { start: place(first), startText: oddsText(first), rows, odds: oddsText(odds), chance: chanceText(odds) };
}

const LINES = POWERS.map((e) => `<u${e ? "" : ' class="os-even"'} style="left:${place(10 ** e)}%"></u>`).join("");

export function render(): string {
  const v = view(START, SHOWN);
  const sliders = SLIDERS.map(({ name, text, min, max, step }) => {
    const value = Math.round(START[name] * 100);
    return `<label><span>${text}</span><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}" aria-valuetext="${value}%" disabled><output name="${name}Text">${value}%</output></label>`;
  }).join("");
  const rows = PIECES.map(({ id, text }) => {
    const r = v.rows[id];
    return `<div class="os-row" data-part="${id}Row"${r.on ? " data-on" : ""}${r.back ? " data-back" : ""}><label><input type="checkbox" name="${id}"${r.on ? " checked" : ""} disabled><span>${text}</span></label><div class="os-track" aria-hidden="true">${LINES}<i class="os-bar" data-part="${id}Bar" style="left:${r.left}%;width:${r.width}%"></i><i class="os-dot" data-part="${id}Dot" style="left:${r.end}%"></i></div><output name="${id}Ratio">${r.ratio}</output></div>`;
  }).join("");
  const ticks = POWERS.filter((e) => e % 2 === 0).map((e) => `<span style="left:${place(10 ** e)}%">${e < 0 ? `1:${count(10 ** -e)}` : e ? `${count(10 ** e)}:1` : "even"}</span>`).join("");
  return `<div class="os-sliders">${sliders}</div>
<div class="os-rows">
<div class="os-row os-sides" aria-hidden="true"><div class="os-track"><u class="os-even" style="left:${place(1)}%"></u><b class="os-flaky" style="right:${100 - place(1)}%">flaky more likely</b><b class="os-broken" style="left:${place(1)}%">commit more likely</b></div></div>
<div class="os-row os-first" data-on><span>Before any rerun</span><div class="os-track" aria-hidden="true">${LINES}<i class="os-dot" data-part="startDot" style="left:${v.start}%"></i></div><output name="startText">${v.startText}</output></div>
${rows}
<div class="os-row os-axis" aria-hidden="true"><div class="os-ticks">${ticks}</div></div>
</div>
<p class="os-result" aria-live="polite">Odds that the commit broke the test: <output name="odds">${v.odds}</output> <span>a probability of <output name="chance">${v.chance}</output></span></p>`;
}
