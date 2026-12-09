// Markup for the Naive Bayes evidence figure, shared by render.ts (build
// time) and client.ts (redraws on every edit or slider move).

import { esc, num } from "../../shared/format";
import { explain, type Explanation, type Model, type TokenRow } from "./model";
import { K_STEPS, MAX_CHARS, PRESETS } from "./presets";

/** Rows shown; the list always has this many so the figure keeps its height. */
export const ROWS = 7;
/** Half-width of the bar scale, in nats. Longer bars are clipped and marked. */
export const SCALE = 4;

const MINUS = "−";
/** Signed, two decimals, with a true minus; tiny values print as 0.00. */
export const signed = (x: number): string => (Math.abs(x) < 0.005 ? "0.00" : x > 0 ? `+${num(x, 2)}` : num(x, 2));

export const kLabel = (k: number): string => (k < 1 ? String(k) : k.toLocaleString("en-US"));

/** Typed words can be long; the note under the bars shows at most 14 characters of each. */
const short = (w: string): string => (w.length > 14 ? `${w.slice(0, 13)}…` : w);

/** Training counts under a word; five-digit counts are shortened (41.5k) so the pair fits a phone-width column. */
export const count = (n: number): string => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString("en-US"));

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function bar(x: number, extra = ""): string {
  const w = (Math.min(Math.abs(x), SCALE) / SCALE) * 50;
  const side = x >= 0 ? "nbay-pos" : "nbay-neg";
  const left = x >= 0 ? 50 : 50 - w;
  const clip = Math.abs(x) > SCALE ? " nbay-clip" : "";
  return `<span class="nbay-bar${extra}" aria-hidden="true"><span class="nbay-fill ${side}${clip}" style="left:${left.toFixed(2)}%;width:${w.toFixed(2)}%"></span></span>`;
}

function row(r: TokenRow): string {
  const times = r.n > 1 ? ` <span class="nbay-times">×${r.n}</span>` : "";
  const label = `${r.word}, ${plural(r.n, "occurrence", "occurrences")}, seen ${r.pos.toLocaleString("en-US")} times in positive and ${r.neg.toLocaleString("en-US")} in negative reviews, log ratio ${signed(r.contrib)}`;
  return `<li class="nbay-row" aria-label="${esc(label)}"><span class="nbay-tok"><span class="nbay-word">${esc(r.word)}${times}</span><span class="nbay-counts" aria-hidden="true">+${count(r.pos)} / ${MINUS}${count(r.neg)}</span></span>${bar(r.contrib)}<span class="nbay-val" aria-hidden="true">${signed(r.contrib)}</span></li>`;
}

export function rows(e: Explanation): string {
  const shown = e.rows.slice(0, ROWS).map(row);
  while (shown.length < ROWS) shown.push(`<li class="nbay-row nbay-empty" aria-hidden="true"></li>`);
  return shown.join("");
}

export function more(e: Explanation, vocab: number): string {
  const parts: string[] = [];
  const rest = e.rows.slice(ROWS);
  if (rest.length) {
    const s = rest.reduce((a, r) => a + r.contrib, 0);
    parts.push(`${plural(rest.length, "more word", "more words")} not shown, together ${signed(s)}.`);
  }
  if (e.dropped.length) {
    const names = e.dropped.slice(0, 3).map((d) => `“${esc(short(d.word))}”`);
    const extra = e.dropped.length > 3 ? ` and ${e.dropped.length - 3} more` : "";
    parts.push(`Not among the ${vocab.toLocaleString("en-US")} vocabulary words, so dropped: ${names.join(", ")}${extra}.`);
  }
  if (!e.tokens) parts.push("No tokens: the score is the prior alone.");
  return parts.join(" ");
}

export function total(e: Explanation): string {
  return `<span class="nbay-tok"><span class="nbay-word">Sum</span><span class="nbay-counts">prior ${signed(e.priorLogRatio)} + words</span></span>${bar(e.total, " nbay-sum")}<span class="nbay-val">${signed(e.total)}</span>`;
}

export function verdict(e: Explanation): string {
  const p = e.pPos;
  const ps = p > 0.999 ? "> 0.999" : p < 0.001 ? "< 0.001" : `= ${p.toFixed(3)}`;
  if (e.total === 0) return `P(positive | text) ${ps}; the two classes <strong>tie</strong>, so neither is predicted.`;
  return `P(positive | text) ${ps}; the classifier predicts <strong>${e.total > 0 ? "positive" : "negative"}</strong>.`;
}

/** Caption for a second instance on the same page (caption="short"). */
const SHORT_CAPTION = "The same classifier, scale and controls as the figure above, opened on another example.";

export interface State {
  preset: number;
  text: string;
  kIndex: number;
}

export function figureHtml(m: Model, s: State, caption: string): string {
  const k = K_STEPS[s.kIndex];
  const e = explain(m, s.text, k);
  const options = PRESETS.map((t, i) => `<option value="${i}"${i === s.preset ? " selected" : ""}>${esc(t)}</option>`).join("");
  return `<figure class="nbay" data-preset="${s.preset}" data-k="${s.kIndex}">
<form class="nbay-form" autocomplete="off">
<label class="nbay-pick"><span>Example</span><select name="preset" disabled>${options}<option value="-1"${s.preset < 0 ? " selected" : ""}>Your own text</option></select></label>
<textarea name="text" rows="2" maxlength="${MAX_CHARS}" spellcheck="false" aria-label="Review text to classify" disabled>${esc(s.text)}</textarea>
<label class="nbay-slider"><span>Smoothing α <output name="k-out">${kLabel(k)}</output></span><input type="range" name="k" min="0" max="${K_STEPS.length - 1}" step="1" value="${s.kIndex}" aria-valuetext="alpha = ${kLabel(k)}" disabled></label>
</form>
<div class="nbay-head" aria-hidden="true"><span>word</span><span class="nbay-axis"><span>${MINUS}${SCALE}</span><span>negative · positive</span><span>+${SCALE}</span></span><span>log ratio</span></div>
<ol class="nbay-rows" data-part="rows" aria-label="Words by the size of their contribution">${rows(e)}</ol>
<div class="nbay-row nbay-total" data-part="total">${total(e)}</div>
<p class="nbay-more" data-part="more">${more(e, m.words.length)}</p>
<p class="nbay-verdict" data-part="verdict" aria-live="polite">${verdict(e)}</p>
<figcaption>${caption === "short" ? SHORT_CAPTION : `Multinomial Naive Bayes trained on the 2,000 reviews of the Pang &amp; Lee polarity corpus (vocabulary: its ${m.words.length.toLocaleString("en-US")} most frequent words), computed in the browser. Each bar is a word's log P(w|+) − log P(w|−) in nats, times its count in the text; under each word are its training counts in positive / negative reviews (k = thousand). Bars beyond ±${SCALE} are clipped and end in a thick line at the edge of the scale. The prior ratio is 0 because the corpus is balanced.${caption ? ` ${esc(caption)}` : ""}`}</figcaption>
</figure>`;
}
