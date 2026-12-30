// Markup for the four sentences, each with its verdict and the three checks.

import { esc } from "#lib/format.ts";
import { CASES, right, type Case } from "./cases.ts";

const check = (name: string, ok: boolean): string => `<span class="${ok ? "ln-ok" : "ln-bad"}">${name} ${ok ? "right" : "wrong"}</span>`;

function caseHtml(c: Case): string {
  const text = `${esc(c.before)}<mark>${esc(c.phrase)}</mark>${esc(c.after)}`;
  return `<li><p class="ln-from">${esc(c.from)}</p><p class="ln-text${c.heading ? " ln-heading" : ""}">${text}</p><p class="ln-to">would open <a href="${c.toAt}">${esc(c.to)}</a></p><p class="ln-verdict"><b>${right(c) ? "Link." : "No link."}</b> <span class="ln-checks">${check("phrase", c.ok.phrase)} ${check("note", c.ok.note)} ${check("place", c.ok.place)}</span> ${esc(c.why)}</p></li>`;
}

export const render = (): string => `<ol>${CASES.map(caseHtml).join("")}</ol>`;
