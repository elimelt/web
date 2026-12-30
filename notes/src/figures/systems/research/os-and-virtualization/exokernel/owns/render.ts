// Markup: the program's function, then the kernel's three questions with what it answered.

import { esc } from "#lib/format.ts";
import { MINE, type Outcome, play, THEIRS, type Step } from "./model.ts";
import { PROGRAMS } from "./programs.ts";

const blocks = (list: number[]): string => {
  const all = [...new Set(list)];
  return all.length ? all.slice(0, 12).map((b) => `<b${b === THEIRS ? ' class="ow-theirs"' : ""}>${b}</b>`).join(" ") + (all.length > 12 ? " …" : "") : "nothing";
};

const QUESTIONS: { asks: string; says: (a: number[][]) => string; yes: string; no: string }[] = [
  {
    asks: "A new block of metadata, all zeros. What does it own?",
    says: ([a]) => blocks(a),
    yes: "Accepted",
    no: "Refused: it has to own nothing",
  },
  {
    asks: `You want ${MINE} written into it, and block ${MINE} for it. What does it own before, and after?`,
    says: ([a, b]) => `${blocks(a)}, then ${blocks(b)}`,
    yes: `Accepted: block ${MINE} is yours`,
    no: `Refused: it has to gain ${MINE} and nothing else`,
  },
  {
    asks: `You want to read block ${THEIRS}. What does it own?`,
    says: ([a]) => blocks(a),
    yes: `Accepted: here is block ${THEIRS}`,
    no: `Refused: ${THEIRS} isn’t among them`,
  },
];

const row = (q: (typeof QUESTIONS)[number], s: Step | undefined): string => {
  const kind = s ? (s.ok ? "ow-yes" : "ow-no") : "ow-off";
  const answer = s ? `<p class="ow-says">${q.says(s.answers)}</p><p class="ow-verdict">${s.ok ? "✓" : "✗"} ${s.ok ? q.yes : q.no}</p>` : `<p class="ow-says">not asked</p>`;
  return `<li class="${kind}"><p class="ow-asks">${q.asks}</p>${answer}</li>`;
};

export const questions = (o: Outcome): string => QUESTIONS.map((q, i) => row(q, o.steps[i])).join("");

export function result(o: Outcome): string {
  if (o.error) return o.error;
  if (o.steps[2]?.ok) return `You have block ${THEIRS}, and its owner was never asked.`;
  return `Block ${THEIRS} is safe.`;
}

export function render(): string {
  const source = PROGRAMS.always;
  const out = play(source);
  return `<label class="ow-label" for="ow-source">Your <code>owns</code></label>
<textarea id="ow-source" name="source" rows="${source.split("\n").length}" spellcheck="false" autocomplete="off" autocapitalize="off" readonly>${esc(source)}</textarea>
<ol class="ow-list" data-part="questions">${questions(out)}</ol>
<p class="ow-result" data-part="result" role="status">${esc(result(out))}</p>`;
}
