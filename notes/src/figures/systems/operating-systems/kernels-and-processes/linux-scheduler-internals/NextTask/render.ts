// Markup for one choice: a row per task, and the CPU time handed out so far.
import { NAMES, PICKS, SLICE, at, dueFirst, eligible, furthestBehind, why, type Name, type Pick } from "./model.ts";

const ms = (x: number): string => Math.abs(x).toFixed(2);
const pct = (x: number): string => `${x.toFixed(2)}%`;
const total = PICKS.reduce((a, p) => a + p.ran, 0);

/** The state of the three tasks at choice k; run is set once the kernel's choice is shown. */
export function rowsHtml(p: Pick, guess: Name | null, shown: boolean, live: boolean): string {
  const rows = NAMES.map((n) => {
    const t = p.tasks[n];
    if (!t) return `<button type="button" class="nt-row nt-${n} nt-asleep" disabled><span class="nt-head"><b>${n}</b> <span>asleep</span></span><span class="nt-track"></span></button>`;
    const [v, d] = t;
    const behind = eligible(p, n);
    const said = `${ms(v - p.V)} ms ${behind ? "behind" : "ahead"}, due in ${ms(d - p.V)}`;
    const cls = `nt-row nt-${n}${behind ? " nt-behind" : ""}${shown && p.run === n ? " nt-ran" : ""}${guess === n ? " nt-guess" : ""}`;
    return `<button type="button" class="${cls}" data-task="${n}"${live && !shown ? "" : " disabled"}><span class="nt-head"><b>${n}</b> <span class="nt-said">${said}</span></span><span class="nt-track"><i class="nt-share" style="left:${pct(at(p.V))}"></i><i class="nt-left" style="left:${pct(at(v))};width:${pct(at(d) - at(v))}"></i><i class="nt-dot" style="left:${pct(at(v))}"></i></span></button>`;
  });
  return rows.join("");
}

export function givenHtml(k: number, shown: boolean): string {
  const n = shown ? k + 1 : k;
  const parts = PICKS.slice(0, n).map((p) => `<i class="nt-${p.run}" style="width:${pct((p.ran / total) * 100)}" title="${p.run}, ${ms(p.ran)} ms"></i>`);
  return parts.join("");
}

export const askHtml = (k: number): string => `Choice ${k + 1} of ${PICKS.length}. ${PICKS[k].woke ? "The editor has just woken up. " : ""}Who should run next?`;

export const saidHtml = (k: number, guess: Name | null): string => why(PICKS[k], guess);

export function scoreHtml(right: number): string {
  const n = PICKS.length;
  const of = (f: (p: Pick) => Name) => PICKS.filter((p) => f(p) === p.run).length;
  return ` You matched the kernel ${right} times in ${n}. Always running the one furthest behind matches ${of(furthestBehind)}, and always the one due first ${of(dueFirst)}.`;
}

export function render(): string {
  const wants = NAMES.map((n) => `${n} ${SLICE[n]}`).join(", ");
  return `<p class="nt-say" data-part="say" aria-live="polite">${askHtml(0)}</p>
<div class="nt-rows" data-part="rows">${rowsHtml(PICKS[0], null, false, false)}</div>
<div class="nt-foot"><span class="nt-given-label">CPU given</span><span class="nt-given" data-part="given" role="img" aria-label="CPU time given so far">${givenHtml(0, false)}</span></div>
<div class="nt-act"><button type="button" class="nt-next" data-part="next" hidden>Next choice</button></div>
<p class="nt-key">The dot is the CPU time a task has had, hollow if that is more than its share. The upright mark is an even share, and the line runs on to the task’s deadline. Slices asked for: ${wants}.</p>`;
}
