// Markup for the five programs. As built, every answer shows; the script hides
// each until the reader has guessed.

import { count, esc } from "#lib/format.ts";
import { GUESSES, PROGRAMS, length, sizeOf, type Program } from "./model.ts";

const code = (text: string): string =>
  esc(text)
    .replace(/\b(def|for|in|while|if)\b/g, "<i>$1</i>")
    .replace(/step\(\)/g, "<b>step()</b>");

/** 1.10, 4.00, 2.17, but 1,024. */
export const times = (factor: number): string => `×${factor < 100 ? factor.toFixed(2) : count(Math.floor(factor))}`;

function row(p: Program): string {
  const n = sizeOf(p);
  const a = p.count(n);
  const b = p.count(2 * n);
  const off = b / a > 100;
  const buttons = GUESSES.map((g) => `<button type="button" value="${g.id}" aria-pressed="false">${g.label}</button>`).join(" ");
  return `<li class="fp-row" data-program="${p.name}" data-right="${p.right}" data-at-n="${a}" data-open>
<pre class="fp-code"><code>${code(p.code)}</code></pre>
<div class="fp-side">
<div class="fp-run"><span class="fp-n">n = ${count(n)}</span> <span class="fp-track"><i class="fp-bar fp-first" style="width:${length(1).toFixed(2)}%"></i></span> <span class="fp-count">${count(a)}</span></div>
<div class="fp-run"><span class="fp-n">n = ${count(2 * n)}</span> <span class="fp-track"><i class="fp-bar fp-answer${off ? " fp-off" : ""}" style="width:${length(b / a).toFixed(2)}%"></i><i class="fp-guess" hidden></i></span> <span class="fp-count"><span class="fp-answer">${count(b)}</span></span></div>
<div class="fp-pick" role="group" aria-label="Steps of ${p.name} when n doubles">${buttons}</div>
<p class="fp-why"><span class="fp-answer"><b>${times(b / a)}</b> <span data-part="why">${p.why}</span></span></p>
<p class="fp-said" role="status"></p>
</div>
</li>`;
}

export function render(): string {
  return `<ol class="fp-rows">${PROGRAMS.map(row).join("\n")}</ol>
<p class="fp-foot">The numbers count calls to <code>step()</code>. Read n as the number of items in the input, such as the length of a list. <code>calls</code> starts at 10, because 1,024 would mean more than 10<sup>308</sup> steps. Each program’s bars are measured against its own first run. A dashed outline is your guess.</p>`;
}
