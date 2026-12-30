// Markup for the ranked goals and the decisions that hang on their order.

import { esc } from "#lib/format.ts";
import { GOALS, TEXT, settleAll, type Goal, type Settled } from "./model.ts";

export function goalHtml(g: Goal, i: number): string {
  const was = GOALS.indexOf(g);
  return `<span class="rg-n">${i + 1}</span><span>${esc(TEXT[g])}</span><span class="rg-was">${i === was ? "" : `was ${was + 1}`}</span>`;
}

const item = (s: Settled): string => `<li${s.asBuilt ? "" : ' class="rg-new"'}>
<span class="rg-q">${esc(s.decision.question)}</span>
<strong>${esc(s.answer)}</strong>
<span class="rg-why"><b>${esc(TEXT[s.by])}:</b> ${esc(s.why)}</span>
<span class="rg-lost"><b>For the other option:</b> ${s.against.map((g) => esc(TEXT[g])).join("; ")}</span>
</li>`;

export const decisionsHtml = (order: readonly Goal[]): string => settleAll(order).map(item).join("");

export function tally(order: readonly Goal[]): string {
  const changed = settleAll(order).filter((s) => !s.asBuilt).map((s) => s.decision.short);
  if (!changed.length) return order.every((g, i) => g === GOALS[i]) ? "All five decisions match the Internet as it was built." : "All five decisions stay as the Internet was built.";
  const last = changed.pop()!;
  const names = changed.length ? `${changed.join(", ")} and ${last}` : last;
  return `${["One", "Two", "Three", "Four"][changed.length]} of the five ${changed.length ? "change" : "changes"}: ${names}.`;
}

export function render(): string {
  const goals = GOALS.map((g, i) => `<li data-goal="${g}"><button type="button" value="${g}" aria-label="${esc(TEXT[g])}: put first" disabled>${goalHtml(g, i)}</button></li>`).join("");
  return `<p class="rg-tally" data-part="tally" aria-live="polite">${tally(GOALS)}</p>
<div class="rg-both"><div class="rg-goals"><p class="rg-above"><span>Fundamental goal, always first</span> ${TEXT.join}</p>
<ol data-part="goals">${goals}</ol>
<p class="rg-tools"><button type="button" name="clark" disabled>Clark’s order</button> <button type="button" name="business" disabled>Commercial order</button></p></div>
<ul class="rg-made" data-part="decisions">${decisionsHtml(GOALS)}</ul></div>`;
}
