// Markup of the starts figure: the running sum P, and for each start what
// happens if it is dropped. Choosing a start is done by CSS alone.

import { K, NUMBERS, sums, verdicts, type Verdict } from "./model.ts";

const COL = 50;
/** Half the width of a button, which stands under the point of its start. */
const HALF = 18;
const UNIT = 9;
const TOP = 20;
const P = sums(NUMBERS);
const LAST = NUMBERS.length;
const MAX = Math.max(...P) + K;
const FLOOR = TOP + MAX * UNIT;
const ROW = FLOOR + 46;
const W = (LAST + 1) * COL + 2 * HALF;
const H = ROW + 16;

const x = (i: number): number => i * COL + HALF;
const y = (p: number): number => FLOOR - p * UNIT;
const num = (n: number): string => `${n}`.replace("-", "−");
const list = (a: number[]): string => `<b>${a.map(num).join(", ")}</b>`;

const line = (cls: string, x1: number, y1: number, x2: number, y2: number): string => `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const text = (cls: string, tx: number, ty: number, s: string): string => `<text class="${cls}" x="${tx}" y="${ty}">${s}</text>`;

/** The start nearest to a point that lies this fraction of the way across the drawing. */
export const nearest = (across: number): number => Math.round((across * W - HALF) / COL);

/** The rise of K from start i to the end j, and the window between them. */
const reach = (i: number, j: number): string =>
  line("ws-level", x(i), y(P[i]), x(j), y(P[i])) +
  line("ws-rise", x(j), y(P[i]), x(j), y(P[i] + K) + 7) +
  text("ws-seven", x(j) - 11, y(P[i] + K / 2) + 5, `${K}`) +
  line("ws-window", x(i) + 5, ROW + 9, x(j) - 5, ROW + 9);

function overlay(v: Verdict, i: number): string {
  const mark = `<circle class="ws-mark" cx="${x(i)}" cy="${y(P[i])}" r="9"/>`;
  if (v.kind === "used") return mark + reach(i, i + v.length);
  if (v.kind === "beaten") return mark + line("ws-level", x(i), y(P[i]), x(v.by), y(P[i])) + line("ws-drop", x(v.by), y(P[i]), x(v.by), y(P[v.by]) - 6);
  const end = LAST + 1;
  return (
    mark +
    line("ws-next", x(LAST), y(P[LAST]), x(end), y(P[i] + K)) +
    reach(i, end) +
    `<circle class="ws-dot" cx="${x(end)}" cy="${y(P[i] + K)}" r="4"/>` +
    text("ws-p", x(end), y(P[i] + K) - 9, num(P[i] + K)) +
    text("ws-num", x(LAST) + COL / 2, ROW, num(v.next))
  );
}

function reply(v: Verdict, i: number): string {
  if (v.kind === "used") return `<b>Start ${i} can be dropped.</b> Its window ${list(NUMBERS.slice(i, i + v.length))} already has a sum of ${K}, and any later end only makes it longer.`;
  if (v.kind === "beaten") return `<b>Start ${i} can be dropped.</b> Start ${v.by} comes later and has a lower <i>P</i>, so at every later end it gives a larger sum in a shorter window.`;
  return `<b>Start ${i} has to be kept.</b> If the next number is ${num(v.next)}, the shortest window is ${list([...NUMBERS.slice(i), v.next])}, and no other start gives it.`;
}

export function render(): string {
  const all = verdicts(NUMBERS, K);
  const given = 2;
  const inputs = all.map((_, i) => `<input type="radio" name="ws" id="ws-${i}" value="${i}"${i === given ? " checked" : ""} autocomplete="off" aria-label="Start ${i}">`).join("");
  const line5 = P.map((p, i) => `${x(i)},${y(p)}`).join(" ");
  // The label of a low point goes under it, clear of the line.
  const low = (i: number) => i > 0 && i < LAST && P[i] < P[i - 1] && P[i] < P[i + 1];
  const dots = P.map((p, i) => `<circle class="ws-dot" cx="${x(i)}" cy="${y(p)}" r="4"/>`).join("");
  // Drawn last, over a gap in whatever dashed line passes there.
  const values = P.map((p, i) => (low(i) ? `<rect class="ws-gap" x="${x(i) - 7}" y="${y(p) + 11}" width="14" height="15"/>` : "") + text("ws-p", x(i), y(p) + (low(i) ? 23 : -13), i ? num(p) : `P = ${p}`)).join("");
  const ticks = P.map((_, i) => line("ws-tick", x(i), FLOOR + 19, x(i), ROW + 5)).join("");
  const numbers = NUMBERS.map((n, i) => text("ws-num", x(i) + COL / 2, ROW, num(n))).join("");
  const label = `The numbers ${NUMBERS.map(num).join(", ")} and the sum P before and after each: ${P.map(num).join(", ")}.`;
  // The attribute keeps the others out of prints and feeds, which have no style sheet.
  const overlays = all.map((v, i) => `<g class="ws-o ws-o${i} ws-${v.kind}"${i === given ? "" : ' display="none"'}>${overlay(v, i)}</g>`).join("");
  const svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}"><polyline class="ws-path" points="${line5}"/>${ticks}${numbers}${dots}${overlays}${values}</svg>`;
  const labels = all.map((_, i) => `<label for="ws-${i}">${i}</label>`).join("");
  const replies = all.map((v, i) => `<p class="ws-r ws-r${i}">${reply(v, i)}</p>`).join("");
  return `${inputs}<div class="ws-plot">${svg}<p class="ws-ask">Start:</p><div class="ws-row">${labels}<span></span></div></div><div class="ws-say" aria-live="polite">${replies}</div>`;
}
