// Markup of the two loop figures. Every bar is placed in percent, so the
// browser side only has to change its numbers to make it slide.

import { LOOPS, TURNS, program, run, type Core, type Life, type Loop, type Reason, type Rule } from "./model.ts";

export const SPAN = 48; // cycles on the axis, at every setting
const GAP = 0.5; // between turns, in rows
export const START: Core = { rule: "values", width: 2, window: 16 };

export const RULES: [Rule, string][] = [
  ["listing", "in order"],
  ["names", "out of order, no renaming"],
  ["values", "out of order, renaming"],
];
export const LOOP_NAMES: [Loop, string][] = [
  ["list", "a linked list"],
  ["lists", "two linked lists"],
];
const KEYS: [Reason, string][] = [
  ["value", "its input arrived"],
  ["name", "its result register came free"],
  ["line", "the instruction before it had started"],
  ["window", "a window entry came free"],
  ["none", "it entered (no wait)"],
];

const pct = (x: number) => `${+x.toFixed(3)}%`;
const x = (cycle: number) => pct((cycle / SPAN) * 100);

/** Everything that moves: style and label of each piece, in the order of the markup. */
export function pieces(loop: Loop, core: Core) {
  const prog = program(loop);
  const { cycles, lives } = run(prog, core);
  const per = LOOPS[loop].length;
  const rows = prog.length + (TURNS - 1) * GAP;
  const y = (i: number) => ((i + Math.floor(i / per) * GAP) / rows) * 100;
  const h = 100 / rows;
  const place = (i: number, from: number, to: number) => `left:${x(from)};width:${x(to - from)};top:${pct(y(i))};height:${pct(h)}`;
  return {
    cycles,
    lives,
    inside: lives.map((l, i) => place(i, l.enter, l.leave)),
    bars: lives.map((l, i) => ({ style: place(i, l.start, l.ready), why: l.why, label: prog[i].cycles > 1 ? label(l, prog[i].text) : "" })),
    links: lives.map((l, i) => {
      if (l.from < 0) return { style: "display:none", why: l.why };
      const top = y(l.from) + h * 0.75;
      return { style: `left:${x(l.why === "window" ? l.enter : l.start)};top:${pct(top)};height:${pct(Math.max(0, y(i) + h * 0.5 - top))}`, why: l.why };
    }),
  };
}

function label(l: Life, text: string): string {
  const [, writes, reads] = text.match(/ld (x\d), 0\((x\d)\)/)!;
  return { value: `needs ${reads}`, name: `${writes} in use`, line: "in order", window: "no room", none: "" }[l.why];
}

const WHY: Record<Reason, string> = {
  value: "when its address arrived",
  name: "when the previous iteration was done with <code>x1</code>",
  line: "after every instruction before it",
  window: "when the oldest instruction left",
  none: "as soon as it had entered",
};

export function said(loop: Loop, core: Core): string {
  const { cycles, lives } = pieces(loop, core);
  const at = 3 * LOOPS[loop].length;
  return `<b>${cycles} cycles.</b> The load of iteration four starts in cycle ${lives[at].start}, ${WHY[lives[at].why]}.`;
}

export function plotHtml(loop: Loop, core: Core, ghost: boolean): string {
  const prog = program(loop);
  const per = LOOPS[loop].length;
  const p = pieces(loop, core);
  const old = ghost ? pieces(loop, { ...core, rule: "listing" }) : null;
  const rows = prog.length + (TURNS - 1) * GAP;
  const names = prog.map((o, i) => `<code style="top:${pct(((i + Math.floor(i / per) * GAP) / rows) * 100)};height:${pct(100 / rows)}">${o.text}</code>`).join("");
  const grid = [10, 20, 30, 40].map((c) => `<i class="og-grid" style="left:${x(c)}"></i>`).join("");
  return `<div class="og-plot" style="--rows:${rows}"><div class="og-names">${names}</div><div class="og-track" aria-hidden="true">${grid}${
    old ? old.bars.map((b) => `<i class="og-ghost" style="${b.style}"></i>`).join("") : ""
  }${p.inside.map((s) => `<i class="og-in" style="${s}"></i>`).join("")}${p.links.map((l) => `<i class="og-link" data-why="${l.why}" style="${l.style}"></i>`).join("")}${p.bars
    .map((b) => `<i class="og-bar" data-why="${b.why}" style="${b.style}"><span>${b.label}</span></i>`)
    .join("")}<i class="og-end" style="left:${x(p.cycles)}"></i></div></div>
<div class="og-axis" aria-hidden="true"><b>cycle</b>${[0, 10, 20, 30, 40].map((c) => `<span style="left:${x(c)}">${c}</span>`).join("")}</div>`;
}

export function legendHtml(loop: Loop, core: Core): string {
  const used = new Set(pieces(loop, core).lives.map((l) => l.why));
  return `<span>Started when</span>${KEYS.filter(([k]) => used.has(k)).map(([k, t]) => `<span class="og-key" data-why="${k}">${t}</span>`).join("")}<span class="og-key og-key-in">in the window</span>`;
}

const radios = <T extends string>(name: string, legend: string, options: [T, string][], on: T) =>
  `<div class="og-group" role="radiogroup" aria-label="${legend}"><span class="og-head">${legend}</span>${options.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${v === on ? " checked" : ""} disabled><span>${t}</span></label>`).join("")}</div>`;
const slider = (name: string, value: number) =>
  `<label class="og-window">Window <input type="range" name="${name}" min="4" max="16" value="${value}" disabled><output data-part="size">${value} instructions</output></label>`;

const frame = (controls: string, loop: Loop, core: Core, ghost: boolean) =>
  `<div class="og-controls">${controls}</div><p class="og-said" data-part="said" aria-live="polite">${said(loop, core)}</p><div data-part="plot">${plotHtml(loop, core, ghost)}</div><p class="og-legend" data-part="legend">${legendHtml(loop, core)}</p>`;

export const readingsHtml = () => frame(radios("og-rule", "Execution", RULES, START.rule) + slider("og-window", START.window), "records", START, true);

/** The same loop with the window as the only control. It opens at 12, the largest window that delays a miss. */
const WINDOW_START: Core = { ...START, window: 12 };
export const windowHtml = () => frame(slider("ow-window", WINDOW_START.window), "records", WINDOW_START, false);

export const CORES_START: Core = { rule: "values", width: 2, window: 8 };
export const coresHtml = () =>
  frame(
    radios("oc-loop", "Loop", LOOP_NAMES, "list") + radios("oc-width", "Instructions per cycle", [["2", "2"], ["4", "4"]], "2") + slider("oc-window", CORES_START.window),
    "list",
    CORES_START,
    false,
  );
