// Markup for the receiver: how many packets the program gets at each rate, the
// dial under it, and four milliseconds of the CPU set in lines like text.

import { count } from "#lib/format.ts";
import { MODES, ROW, ROWS, STEPS, at, perSecond, rateAt, type Doing, type Mode, type Result, type Span } from "./model.ts";
import measured from "./measured.json" with { type: "json" };

export const W = 600;
export const H = 240;
/** Packets per second at the top of the drawing. */
export const TOP = 440000;
export const FIRST: { mode: Mode; step: number } = { mode: "each", step: 39 };

export const NAMES: Record<Mode, string> = {
  each: "one interrupt per packet",
  poll: "interrupts off while the kernel works",
  hold: "the same, and the card waits 50 µs",
  ask: "interrupts off while the program works",
};
/** For the ends of the lines in the drawing. */
export const SHORT: Record<Mode, string> = { each: "one per packet", poll: "off for the kernel", hold: "50 µs", ask: "off for the program" };
export const DOINGS: [Doing | "idle", string][] = [
  ["interrupt", "interrupts"],
  ["kernel", "kernel, on packets"],
  ["waste", "kernel, on packets it then drops"],
  ["program", "the program"],
  ["idle", "idle"],
];

const f = (x: number): string => String(Math.round(x * 10) / 10);
export const x = (step: number): number => (step / STEPS) * W;
export const y = (perSec: number): number => H - (Math.min(perSec, TOP) / TOP) * H;
export const got = (r: Result): number => perSecond(r.delivered, r);

export function curve(mode: Mode, to: number): string {
  let d = "";
  for (let s = 0; s <= to; s++) d += `${s ? "L" : "M"}${f(x(s))},${f(y(got(at(mode, s))))}`;
  return d;
}
/** Every packet delivered. */
const all = (): string => {
  let d = "";
  for (let s = 0; s <= STEPS && rateAt(s) <= TOP * 1.05; s++) d += `${s ? "L" : "M"}${f(x(s))},${f(y(rateAt(s)))}`;
  return d;
};
/** What a real program got, as far as the line is drawn. */
export const dots = (mode: Mode, to: number): string =>
  ((measured as Record<string, number[][]>)[mode] ?? [])
    .map(([rate, n]) => [20 * Math.log10(rate / 1000), n])
    .filter(([step]) => step <= to + 0.05)
    .map(([step, n]) => `<span style="left:${f((step * 100) / STEPS)}%;top:${f((y(n) / H) * 100)}%"></span>`).join("");

/** Rows of CPU time: one path for each thing it does. */
export function rows(spans: Span[]): string {
  const d: Record<Doing, string> = { interrupt: "", kernel: "", waste: "", program: "" };
  for (const s of spans)
    for (let a = s.at; a < s.at + s.for - 1e-6; ) {
      const row = Math.floor(a / ROW + 1e-9);
      const b = Math.min(s.at + s.for, (row + 1) * ROW);
      if (row < ROWS) d[s.doing] += `M${f(a - row * ROW)} ${row * 10 + 4}h${f(b - a)}`;
      a = b;
    }
  return (Object.keys(d) as Doing[]).map((k) => `<path class="iq-${k}" d="${d[k]}"/>`).join("");
}

const pct = (n: number): string => (n > 0 && n < 0.005 ? "under 1%" : `${Math.round(n * 100)}%`);
export const round = (n: number): string => count(n < 1000 ? Math.round(n) : Number(n.toPrecision(n < 1e5 ? 2 : 3)));
export function shares(r: Result): string[] {
  const { interrupt, kernel, waste, program } = r.busy;
  return [interrupt, kernel, waste, program, Math.max(0, 1 - interrupt - kernel - waste - program)].map(pct);
}
export function facts(r: Result): string[] {
  const per = r.interrupts ? (r.offered - r.atCard) / r.interrupts : 0;
  const rate = perSecond(r.interrupts, r);
  return [
    round(perSecond(r.atCard, r)),
    round(perSecond(r.atSocket, r)),
    rate ? `${round(rate)}${per >= 1.05 ? `, for ${per.toFixed(per < 10 ? 1 : 0)} packets each` : ""}` : "none",
    r.delivered ? (r.wait < 995 ? `${Math.round(r.wait)} µs` : `${(r.wait / 1000).toFixed(1)} ms`) : "–",
  ];
}
export const say = (step: number, r: Result): string => `Of ${round(rateAt(step))} packets a second, the program gets ${r.delivered ? round(Math.min(got(r), rateAt(step))) : "none"}.`;

export function render(): string {
  const { mode, step } = FIRST;
  const r = at(mode, step);
  const modes = MODES.map((m) => `<button type="button" role="radio" aria-checked="${m === mode}" data-mode="${m}" disabled>${NAMES[m]}</button>`).join("");
  const tick = (v: number) => `<span style="top:${f((y(v) / H) * 100)}%">${count(v)}</span>`;
  const rates: [number, string][] = [[0, "1,000"], [20, "10,000"], [40, "100,000"], [60, "1 million"]];
  return `<div class="iq-modes" role="radiogroup" aria-label="When the card may interrupt" data-part="modes">${modes}</div>
<p class="iq-say" data-part="say" aria-live="polite">${say(step, r)}</p>
<div class="iq-chart"><div class="iq-plot"><div class="iq-ticks" aria-hidden="true">${[0, 200000, 400000].map(tick).join("")}</div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Packets per second the program gets, against packets per second that arrive"><path class="iq-all" d="${all()}"/><g data-part="old"></g><path class="iq-line" data-part="line" d="${curve(mode, step)}"/></svg>
<div class="iq-dots" data-part="dots" aria-hidden="true">${dots(mode, step)}</div><div class="iq-names" data-part="names" aria-hidden="true"></div>
<span class="iq-every" aria-hidden="true">every packet</span><span class="iq-real" data-part="real"${dots(mode, STEPS) ? "" : " hidden"}>measured on Linux</span><span class="iq-here" data-part="here" style="left:${f((step / STEPS) * 100)}%;top:${f((y(got(r)) / H) * 100)}%"></span></div>
<input type="range" name="rate" min="0" max="${STEPS}" value="${step}" aria-label="Packets arriving per second" aria-valuetext="${round(rateAt(step))} packets a second" disabled>
<div class="iq-rates" aria-hidden="true">${rates.map(([s, w]) => `<span style="left:${f((s / STEPS) * 100)}%">${w}</span>`).join("")}</div><p class="iq-axis" aria-hidden="true">packets arriving per second</p></div>
<p class="iq-title">What the CPU does for ${(ROW * ROWS) / 1000} milliseconds, in lines of ${ROW / 1000} ms</p>
<svg class="iq-rows" viewBox="0 0 ${ROW} ${ROWS * 10 - 2}" preserveAspectRatio="none" role="img" aria-label="The CPU's time, by what it does" data-part="rows">${rows(r.spans)}</svg>
<ul class="iq-shares" data-part="shares">${DOINGS.map(([d, w], i) => `<li class="iq-${d}"><span>${w}</span> <b>${shares(r)[i]}</b></li>`).join("")}</ul>
<dl class="iq-facts" data-part="facts">${["dropped by the card, per second", "dropped by the kernel, per second", "interrupts per second", "median wait of a packet the program gets"].map((w, i) => `<div><dt>${w}</dt><dd>${facts(r)[i]}</dd></div>`).join("")}</dl>`;
}
