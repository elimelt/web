// Markup of the story figure: the text with every run of four tokens that
// came before underlaid, and under it what the model gave each token.

import opening from "./opening.json" with { type: "json" };
import { repeats } from "./model.ts";

export interface Told {
  prompt: string;
  pieces: string[];
  tokens: number[];
  p: number[];
}

/** Tokens a story may have here. */
export const MOST = 200;
export const START = { prompt: "Mom said", temperature: 0, topP: 1 };

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function textHtml(t: Told): string {
  const again = repeats(t.tokens);
  let out = `<b>${esc(t.prompt)}</b>`;
  for (let i = 0; i < t.pieces.length; ) {
    let j = i;
    while (j < t.pieces.length && again[j] === again[i]) j++;
    const s = esc(t.pieces.slice(i, j).join("")).replace(/\n/g, "<br>");
    out += again[i] ? `<mark>${s}</mark>` : s;
    i = j;
  }
  return out;
}

export function barsSvg(t: Told): string {
  const again = repeats(t.tokens);
  return t.p.map((p, i) => `<rect x="${i}" y="${(100 - 100 * p).toFixed(1)}" width="0.8" height="${Math.max(100 * p, 0.4).toFixed(1)}"${again[i] ? ' class="ds-again"' : ""}/>`).join("");
}

export function readout(t: Told): string {
  const n = t.tokens.length;
  if (!n) return "The model ended the story at its first token.";
  const again = repeats(t.tokens).filter(Boolean).length;
  const stop = n < MOST ? ` The story ended after ${n} tokens.` : "";
  return `<mark>${Math.round((100 * again) / n)}%</mark> of it repeats earlier text.${stop}`;
}

export const temperature = (t: number): string => (t === 0 ? "0 (greedy)" : t.toFixed(1));
export const topP = (p: number): string => (p >= 1 ? "1 (all)" : p.toFixed(2));

export function render(): string {
  const told = opening as Told;
  return `<div class="ds-knobs">
<label class="ds-prompt"><span>Opening</span><input type="text" name="prompt" value="${START.prompt}" maxlength="120" spellcheck="false" autocomplete="off" disabled></label>
<label><span>Temperature <output name="t">${temperature(START.temperature)}</output></span><input type="range" name="temperature" min="0" max="1.5" step="0.1" value="${START.temperature}" disabled></label>
<label><span>Top-p <output name="tp">${topP(START.topP)}</output></span><input type="range" name="topP" min="0.5" max="1" step="0.05" value="${START.topP}" disabled></label>
<button type="button" name="again" disabled>Draw again</button>
</div>
<p class="ds-text" data-part="text" lang="en">${textHtml(told)}</p>
<p class="ds-read" data-part="read">${readout(told)}</p>
<div class="ds-strip" aria-hidden="true"><p>Each token’s probability, <mark>blue</mark> where the text repeats</p><div class="ds-bars"><svg viewBox="0 0 ${MOST} 100" preserveAspectRatio="none" data-part="bars">${barsSvg(told)}</svg><i>1</i><i>0</i></div></div>`;
}
