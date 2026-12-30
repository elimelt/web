// Markup for the word walk: the review as a column of words, each moving the
// sum left (bad) or right (good) from where the word above left it.

import { count, esc } from "#lib/format.ts";
import data from "../../../../../../../content/ml/nlp/reading/classification-experiments/nb-figure.json" with { type: "json" };
import { DEFAULT, LIMIT, OPENING, SMOOTHING, build, walk, type Data, type Model, type Step, type Walk } from "./model.ts";

/** The axis runs from -EDGE to EDGE; a walk that leaves it shows an arrow. */
const EDGE = 6;
const MARKS = [-6, -3, 0, 3, 6];

export const model: Model = build(data as unknown as Data);

const at = (x: number) => ((Math.max(-EDGE, Math.min(EDGE, x)) + EDGE) / (2 * EDGE)) * 100;
const pct = (x: number) => `${x.toFixed(2)}%`;

export function signed(x: number): string {
  if (Number.isNaN(x)) return "none";
  if (!Number.isFinite(x)) return x > 0 ? "+∞" : "−∞";
  if (Math.abs(x) < 0.005) return "0.00";
  return (x > 0 ? "+" : "−") + Math.abs(x).toFixed(2);
}

/** A probability of "good" in words that never round to certainty. */
export function chance(p: number): string {
  const x = p * 100;
  if (p === 0 || p === 1) return `${x}%`;
  if (x < 0.1) return "under 0.1%";
  if (x > 99.9) return "over 99.9%";
  return `${x < 1 || x > 99 ? x.toFixed(1) : x.toFixed(0)}%`;
}

function bar(s: Step): string {
  if (Number.isNaN(s.from)) return "";
  const a = at(s.from);
  const b = Number.isNaN(s.to) ? at(s.weight) : at(s.to);
  const end = Number.isNaN(s.to) ? s.weight : s.to;
  const side = s.weight >= 0 ? "ww-good" : "ww-bad";
  const off = Math.abs(end) > EDGE ? `<b class="ww-off" style="left:${pct(at(end))}">${end > 0 ? "›" : "‹"}</b>` : "";
  return `<i class="${side}" style="left:${pct(Math.min(a, b))};width:${pct(Math.abs(b - a))}"></i><u style="left:${pct(b)}"></u>${off}`;
}

function row(s: Step): string {
  if (!s.seen) return `<li class="ww-row ww-unknown"><span class="ww-word">${esc(s.word)}</span><span class="ww-seen">not counted</span><span class="ww-plot">${Number.isFinite(s.to) ? `<u style="left:${pct(at(s.to))}"></u>` : ""}</span><span class="ww-num"></span></li>`;
  return `<li class="ww-row"><span class="ww-word">${esc(s.word)}</span><span class="ww-seen"><span title="uses in good reviews">${count(s.seen.good)}</span><span title="uses in bad reviews">${count(s.seen.bad)}</span></span><span class="ww-plot">${bar(s)}</span><span class="ww-num">${signed(s.weight)}</span></li>`;
}

export const rows = (w: Walk): string => w.steps.map(row).join("");

export function total(w: Walk): string {
  const none = Number.isNaN(w.sum);
  const x = at(none ? 0 : w.sum);
  const dot = none ? "" : `<b class="ww-dot ${w.sum > 0 ? "ww-good" : w.sum < 0 ? "ww-bad" : ""}" style="left:${pct(x)}"></b>`;
  return `<span class="ww-word">Sum</span><span class="ww-seen"></span><span class="ww-plot">${dot}</span><span class="ww-num">${signed(w.sum)}</span>`;
}

export function verdict(w: Walk): string {
  if (Number.isNaN(w.sum)) return `No answer: one word never occurs in good reviews and another never in bad ones, so both classes have probability 0.`;
  if (!w.steps.some((s) => s.seen)) return `No counted words: 50%.`;
  if (w.sum === 0) return `Both classes are equally likely: 50%.`;
  const good = w.sum > 0;
  return `Classified as <b class="${good ? "ww-good" : "ww-bad"}">${good ? "good" : "bad"}</b> with probability ${chance(good ? w.p : 1 - w.p)}.`;
}

export const share = (i: number): string => `${SMOOTHING[i].right}% of new reviews classified correctly`;

export function render(): string {
  const w = walk(model, OPENING, SMOOTHING[DEFAULT].alpha);
  const marks = MARKS.map((m) => `<span style="left:${pct(at(m))}">${chance(1 / (1 + Math.exp(-m)))}</span>`).join("");
  return `<label class="ww-line"><span class="ww-tag">Review</span><textarea name="review" rows="1" maxlength="${LIMIT}" spellcheck="false" autocomplete="off" disabled>${esc(OPENING)}</textarea></label>
<p class="ww-verdict" data-part="verdict" aria-live="polite">${verdict(w)}</p>
<div class="ww-row ww-head" aria-hidden="true"><span class="ww-word"></span><span class="ww-seen"><span><s>in </s>good<s> reviews</s></span><span><s>in </s>bad<s> reviews</s></span></span><span class="ww-plot"><span>‹ bad</span><span>good ›</span></span><span class="ww-num">weight</span></div>
<div class="ww-body"><ol data-part="rows">${rows(w)}</ol>
<div class="ww-row ww-sum" data-part="total">${total(w)}</div></div>
<div class="ww-row ww-axis" aria-hidden="true"><span class="ww-word"></span><span class="ww-seen"></span><span class="ww-plot">${marks}</span><span class="ww-num"></span></div>
<div class="ww-smooth"><label>Added to every count <input type="range" name="alpha-step" min="0" max="${SMOOTHING.length - 1}" step="1" value="${DEFAULT}" disabled> <output data-part="alpha">${count(SMOOTHING[DEFAULT].alpha)}</output></label><span data-part="share" aria-live="polite">${share(DEFAULT)}</span></div>`;
}
