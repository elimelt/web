// Markup: the name typed, the machine it is typed on, and what is asked.

import { MACHINES, TYPED, lookup, refusal } from "./model.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export const WHERE: [string, string][] = [["pod", "in a Kubernetes pod"], ["laptop", "on an office laptop"]];

export function askedHtml(typed: string, machine: string): string {
  const no = refusal(typed);
  if (no) return `<p class="ds-sum">${no}</p>`;
  const asked = lookup(typed, MACHINES[machine]);
  const rows = asked
    .map((a) => `<li class="${a.yes ? "ds-yes" : "ds-no"}"><span><b>${esc(a.name)}</b>${a.suffix}</span><em>${a.yes ? "yes" : "no"}</em></li>`)
    .join("");
  const wrong = 2 * asked.filter((a) => !a.yes).length;
  const words = wrong === 0 ? "none of them for a name that doesn’t exist" : wrong === 2 * asked.length ? "all for names that don’t exist" : `${wrong} of them for names that don’t exist`;
  return `<ol>${rows}</ol><p class="ds-sum">${2 * asked.length} queries, ${words}.</p>`;
}

export function render(): string {
  return `<div class="ds-top"><label class="ds-name">Look up <input type="text" name="typed" value="${TYPED}" maxlength="60" size="24" autocomplete="off" autocapitalize="none" spellcheck="false" disabled></label>
<fieldset><legend class="sr">Where</legend>${WHERE.map(([v, t], i) => `<label><input type="radio" name="where" value="${v}"${i ? "" : " checked"} disabled><span>${t}</span></label>`).join("")}</fieldset></div>
<div data-part="asked" aria-live="polite">${askedHtml(TYPED, "pod")}</div>`;
}
