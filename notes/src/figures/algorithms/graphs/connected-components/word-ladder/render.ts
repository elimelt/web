// Markup for the word ladder: two words, the component each is in, and the way
// between them if there is one.

import { count, esc } from "#lib/format.ts";
import type { Answer, End } from "./model.ts";

/** What the page shows before any script runs; the test compares it with the model. */
export const OPENING: Answer = {
  ends: [
    { word: "bread", name: "aahed", size: 14349 },
    { word: "toast", name: "aahed", size: 14349 },
  ],
  way: ["bread", "tread", "treat", "trest", "trist", "toist", "toast"],
};

const input = (which: "from" | "to", word: string): string =>
  `<input name="${which}" value="${word}" maxlength="5" size="5" aria-label="${which === "from" ? "First word" : "Second word"}" autocomplete="off" autocapitalize="none" spellcheck="false" disabled>`;

export function homeHtml(end: End): string {
  if (end.word.length < 5) return "five letters";
  if (!end.name) return "not in the list";
  if (end.size === 1) return "alone, no word is one letter away";
  return `one of ${count(end.size!)} words, the first is <b>${esc(end.name)}</b>`;
}

export function wayHtml({ ends, way }: Answer): string {
  if (!way) return ends.every((e) => e.name) ? `<p class="wl-none">No way across, in any number of steps.</p>` : `<p class="wl-none">&nbsp;</p>`;
  const steps = way.length - 1;
  const words = way.map((w, i) => {
    const at = i ? [...w].findIndex((c, k) => c !== way[i - 1][k]) : -1;
    return `<li>${at < 0 ? w : `${w.slice(0, at)}<b>${w[at]}</b>${w.slice(at + 1)}`}</li>`;
  });
  return `<ol class="wl-way" aria-label="${steps} ${steps === 1 ? "step" : "steps"}">${words.join("")}</ol><p class="wl-steps">${steps ? `${steps} ${steps === 1 ? "step" : "steps"}, and no way is shorter` : "The same word"}</p>`;
}

export function render(): string {
  const [a, b] = OPENING.ends;
  return `<div class="wl-ends"><div>${input("from", a.word)}<span class="wl-home" data-part="home-from">${homeHtml(a)}</span></div><span class="wl-to" aria-hidden="true">to</span><div>${input("to", b.word)}<span class="wl-home" data-part="home-to">${homeHtml(b)}</span></div></div>
<div class="wl-out" data-part="out" aria-live="polite">${wayHtml(OPENING)}</div>`;
}
