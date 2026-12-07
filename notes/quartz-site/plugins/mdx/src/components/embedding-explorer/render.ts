// Build-time markup and the drawing functions of the word embedding explorer.

import { esc, num } from "../../shared/format";
import initialJson from "../../../../../../content/ml/nlp/word-embeddings-experiments/figure/initial.json";

type Pair = [string, number];
interface Acc {
  correct: number;
  total: number;
  top_is_query: number;
  top_is_c: number;
  top_is_b: number;
  only_c: number;
}
interface Initial {
  n: number;
  d: number;
  questions: number;
  word: string;
  neighbours: Pair[];
  analogy: { q: [string, string, string]; ranks: [number, number, number]; excl: Pair[]; incl: Pair[] };
  accuracy: { excl: Acc; incl: Acc };
}
export const INITIAL = initialJson as Initial;

export const PRESET_WORDS = ["small", "good", "bank", "monday", "king"];
export const PRESET_ANALOGIES: [string, string, string][] = [
  ["man", "king", "woman"],
  ["he", "his", "she"],
  ["go", "went", "see"],
  ["good", "better", "bad"],
];

const fmt = (v: number) => Math.round(v).toLocaleString("en-US");
const pct = (a: number, b: number) => `${num((100 * a) / b, 1)}%`;

/** A ranked list of words with a bar for each cosine; marked words get a class. */
export function list(items: Pair[], marked: string[] = []): string {
  return items
    .map(([w, c], i) => {
      const mark = marked.includes(w) ? " ee-query" : "";
      const width = Math.max(0, Math.min(1, c)) * 100;
      return `<li class="ee-item${mark}"><span class="ee-rank">${i + 1}</span><span class="ee-word">${esc(w)}</span><span class="ee-bar"><span style="width:${width.toFixed(1)}%"></span></span><span class="ee-cos">${num(c, 3)}</span></li>`;
    })
    .join("");
}

export function ranksText(q: [string, string, string], ranks: [number, number, number]): string {
  const parts = q.map((w, i) => `<i>${"abc"[i]}</i> = ${esc(w)} ranks ${fmt(ranks[i])}`);
  return `Over all ${fmt(INITIAL.n)} words, by cosine with <i>b</i> − <i>a</i> + <i>c</i>: ${parts.join(", ")}.`;
}

export function accuracyText(acc: { excl: Acc; incl: Acc }, exclude: boolean): string {
  const { excl, incl } = acc;
  const on = (x: boolean) => (x === exclude ? ` class="ee-on"` : "");
  return (
    `<p>Over the ${fmt(excl.total)} questions of the Google analogy set whose four words are all in this vocabulary, 3CosAdd answers ` +
    `<strong${on(true)}>${fmt(excl.correct)} (${pct(excl.correct, excl.total)})</strong> correctly with <i>a</i>, <i>b</i> and <i>c</i> excluded and ` +
    `<strong${on(false)}>${fmt(incl.correct)} (${pct(incl.correct, incl.total)})</strong> without the exclusion. ` +
    `Without it, the top candidate is one of the query words in ${pct(incl.top_is_query, incl.total)} of questions, ` +
    `<i>c</i> in ${pct(incl.top_is_c, incl.total)} and <i>b</i> in ${pct(incl.top_is_b, incl.total)}. ` +
    `Ignoring <i>a</i> and <i>b</i> and returning the nearest neighbour of <i>c</i> answers ${fmt(excl.only_c)} (${pct(excl.only_c, excl.total)}).</p>`
  );
}

export function render(props: { src?: string }): string {
  const src = props.src ?? "";
  const I = INITIAL;
  const [a, b, c] = I.analogy.q;
  const wordButtons = PRESET_WORDS.map((w) => `<button type="button" name="w-${esc(w)}" data-word="${esc(w)}" disabled>${esc(w)}</button>`).join("");
  const anButtons = PRESET_ANALOGIES.map(
    (q, i) => `<button type="button" name="q-${i}" data-q="${esc(q.join(" "))}" disabled>${esc(q[0])} : ${esc(q[1])} :: ${esc(q[2])}</button>`,
  ).join("");
  return [
    `<figure class="ee" data-src="${esc(src)}">`,
    `<div class="ee-panel">`,
    `<p class="ee-title">Nearest neighbours by cosine similarity</p>`,
    `<div class="ee-inputs"><label class="ee-field"><span>Word</span><input type="text" name="word" value="${esc(I.word)}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled></label></div>`,
    `<div class="ee-presets">${wordButtons}</div>`,
    `<ol class="ee-list" data-part="nn">${list(I.neighbours)}</ol>`,
    `<p class="ee-note" data-part="nn-note"></p>`,
    `</div>`,
    `<div class="ee-panel">`,
    `<p class="ee-title">Analogy <i>a</i> : <i>b</i> :: <i>c</i> : ? by 3CosAdd</p>`,
    `<div class="ee-inputs ee-analogy">`,
    `<label class="ee-field"><span><i>a</i></span><input type="text" name="a" value="${esc(a)}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled></label>`,
    `<label class="ee-field"><span><i>b</i></span><input type="text" name="b" value="${esc(b)}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled></label>`,
    `<label class="ee-field"><span><i>c</i></span><input type="text" name="c" value="${esc(c)}" autocomplete="off" autocapitalize="off" spellcheck="false" disabled></label>`,
    `</div>`,
    `<div class="ee-presets">${anButtons}</div>`,
    `<label class="ee-check"><input type="checkbox" name="exclude" checked disabled> Exclude <i>a</i>, <i>b</i> and <i>c</i> from the candidates</label>`,
    `<ol class="ee-list" data-part="an">${list(I.analogy.excl, [a, b, c])}</ol>`,
    `<p class="ee-note" data-part="an-note">${ranksText(I.analogy.q, I.analogy.ranks)}</p>`,
    `</div>`,
    `<div class="ee-readout" data-part="acc" aria-live="polite">${accuracyText(I.accuracy, true)}</div>`,
    `<figcaption>Skip-gram vectors (${I.d} dimensions, window 5, 5 negative samples) trained with gensim on 7.0 million tokens of the Brown, Gutenberg, Reuters, ABC, movie review, web text and State of the Union corpora from nltk_data, cut to the ${fmt(I.n)} most frequent words and stored as 8-bit integers. Every list is computed in the browser from those vectors; query words are marked when they appear among the candidates.</figcaption>`,
    `</figure>`,
  ].join("");
}
