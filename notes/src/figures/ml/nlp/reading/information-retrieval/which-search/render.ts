// Four real claims, and where each search put the cited abstract (recorded by
// which_search.py).

import { count, esc } from "#lib/format.ts";
import { ordinal } from "../index/words.ts";
import claims from "./claims.json" with { type: "json" };

type Search = "words" | "vectors";
export const CLAIMS = claims;

/** Why, in the order of claims.json. */
const WHY = [
  "The abstract never says <i>doubles</i> or <i>years</i>. It says <i>nucleotide sequence database</i>.",
  "Only one abstract has the word <i>onchocerciasis</i>, and none has <i>ivermectin</i>.",
  "<i>vCJD</i> comes near the end, after the part that the encoder reads.",
  "For <i>co-IR blockade</i> and <i>adverse events</i> the abstract has <i>immunotherapy</i> and <i>immunotoxicity</i>.",
];

const DECADES = [1, 10, 100, 1000];
const x = (rank: number): string => ((100 * Math.log10(rank)) / Math.log10(5183)).toFixed(2);

function track(words: number, vectors: number): string {
  const [a, b] = [words, vectors].map((r) => Number(x(r))).sort((p, q) => p - q);
  const dot = (kind: Search, rank: number) =>
    `<span class="ws-dot ws-${kind}${Number(x(rank)) > 60 ? " ws-end" : ""}" style="left:${x(rank)}%"><b>${kind} ${ordinal(rank)}</b></span>`;
  return `<div class="ws-track"><span class="ws-span" style="left:${a}%;width:${(b - a).toFixed(2)}%"></span>${dot("words", words)}${dot("vectors", vectors)}</div>`;
}

export function render(): string {
  const items = CLAIMS.map((c, i) => {
    return `<li><p class="ws-claim">${esc(c.claim)}</p><p class="ws-title">${esc(c.title.replace(/\.$/, ""))}</p><div class="ws-answer">${track(c.words, c.vectors)}<p>${WHY[i]}</p></div></li>`;
  }).join("");
  const axis = DECADES.map((d) => `<span style="left:${x(d)}%">${count(d)}</span>`).join("");
  return `<p class="ws-head">Under each claim is the title of the abstract cited for it, and its rank in each search.</p><ol>${items}</ol><p class="ws-axis" aria-hidden="true">${axis}</p><p class="ws-foot">rank of the cited abstract, first at the left</p>`;
}
