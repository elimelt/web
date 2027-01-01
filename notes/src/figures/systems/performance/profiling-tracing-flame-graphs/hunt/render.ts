// Markup of the flame graph: boxes placed in percent, so names keep their size
// at any width. Choosing a function only switches classes on them.

import { count, esc } from "#lib/format.ts";
import { CAUGHT, DRAWN, FUNCTIONS, ROWS, SAMPLES, ceiling, covered, find } from "./model.ts";

export type Choice = { fn: number } | { query: string } | null;

/** Chosen at first: the function whose own time is split over two boxes. */
export const START = { fn: FUNCTIONS.findIndex((f) => f.name === "LinkInlineProcessor._findBracketEnds") };

export const share = (n: number): string => `${((100 * n) / SAMPLES).toFixed(1)}%`;
const pc = (n: number): string => `${((100 * n) / SAMPLES).toFixed(3)}%`;
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const words = (n: number): string => WORDS[n] ?? String(n);

/** The function's name, without its class where the box is too short for both. */
function label(name: string, width: number): string {
  if (width < 0.014) return "";
  const text = name.length <= width * 135 ? name : name.replace(/^.*\./, "");
  return `<span>${esc(text)}</span>`;
}

export function chart(): string {
  return DRAWN.map((b, i) => {
    const f = FUNCTIONS[b.fn];
    const pos = `left:${pc(b.left)};width:${pc(b.samples)};--row:${b.row}`;
    const own = b.own ? `<i style="width:${((100 * b.own) / b.samples).toFixed(2)}%"></i>` : "";
    const on = b.fn === START.fn;
    return `<div class="fh-box${on ? " fh-on" : ""}" role="button" tabindex="${i ? -1 : 0}" data-id="${b.id}" data-fn="${b.fn}" aria-pressed="${on}" aria-label="${esc(f.name)}, ${share(b.samples)} wide" style="${pos}">${own}${label(f.name, b.samples / SAMPLES)}</div>`;
  }).join("");
}

const bar = (name: string, n: number, cls: string): string =>
  `<div class="fh-bar"><span>${name}</span><b>${share(n)}</b><span class="fh-track"><i class="${cls}" style="width:${pc(n)}"></i></span></div>`;

export function panel(c: Choice): string {
  if (!c || ("query" in c && !c.query.trim())) {
    return `<p class="fh-name">No function selected</p><p>Click a box, or move with the arrow keys. All boxes of the same function are highlighted.</p>`;
  }
  if ("query" in c) {
    const hits = find(c.query);
    const n = covered((f) => hits.has(f));
    if (!hits.size) return `<p class="fh-name">“${esc(c.query)}”</p><p>No function name in this recording contains it.</p>`;
    return `<p class="fh-name">“${esc(c.query)}”</p>${bar("on the stack", n, "fh-calls")}<p>${hits.size === 1 ? "One function matches" : `${hits.size} functions match`}. Each sample is counted once, however many of its boxes match.</p>`;
  }
  const f = FUNCTIONS[c.fn];
  const boxes = DRAWN.filter((b) => b.fn === c.fn).length;
  const rank = f.own ? `Rank ${f.rank} of ${CAUGHT} functions by self time, drawn in ${words(boxes)} ${boxes === 1 ? "box" : "boxes"}.` : "No sample was taken in its own code.";
  const gain = `Without its self time, the program would run <b>${ceiling(f.own / SAMPLES).toFixed(2)}×</b> as fast.`;
  return `<p class="fh-name">${esc(f.name)} <span>${esc(f.place)}</span></p>${bar("self time", f.own, "fh-own")}${bar("in what it calls", f.inclusive - f.own, "fh-calls")}<p>${rank} ${gain}</p>`;
}

export function render(): string {
  return `<div class="fh-chart fh-chosen" data-part="chart" role="group" aria-label="Flame graph of ${count(SAMPLES)} samples" style="--rows:${ROWS}">${chart()}</div>
<div class="fh-foot"><div class="fh-panel" data-part="panel" aria-live="polite">${panel(START)}</div>
<div class="fh-about"><label>Search names <input type="search" name="q" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" disabled></label>
<p>${count(SAMPLES)} samples of Python-Markdown 3.11.4. Boxes narrower than 0.5% are left out.</p></div></div>`;
}
