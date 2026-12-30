// Markup of claim 1100's results: every abstract is a line as long as it is,
// with a mark at each place it says one of the claim's words.

import { count, esc } from "#lib/format.ts";
import { LENGTHS, N, RIGHT, parse, rankOf, rarity, scores, title, top } from "../index/model.ts";
import { ordinal } from "../index/words.ts";
import strips from "./strips.json" with { type: "json" };

export const CLAIM = "Statins increase blood cholesterol.";
export const START = { k1: 1.2, b: 0 };
const HERE = RIGHT["1100"];
const Q = parse(CLAIM);
const MARKS = strips.marks as Record<string, number[][]>;
const LONGEST = Math.max(...Object.keys(MARKS).map((d) => LENGTHS[Number(d)]));
const WORDS = Q.words.map((w) => ({ text: w.text.toLowerCase(), df: w.term!.df, height: Math.round(6 + 3.4 * rarity(w.term!.df)) }));
/** In the legend the rarest word comes first. */
const LEGEND = [...WORDS].sort((a, b) => a.df - b.df);

function row(doc: number, rank: number, score: number): string {
  const n = LENGTHS[doc];
  const marks = MARKS[doc]
    .flatMap((at, w) => at.map((p) => `<i style="left:${((100 * (p + 0.5)) / n).toFixed(2)}%;height:${WORDS[w].height}px"></i>`))
    .join("");
  const said = WORDS.map((w, k) => (MARKS[doc][k].length ? `${w.text} ×${MARKS[doc][k].length}` : "")).filter(Boolean).join(", ");
  const right = doc === HERE;
  return `<li${right ? ' class="la-right"' : ""}><span class="la-rank">${rank}</span><div><p class="la-title">${esc(title(doc)!)}</p><div class="la-line" role="img" aria-label="${n} words: ${said}" style="width:${((100 * n) / LONGEST).toFixed(1)}%">${marks}</div></div><span class="la-score">${score.toFixed(1)}</span></li>`;
}

export function resultHtml(k1: number, b: number): { place: string; rows: string } {
  const s = scores(Q, k1, b);
  const rank = rankOf(s, HERE);
  const list = top(s, 6);
  if (rank > 6) list[5] = { doc: HERE, score: s[HERE], rank };
  return {
    place: `<b>${ordinal(rank)}</b> of ${count(N)} is the rank of the cited abstract`,
    rows: list.map((h, i) => (i === 5 && rank > 6 ? '<li class="la-gap" aria-hidden="true">⋮</li>' : "") + row(h.doc, h.rank, h.score)).join(""),
  };
}

const slider = (name: string, max: number, step: number, value: number, label: string, ends: [string, string]) =>
  `<label class="la-slider"><span><b>${label}</b><output name="${name}-out">${value.toFixed(name === "b" ? 2 : 1)}</output></span><input type="range" name="${name}" min="0" max="${max}" step="${step}" value="${value}" disabled><span class="la-ends"><small>${ends[0]}</small><small>${ends[1]}</small></span></label>`;

export function render(): string {
  const r = resultHtml(START.k1, START.b);
  const key = LEGEND.map((w) => `<span><i style="height:${w.height}px"></i>${w.text} <small>in ${count(w.df)}</small></span>`).join("");
  return `<p class="la-claim">${CLAIM}</p>
<div class="la-handles">${slider("b", 1, 0.05, START.b, "<i>b</i>, length", ["ignored", "in full"])}${slider("k1", 3, 0.1, START.k1, "<i>k</i><sub>1</sub>, repeats", ["count once", "count for more"])}</div>
<p class="la-place" data-part="place" aria-live="polite">${r.place}</p>
<ol class="la-rows" data-part="rows">${r.rows}</ol>
<p class="la-key">${key}<span class="la-of">of 5,183 abstracts</span></p>`;
}
