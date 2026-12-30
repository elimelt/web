// Markup: the name typed, the machine it is typed on, and what is asked.

import { TYPED, lookup, refusal, type Asked } from "./model.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export const WHERE: [string, string][] = [["pod", "in a Kubernetes pod"], ["laptop", "on an office laptop"]];

/** The last label stays with its dot when a long name wraps. */
function split({ name, suffix }: Asked): string {
  const cut = suffix.length < 2 ? 0 : suffix.lastIndexOf(".", suffix.length - 2) + 1;
  return `<b class="ds-typed">${esc(name)}</b>${suffix.slice(0, cut)}<span class="ds-end">${suffix.slice(cut)}</span>`;
}

export function askedHtml(typed: string, machine: string): string {
  const no = refusal(typed);
  if (no) return `<p class="ds-sum">${no}</p>`;
  const asked = lookup(typed, machine);
  const rows = asked
    .map((a) => `<li class="ds-try ds-${a.answer}"><span class="ds-full">${split(a)}</span><em class="ds-answer">${a.answer === "outside" ? "yes, if it exists" : a.answer}</em></li>`)
    .join("");
  const wrong = 2 * asked.filter((a) => a.answer === "no").length;
  const words = wrong === 0 ? "none of them for a name that doesn’t exist" : wrong === 2 * asked.length ? "all for names that don’t exist" : `${wrong} of them for names that don’t exist`;
  return `<ol class="ds-tries">${rows}</ol><p class="ds-sum">${2 * asked.length} queries, ${words}.</p>`;
}

export function render(): string {
  return `<div class="ds-top"><label class="ds-name">Look up <input class="ds-input" type="text" name="typed" value="${TYPED}" maxlength="60" size="24" autocomplete="off" autocapitalize="none" spellcheck="false" disabled></label>
<fieldset class="ds-where"><legend class="ds-hidden">Where</legend>${WHERE.map(([v, t], i) => `<label class="ds-option"><input class="ds-radio" type="radio" name="where" value="${v}"${i ? "" : " checked"} disabled><span>${t}</span></label>`).join("")}</fieldset></div>
<div class="ds-asked" data-part="asked" aria-live="polite">${askedHtml(TYPED, "pod")}</div>`;
}
