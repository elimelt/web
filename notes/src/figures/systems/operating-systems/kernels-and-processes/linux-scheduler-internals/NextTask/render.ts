// Markup for one choice: a row per task, and the CPU time handed out so far.
import { NAMES, PICKS, SLICE, at, eligible, turn, why, type Pick } from "./model.ts";

const ms = (x: number): string => Math.abs(x).toFixed(2);
/** A place on the axis, seen from the even share. A deadline can lie behind it. */
export const signed = (x: number): string => `${x < 0 ? "−" : "+"}${ms(x)}`;
const pct = (x: number): string => `${x.toFixed(2)}%`;
const total = PICKS.reduce((a, p) => a + p.ran, 0);

/** The state of the three tasks at one choice, with the task that ran outlined. */
export function rowsHtml(p: Pick): string {
  const rows = NAMES.map((n) => {
    const t = p.tasks[n];
    if (!t) return `<div class="nt-row nt-${n} nt-asleep"><span class="nt-head"><b>${n}</b> <span>asleep</span></span><span class="nt-track"></span></div>`;
    const [v, d] = t;
    const behind = eligible(p, n);
    const said = `${ms(v - p.V)} ms ${behind ? "behind" : "ahead"}, deadline at ${signed(d - p.V)}`;
    return `<div class="nt-row nt-${n}${behind ? " nt-behind" : ""}${p.run === n ? " nt-ran" : ""}"><span class="nt-head"><b>${n}</b> <span class="nt-said">${said}</span></span><span class="nt-track"><i class="nt-share" style="left:${pct(at(p.V))}"></i><i class="nt-left" style="left:${pct(at(v))};width:${pct(at(d) - at(v))}"></i><i class="nt-dot" style="left:${pct(at(v))}"></i></span></div>`;
  });
  return rows.join("");
}

/** The turns up to and including choice k. */
export function givenHtml(k: number): string {
  return PICKS.slice(0, k + 1)
    .map((p) => `<i class="nt-${p.run}" style="width:${pct((p.ran / total) * 100)}">${p.ran > 1.1 ? p.run : ""}</i>`)
    .join("");
}

export const sayHtml = (k: number): string => `Choice ${k + 1} of ${PICKS.length}. ${PICKS[k].woke ? "The editor has just woken up. " : ""}${why(PICKS[k])} ${turn(PICKS[k])}`;

export function render(): string {
  const slices = NAMES.map((n) => `${n} ${SLICE[n]} ms`).join(", ");
  return `<p class="nt-say" data-part="say" aria-live="polite">${sayHtml(0)}</p>
<div class="nt-rows" data-part="rows">${rowsHtml(PICKS[0])}</div>
<div class="nt-foot"><span class="nt-given-label">CPU given</span><span class="nt-given" data-part="given" role="img" aria-label="CPU time given so far, in order">${givenHtml(0)}</span></div>
<div class="nt-act"><button type="button" class="nt-step" data-part="previous" disabled>Previous choice</button> <button type="button" class="nt-step" data-part="next" disabled>Next choice</button></div>
<p class="nt-key">The outlined task is the one that ran. The upright mark is an even share, and both numbers are distances from it, in ms of CPU time. The dot is the task's position, filled if the task is eligible and hollow if it is ahead, and its line ends at its deadline. Slices: ${slices}. A line shorter than the slice is a request partly used.</p>`;
}
