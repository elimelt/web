import { count, esc } from "#lib/format.ts";
import { heads, track, type Lane } from "../lanes.ts";
import { EXECUTED, EXITS, RETURNS, STEPS } from "./model.ts";

export const SUMMARY = `Of the ${count(EXECUTED)} instructions that ran, ${EXITS} left the guest, and ${RETURNS} of those reached the C program.`;

export const button = (glosses: boolean): string => (glosses ? "Show the exits" : "Show what each instruction does");

export function render(): string {
  const rows = STEPS.map(
    (s, i) => `<li class="cd-row" data-i="${i}"><span class="cd-code"><code>${esc(s.text)}</code></span><span class="cd-gloss">${esc(s.gloss)}</span><span class="cd-answer">${track(0, s.depth as Lane, 0, s.depth === 2 ? "ln-out" : "ln-kvm")}<span class="cd-why">${esc(s.why)}</span><span class="cd-sr">${["stays in the guest", "leaves to KVM", "leaves to KVM and on to the program"][s.depth]}</span></span></li>`,
  ).join("");
  return `<div class="cd-top"><span class="cd-ask">instruction</span>${heads(["guest", "KVM", "hyp.c"])}</div>
<ol class="cd-rows">${rows}</ol>
<p class="cd-foot"><button type="button" data-part="swap" disabled>${button(false)}</button><span>${SUMMARY}</span></p>`;
}
