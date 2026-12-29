// Markup for the four sentences. Without a script the verdicts are simply
// there; with one, each waits for the reader's answer.

import { esc } from "#lib/format.ts";
import { CASES, right, type Case } from "./cases.ts";

const check = (name: string, ok: boolean): string => `<span class="${ok ? "ln-ok" : "ln-bad"}">${name} ${ok ? "right" : "wrong"}</span>`;

function caseHtml(c: Case, i: number): string {
  const text = `${esc(c.before)}<mark>${esc(c.phrase)}</mark>${esc(c.after)}`;
  return `<li data-case="${i}"><p class="ln-from">${esc(c.from)}</p><p class="ln-text${c.heading ? " ln-heading" : ""}">${text}</p><p class="ln-to">would open <a href="${c.toAt}">${esc(c.to)}</a></p><div class="ln-ask"><button type="button" data-answer="yes" disabled>Link it</button><button type="button" data-answer="no" disabled>Leave it</button></div><p class="ln-verdict" aria-live="polite"><b>${right(c) ? "Link it." : "Leave it."}</b> <span class="ln-checks">${check("phrase", c.ok.phrase)} ${check("note", c.ok.note)} ${check("place", c.ok.place)}</span> ${esc(c.why)}</p></li>`;
}

export const render = (): string => `<ol>${CASES.map(caseHtml).join("")}</ol>`;
