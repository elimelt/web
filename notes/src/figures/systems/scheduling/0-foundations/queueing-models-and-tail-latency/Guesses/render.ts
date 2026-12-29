// Markup for the guesses: a row for each change on one logarithmic scale.

import { BUDGET, HIGH, LOW, ROWS, allOpen, isOpen, label, place, result, start, type State } from "./model.ts";

const f = (x: number): string => x.toFixed(2);
const at = (ms: number): string => `left:${f(place(ms))}%`;
const TICKS = [1, 5, 100];

export function rows(s: State): string {
  const next = ROWS.find(([c]) => !isOpen(s, c))?.[0];
  return ROWS.map(([c, name, what]) => {
    const r = result(s.kind, c);
    const open = isOpen(s, c);
    const guess = s.kind === "rare" ? s.guesses.get(c) : undefined;
    const track = `<div class="gu-result"><i class="gu-tail" style="${at(r.p99)};width:${f(place(r.p999) - place(r.p99))}%"></i><i class="gu-body" style="${at(r.p50)};width:${f(place(r.p99) - place(r.p50))}%"></i><b class="gu-dot ${r.p99 <= BUDGET ? "gu-in" : "gu-over"}" style="${at(r.p99)}"></b><b class="${r.p99 <= BUDGET ? "gu-in" : "gu-over"}" style="${at(r.p99)}">${label(r.p99)} ms</b></div>${
      guess ? `<em style="${at(guess)}">you: ${label(guess)}</em>` : ""
    }`;
    const slider = open ? "" : ` role="slider" tabindex="0" aria-label="${name}: guess its p99 in milliseconds" aria-valuemin="${LOW}" aria-valuemax="${HIGH}" aria-valuenow="50" aria-valuetext="50 ms"`;
    return `<div class="gu-row${open ? "" : " gu-closed"}" data-change="${c}"><p><strong>${name}</strong> <small>${what}</small></p><div class="gu-track"${slider}><i class="gu-budget-line" style="${at(BUDGET)}"></i>${track}${
      open ? "" : `<span class="gu-ask">${c === next ? "where will its p99 land?" : "?"}</span><span class="gu-ghost" hidden></span>`
    }</div></div>`;
  }).join("");
}

export const foot = (s: State): string =>
  s.kind === "smooth"
    ? `<button type="button" data-act="rare">Bring the 40 ms requests back</button>`
    : allOpen(s)
      ? `<button type="button" data-act="smooth">Same load without the 40 ms requests</button>`
      : `<button type="button" data-act="all">Show them all</button>`;

/** Which requests the rows are about, and how to read a row. */
export const key = (s: State): string =>
  `${s.kind === "smooth" ? "No 40 ms requests: exponential times, same average." : "One request in 200 takes 40 ms, the others 0.8."} Bar: from the median to <strong>p99</strong>. Thin line: on to p99.9.`;

export function render(): string {
  const s = start();
  const scale = TICKS.map((t) => `<span style="${at(t)}">${t} ms</span>`).join("");
  return `<p class="gu-key" data-part="key">${key(s)}</p>
<div class="gu-plot"><div class="gu-scale" aria-hidden="true"><div>${scale}<span class="gu-budget" style="${at(BUDGET)}">${BUDGET} ms budget</span></div></div><div data-part="rows">${rows(s)}</div></div>
<p class="gu-foot"><span data-part="foot">${foot(s)}</span><output data-part="said" aria-live="polite"></output></p>`;
}
