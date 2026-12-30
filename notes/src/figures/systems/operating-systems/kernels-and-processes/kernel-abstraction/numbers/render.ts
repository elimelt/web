// Markup for the board of numbers, as Linux sets them.

import { esc } from "#lib/format.ts";
import type { Dial, Level } from "../twelve/model.ts";
import { GROUPS, LINUX, SHORT, line, meaning, type Line } from "./model.ts";

const ticks = (s: string): string => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");

const dial = (name: Dial, label: string, at: Level): string =>
  `<span class="nb-dial" role="radiogroup" aria-label="${esc(label)}">${[0, 3]
    .map((v) => `<label><input type="radio" name="${name}" value="${v}"${v === at ? " checked" : ""} disabled><span>${v}</span></label>`)
    .join("")}</span>`;

export function lineHtml(l: Line): string {
  const test = l.test ? `<span class="nb-test">${l.test}? <span class="nb-say">${l.verdict === "runs" ? "yes" : "no"}</span></span>` : `<span class="nb-test"></span>`;
  return `<code>${esc(SHORT[l.id])}</code>${test}<b class="nb-${l.verdict}">${l.verdict}</b>`;
}

export const meaningHtml = (all: string[]): string => all.map((s) => `<p>${ticks(s)}</p>`).join("");

export function render(): string {
  const groups = GROUPS.map((g) => {
    const lines = g.cases
      .map((id) => {
        const l = line(id, LINUX);
        return `<li data-line="${id}">${lineHtml(l)}</li>`;
      })
      .join("");
    const control = g.dial ? dial(g.dial, g.name, LINUX[g.dial]) : "";
    return `<div class="nb-group"><div class="nb-number"><p><strong>${esc(g.name)}</strong><span>${esc(g.where)}</span></p>${control}</div><ul>${lines}</ul></div>`;
  }).join("");
  return `<div class="nb-mode"><p><strong>The mode</strong><span>the low two bits of <code>cs</code></span></p>${dial("mode", "The mode", LINUX.mode)}</div>
<div class="nb-groups">${groups}</div>
<div class="nb-meaning" data-part="meaning" aria-live="polite">${meaningHtml(meaning(LINUX))}</div>`;
}
