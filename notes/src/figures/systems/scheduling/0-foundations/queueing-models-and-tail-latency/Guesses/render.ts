// Markup for the guesses: a row for each change on one logarithmic scale.

import { BUDGET, HIGH, LOW, ROWS, allOpen, isOpen, label, place, result, start, type State } from "./model.ts";

const f = (x: number): string => x.toFixed(2);
const at = (ms: number): string => `left:${f(place(ms))}%`;
const TICKS = [1, 5, 100];
const kindOf = (ms: number): string => (ms <= BUDGET ? "gu-in" : "gu-over");

export function rows(s: State): string {
  const next = ROWS.find(([c]) => !isOpen(s, c))?.[0];
  return ROWS.map(([c, name, what]) => {
    const r = result("rare", c);
    const open = isOpen(s, c);
    const guess = s.guesses.get(c);
    const track = `<div class="gu-result"><i class="gu-tail" style="${at(r.p99)};width:${f(place(r.p999) - place(r.p99))}%"></i><i class="gu-body" style="${at(r.p50)};width:${f(place(r.p99) - place(r.p50))}%"></i><b class="gu-dot ${kindOf(r.p99)}" style="${at(r.p99)}"></b><b class="${kindOf(r.p99)}" style="${at(r.p99)}">${label(r.p99)} ms</b></div>${
      guess ? `<em style="${at(guess)}">you: ${label(guess)}</em>` : ""
    }`;
    const slider = open ? "" : ` role="slider" tabindex="0" aria-label="${name}: guess its p99 in milliseconds" aria-valuemin="${LOW}" aria-valuemax="${HIGH}" aria-valuenow="50" aria-valuetext="50 ms"`;
    return `<div class="gu-row${open ? "" : " gu-closed"}" data-change="${c}"><p><strong>${name}</strong> <small>${what}</small></p><div class="gu-track"${slider}><i class="gu-budget-line" style="${at(BUDGET)}"></i>${track}${
      open ? "" : `<span class="gu-ask">${c === next ? "where will its p99 land?" : "?"}</span><span class="gu-ghost" hidden></span>`
    }</div></div>`;
  }).join("");
}

export const foot = (s: State): string =>
  allOpen(s)
    ? "The four new workers help least. One queue needs nothing new and helps most."
    : `<button type="button" data-act="all">Show them all</button>`;

const scale = (): string =>
  `<div class="gu-scale" aria-hidden="true"><div>${TICKS.map((t) => `<span style="${at(t)}">${t} ms</span>`).join("")}<span class="gu-budget" style="${at(BUDGET)}">${BUDGET} ms budget</span></div></div>`;

export function render(): string {
  const s = start();
  return `<p class="gu-how">Dot: <strong>p99</strong>. Bar: back to the median. Thin line: on to p99.9, which one request in 1,000 exceeds.</p>
<div class="gu-plot">${scale()}<div data-part="rows">${rows(s)}</div></div>
<p class="gu-foot"><span data-part="foot">${foot(s)}</span><output data-part="said" aria-live="polite"></output></p>`;
}

/** The same rows without the 40 ms requests, each with the p99 it had before. */
export function renderSmooth(): string {
  const drawn = ROWS.map(([c, name]) => {
    const was = result("rare", c).p99;
    const now = result("smooth", c).p99;
    const from = Math.min(was, now);
    const wide = place(Math.max(was, now)) - place(from);
    return `<div class="gu-row"><p><strong>${name}</strong></p><div class="gu-track"><i class="gu-budget-line" style="${at(BUDGET)}"></i><div class="gu-result"><i class="gu-tail" style="${at(from)};width:${f(wide)}%"></i><b class="gu-dot gu-was" style="${at(was)}"></b><b class="gu-dot ${kindOf(now)}" style="${at(now)}"></b><b class="${kindOf(now)}" style="${at(now)}">${label(now)} ms</b></div></div></div>`;
  }).join("");
  return `<p class="gu-how">Grey ring: p99 <strong>with</strong> the 40 ms requests. Coloured dot: <strong>without</strong> them, at the same load.</p>
<div class="gu-plot">${scale()}${drawn}</div>`;
}
