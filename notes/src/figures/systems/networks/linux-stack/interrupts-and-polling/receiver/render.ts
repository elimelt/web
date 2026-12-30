// Markup for the receiver: how many packets the program gets at each rate, the
// dial under it, four milliseconds of the CPU set in lines like text, and the
// two places where a packet can wait.

import { count } from "#lib/format.ts";
import { RING, ROW, ROWS, SOCKET, STEPS, at, perSecond, rateAt, stepAt, type Doing, type Mode, type Result, type Span } from "./model.ts";
import measured from "./measured.json" with { type: "json" };

export const W = 600;
export const H = 240;
/** Packets per second at the top of the drawing. */
export const TOP = 440000;

export const NAMES: Record<Mode, string> = {
  each: "one interrupt per packet",
  poll: "interrupts off while the kernel works",
  hold: "the same, and the card waits 50 µs",
  ask: "interrupts off while the program works",
};
/** For the ends of the lines in the drawing, and the columns of the table. */
export const SHORT: Record<Mode, string> = { each: "one per packet", poll: "off for the kernel", hold: "card waits 50 µs", ask: "off for the program" };
/** The rule that another one changes, for comparison. */
export const BEFORE: Partial<Record<Mode, Mode>> = { poll: "each", hold: "poll", ask: "poll" };
export const DOINGS: [Doing | "idle", string][] = [
  ["interrupt", "interrupts"],
  ["kernel", "kernel, on packets"],
  ["waste", "kernel, on packets it then drops"],
  ["program", "the program"],
  ["idle", "idle"],
];

/** "poll 400000" */
export function read(state: string): { mode: Mode; step: number } {
  const [mode, rate] = state.split(" ");
  return { mode: mode as Mode, step: stepAt(Number(rate)) };
}

const f = (x: number): string => String(Math.round(x * 10) / 10);
export const x = (step: number): number => (step / STEPS) * W;
export const y = (perSec: number): number => H - (Math.min(perSec, TOP) / TOP) * H;
/** Packets per second the program gets: never more than come. */
export const got = (mode: Mode, step: number): number => Math.min(perSecond(at(mode, step).delivered, at(mode, step)), rateAt(step));

export function curve(mode: Mode, to: number): string {
  let d = "";
  for (let s = 0; s <= to; s++) d += `${s ? "L" : "M"}${f(x(s))},${f(y(got(mode, s)))}`;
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
    .map(([step, n]) => `<span class="iq-dot" style="left:${f((step * 100) / STEPS)}%;top:${f((y(n) / H) * 100)}%"></span>`).join("");

/** The rules tried before, each drawn whole. */
export const olds = (modes: Mode[]): string => modes.map((m) => `<path class="iq-old" d="${curve(m, STEPS)}"/>`).join("");
/** Where a line's name stands clear of every line, on a phone too: beside its
    peak, beside its rise, or under its right end. */
const SPOT: Record<Mode, [number, string]> = { each: [38, "iq-above"], poll: [STEPS, "iq-under"], hold: [49, "iq-beside"], ask: [49, "iq-beside"] };
export const names = (modes: Mode[]): string =>
  modes.map((m) => {
    const [step, side] = SPOT[m];
    return `<span class="iq-name ${side}" style="left:${f((step * 100) / STEPS)}%;top:${f((y(got(m, step)) / H) * 100)}%">${SHORT[m]}</span>`;
  }).join("");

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
  return (Object.keys(d) as Doing[]).map((k) => `<path class="iq-row iq-${k}" d="${d[k]}"/>`).join("");
}

