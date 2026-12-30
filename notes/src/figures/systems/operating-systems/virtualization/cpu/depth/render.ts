import { count, esc } from "#lib/format.ts";
import { heads, track, type Lane } from "../lanes.ts";
import { EXECUTED, EXITS, RETURNS, STEPS, score } from "./model.ts";

const list = (names: string[]): string => names.map((n) => `<code>${esc(n)}</code>`).join(", ").replace(/, ([^,]*)$/, " and $1");

export function verdict(marks: readonly boolean[]): string {
  const s = score(marks);
  const all = `Of the ${count(EXECUTED)} instructions that ran, ${EXITS} left the guest, and ${RETURNS} of those got as far as the C program.`;
  if (!s.marked) return all;
  if (!s.missed.length && !s.extra.length) return `${all} You marked exactly the ones that leave.`;
  const parts = [s.missed.length ? `${list(s.missed)} left and you hadn’t marked ${s.missed.length > 1 ? "them" : "it"}` : "", s.extra.length ? `${list(s.extra)} stayed` : ""].filter(Boolean);
  return `${all} Against your marks: ${parts.join("; ")}.`;
}

export function render(): string {
  const rows = STEPS.map(
    (s, i) => `<li class="cd-row" data-i="${i}"><label><input type="checkbox" name="leaves" disabled><code>${esc(s.text)}</code></label><span class="cd-gloss">${esc(s.gloss)}</span><span class="cd-answer">${track(0, s.depth as Lane, 0, s.depth === 2 ? "ln-out" : "ln-kvm")}<span class="cd-why">${esc(s.why)}</span><span class="cd-sr">${["stays in the guest", "leaves to KVM", "leaves to KVM and on to the program"][s.depth]}</span></span></li>`,
  ).join("");
  return `<div class="cd-top"><span class="cd-ask">Which leave?</span>${heads(["guest", "KVM", "hyp.c"])}</div>
<ol class="cd-rows">${rows}</ol>
<p class="cd-foot"><button type="button" data-part="run" disabled>Run the guest</button><span data-part="say" aria-live="polite">${verdict(STEPS.map(() => false))}</span></p>`;
}
