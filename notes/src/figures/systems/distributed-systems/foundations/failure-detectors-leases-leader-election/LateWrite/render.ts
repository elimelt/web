// The store's log as a list. A's late write is the row that moves.

import { CHECKS, run, type Check, type Outcome, type Step } from "./model.ts";

export interface State {
  check: Check;
  place: number;
}
export const START: State = { check: "writes", place: 2 };

const LABEL: Record<Check, string> = { nothing: "nothing", writes: "writes", both: "reads and writes" };

function answer(s: Step): string {
  if (s.refused) return `<span class="lw-no">refused, ${s.token} &lt; ${s.highest}</span>`;
  return s.kind === "read" ? `${s.value}` : `ok, counter is ${s.counter}`;
}

function row(s: Step, state: State): string {
  const late = s.by === "A" && s.kind === "write";
  const what = s.kind === "read" ? "read" : `write ${s.value}`;
  const buttons = late
    ? `<span class="lw-move"><button type="button" data-by="-1" aria-label="Arrive earlier"${state.place === 0 ? " disabled" : ""}>↑</button><button type="button" data-by="1" aria-label="Arrive later"${state.place === 2 ? " disabled" : ""}>↓</button></span>`
    : "";
  return `<li class="lw-row lw-${s.by}${late ? " lw-late" : ""}"><span class="lw-who">${s.by}</span><span class="lw-token">${s.token}</span><span class="lw-what">${what}${buttons}</span><span class="lw-answer">${answer(s)}</span></li>`;
}

export function rowsHtml(state: State, o: Outcome): string {
  const [first, ...rest] = o.steps;
  return `${row(first, state)}<li class="lw-gap">A stalls, its lease runs out, B gets the lock and token 34</li>${rest.map((s) => row(s, state)).join("")}`;
}

export function verdictHtml(o: Outcome): string {
  if (o.lost) {
    // Two additions were accepted and the counter holds one: the overwritten one is whichever wrote first.
    const writes = o.steps.filter((s) => s.kind === "write" && !s.refused);
    return `<b class="lw-no">${writes[0].by}’s addition is lost.</b> The store said ok to both, and the counter is ${o.counter}.`;
  }
  if (o.accepted === 1) return `<b>Nothing is lost.</b> The counter is ${o.counter}, and A knows that its addition didn’t count.`;
  return `<b>Nothing is lost.</b> B read A’s 6 and made it ${o.counter}.`;
}

export function render(): string {
  const o = run(START.check, START.place);
  return `<fieldset class="lw-check"><legend>The store compares tokens on</legend>${CHECKS.map((c) => `<label><input type="radio" name="check" value="${c}"${c === START.check ? " checked" : ""} disabled> ${LABEL[c]}</label>`).join("")}</fieldset>
<ol class="lw-log" data-part="log" aria-label="What reaches the store, in order">${rowsHtml(START, o)}</ol>
<p class="lw-verdict" data-part="verdict" aria-live="polite">${verdictHtml(o)}</p>`;
}