const pct = (n: number): string => (n > 0 && n < 0.005 ? "under 1%" : `${Math.round(n * 100)}%`);
export const round = (n: number): string => count(n < 1000 ? Math.round(n) : Number(n.toPrecision(n < 1e5 ? 2 : 3)));
const idle = ({ busy }: Result): number => Math.max(0, 1 - busy.interrupt - busy.kernel - busy.waste - busy.program);
export function shares(r: Result): string[] {
  const { interrupt, kernel, waste, program } = r.busy;
  return [interrupt, kernel, waste, program, idle(r)].map(pct);
}
/** A place where packets wait: its name, how full it is, and what doesn't fit. */
export function places(mode: Mode, step: number): string {
  const r = at(mode, step);
  const scale = rateAt(step) / Math.max(r.offered, 1);
  const place = (name: string, size: number, holds: number, lost: number, cost: string) =>
    `<div class="iq-place${lost ? " iq-full" : ""}"><p class="iq-where">${name}, ${size} places</p><div class="iq-fill"><i class="iq-level" style="width:${f((100 * holds) / size)}%"></i></div><p class="iq-lost">${lost ? `<b class="iq-count">${round(lost * scale)}</b> a second dropped, ${cost}` : "every packet finds room"}</p></div>`;
  return place("the card’s ring", RING, r.ring, r.atCard, "before any work") + place("the program’s socket", SOCKET, r.socket, r.atSocket, "after the work");
}
/** Three numbers under this rule, beside the same under the rule it changes. */
export function table(mode: Mode, step: number): string {
  const modes = [mode, BEFORE[mode]].filter((m) => m !== undefined);
  const rate = (r: Result) => {
    const n = (r.interrupts / Math.max(r.offered, 1)) * rateAt(step), each = r.interrupts ? (r.offered - r.atCard) / r.interrupts : 0;
    const found = !n ? "&nbsp;" : each < 1.05 ? "1 packet each" : `${each.toFixed(each < 10 ? 1 : 0)} packets each`;
    return `${n ? round(n) : "none"}<small class="iq-each">${found}</small>`;
  };
  const wait = (r: Result) => (r.delivered ? (r.wait < 995 ? `${Math.round(r.wait)} µs` : `${(r.wait / 1000).toFixed(1)} ms`) : "–");
  const lines: [string, (r: Result) => string][] = [["interrupts per second", rate], ["median wait of a packet the program gets", wait], ["CPU left idle", (r) => pct(idle(r))]];
  return `<thead><tr><td class="iq-cell"></td>${modes.map((m, i) => `<th class="iq-cell iq-rule" scope="col">${i ? "compare: " : ""}${SHORT[m]}</th>`).join("")}</tr></thead><tbody>${lines.map(([name, say]) => `<tr><th class="iq-cell iq-what" scope="row">${name}</th>${modes.map((m) => `<td class="iq-cell">${say(at(m, step))}</td>`).join("")}</tr>`).join("")}</tbody>`;
}
export const say = (mode: Mode, step: number): string => `Of ${round(rateAt(step))} packets a second, the program gets ${at(mode, step).delivered ? round(got(mode, step)) : "none"}.`;

export function render(rules: Mode[], start: string): string {
  const { mode, step } = read(start);
  const r = at(mode, step);
  const modes = rules.map((m) => `<button class="iq-mode" type="button" role="radio" aria-checked="${m === mode}" data-mode="${m}" disabled>${NAMES[m]}</button>`).join("");
  const tick = (v: number) => `<span class="iq-tick" style="top:${f((y(v) / H) * 100)}%">${count(v)}</span>`;
  const rates: [number, string][] = [[0, "1,000"], [20, "10,000"], [40, "100,000"], [60, "1 million"]];
  return `<div class="iq-modes" role="radiogroup" aria-label="When the card may interrupt" data-part="modes">${modes}</div>
<p class="iq-say" data-part="say" aria-live="polite">${say(mode, step)}</p>
<div class="iq-chart"><div class="iq-plot"><div class="iq-ticks" aria-hidden="true">${[0, 200000, 400000].map(tick).join("")}</div><svg class="iq-draw" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Packets per second the program gets, against packets per second that arrive"><path class="iq-all" d="${all()}"/><g data-part="old"></g><path class="iq-line" data-part="line" d="${curve(mode, step)}"/></svg>
<div class="iq-dots" data-part="dots" aria-hidden="true">${dots(mode, step)}</div><div class="iq-names" data-part="names" aria-hidden="true"></div>
<span class="iq-every" aria-hidden="true">every packet</span><span class="iq-real" data-part="real"${dots(mode, STEPS) ? "" : " hidden"}>measured on Linux</span><span class="iq-here" data-part="here" style="left:${f((step / STEPS) * 100)}%;top:${f((y(got(mode, step)) / H) * 100)}%"></span></div>
<input class="iq-dial" type="range" name="rate" min="0" max="${STEPS}" value="${step}" aria-label="Packets arriving per second" aria-valuetext="${round(rateAt(step))} packets a second" disabled>
<div class="iq-rates" aria-hidden="true">${rates.map(([s, w]) => `<span class="iq-rate" style="left:${f((s / STEPS) * 100)}%">${w}</span>`).join("")}</div><p class="iq-axis" aria-hidden="true">packets arriving per second</p></div>
<p class="iq-title">What the CPU does in ${(ROW * ROWS) / 1000}&nbsp;ms, ${ROW / 1000}&nbsp;ms to a line</p>
<svg class="iq-rows" viewBox="0 0 ${ROW} ${ROWS * 10 - 2}" preserveAspectRatio="none" role="img" aria-label="The CPU's time, by what it does" data-part="rows">${rows(r.spans)}</svg>
<ul class="iq-shares" data-part="shares">${DOINGS.map(([d, w], i) => `<li class="iq-share iq-of-${d}"><span>${w}</span> <b>${shares(r)[i]}</b></li>`).join("")}</ul>
<p class="iq-title">How full the two queues are, on average</p>
<div class="iq-places" data-part="places">${places(mode, step)}</div>
<table class="iq-table" data-part="table">${table(mode, step)}</table>`;
}
