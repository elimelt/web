// Six real claims. The reader bets on words or vectors, then sees where each
// search put the right abstract (recorded by which_search.py).

import { count, esc } from "#lib/format.ts";
import { ordinal } from "../index/words.ts";
import claims from "./claims.json" with { type: "json" };

export type Bet = "words" | "vectors";
export const CLAIMS = claims.map((c) => ({ ...c, winner: (c.words < c.vectors ? "words" : "vectors") as Bet }));

/** Why, in the order of claims.json. */
const WHY = [
  "For <i>co-IR blockade</i> and <i>adverse events</i> the abstract has <i>immunotherapy</i> and <i>immunotoxicity</i>.",
  "Only one abstract has the word <i>onchocerciasis</i>, and none has <i>ivermectin</i>.",
  "The abstract never says <i>doubles</i> or <i>years</i>. It says <i>nucleotide sequence database</i>.",
  "<i>vCJD</i> comes near the end, and the encoder had stopped reading by then.",
  "Five abstracts name <i>CCL19</i>. This one is mostly about its relative, CCL21.",
  "<i>Blood pressure</i> and <i>glucose tolerance</i> are the claim’s two subjects in other words.",
];

const DECADES = [1, 10, 100, 1000];
const x = (rank: number): string => ((100 * Math.log10(rank)) / Math.log10(5183)).toFixed(2);

function track(words: number, vectors: number): string {
  const [a, b] = [words, vectors].map((r) => Number(x(r))).sort((p, q) => p - q);
  const dot = (kind: Bet, rank: number) =>
    `<span class="ws-dot ws-${kind}${Number(x(rank)) > 60 ? " ws-end" : ""}" style="left:${x(rank)}%"><b>${kind} ${ordinal(rank)}</b></span>`;
  return `<div class="ws-track"><span class="ws-span" style="left:${a}%;width:${(b - a).toFixed(2)}%"></span>${dot("words", words)}${dot("vectors", vectors)}</div>`;
}

export function render(): string {
  const items = CLAIMS.map((c, i) => {
    const bets = (["words", "vectors"] as const).map((k) => `<button type="button" name="bet" value="${k}" aria-pressed="false" disabled>${k}</button>`).join("");
    return `<li data-claim="${i}"><div class="ws-top"><div><p class="ws-claim">${esc(c.claim)}</p><p class="ws-title">${esc(c.title.replace(/\.$/, ""))}</p></div><div class="ws-bet" role="group" aria-label="Which search found it?">${bets}</div></div><div class="ws-answer" data-part="answer-${i}">${track(c.words, c.vectors)}<p>${WHY[i]}</p></div></li>`;
  }).join("");
  const axis = DECADES.map((d) => `<span style="left:${x(d)}%">${count(d)}</span>`).join("");
  return `<p class="ws-head">Under each claim is the title of its right abstract. Which search ranks it higher?</p><ol>${items}</ol><p class="ws-axis" aria-hidden="true">${axis}</p><p class="ws-foot"><span>rank of the right abstract, first at the left</span><output data-part="tally" aria-live="polite"></output></p>`;
}

export const tally = (right: number, made: number): string => (made ? `${right} of ${made} right${made === CLAIMS.length ? "" : " so far"}` : "");
