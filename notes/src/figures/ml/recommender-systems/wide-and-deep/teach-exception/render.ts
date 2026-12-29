// The two tables of scores and the words around them, as strings: the build draws the
// opening state with these, the browser every later one.

import { KINDS, OFF, SIZES, START, UNSEEN, same, solve } from "./model.ts";
import type { Cell, Outcome, Side } from "./model.ts";

/** One decimal, a real minus sign, and never "−0.0". */
export const num = (x: number): string => {
  const s = Math.abs(x).toFixed(1);
  return x < 0 && s !== "0.0" ? `−${s}` : s;
};
const signed = (x: number): string => (x > 0 ? `+${num(x)}` : num(x));
export const pair = ([r, c]: Cell): string => `${KINDS[r]} × ${KINDS[c]}`;

/** A disc for a liked pair, a ring for a disliked one; the area shows how much. */
function mark(value: number): string {
  const wide = 66 * Math.sqrt(Math.min(2.6, Math.abs(value)) / 1.6);
  if (wide < 9) return `<i class="we-none"></i>`;
  const edge = ((100 - wide) / 2).toFixed(1);
  return `<i class="${value > 0 ? "we-like" : "we-dislike"}" style="inset:${edge}%"></i>`;
}

export function cellHtml(side: Side, exceptions: Cell[], cell: Cell): string {
  const [r, c] = cell;
  const off = side.off[r][c];
  const wrong = off > OFF ? `<i class="we-wrong" style="opacity:${(0.14 + 0.46 * Math.min(1, off / 2.3)).toFixed(2)}"></i>` : "";
  const held = exceptions.some((e) => same(e, cell)) ? `<i class="we-exception"></i>` : "";
  const unseen = same(cell, UNSEEN) ? `<i class="we-unseen"></i>` : "";
  return `${wrong}${mark(side.scores[r][c])}${held}${unseen}`;
}

export function tableHtml(side: Side, exceptions: Cell[], label: string): string {
  const head = `<span></span>${KINDS.map((k) => `<span class="we-col">${k}</span>`).join("")}`;
  const rows = KINDS.map((k, r) => `<span class="we-row">${k}</span>${KINDS.map((_, c) => `<div class="we-cell" data-cell="${r}-${c}">${cellHtml(side, exceptions, [r, c])}</div>`).join("")}`).join("");
  return `<div class="we-table" role="group" aria-label="${label}">${head}${rows}</div>`;
}

const wrongText = (n: number): string => (n ? `<b class="we-bad">${n} ${n === 1 ? "pair" : "pairs"} wrong</b>` : "<b>none wrong</b>");

export const leftFoot = (o: Outcome): string => `${wrongText(o.embeddings.wrong)}, with ${o.embeddings.numbers} numbers`;
export function rightFoot(o: Outcome): string {
  const k = o.crosses.weights.length;
  return `${wrongText(o.crosses.wrong)}, with ${o.crosses.numbers - k} numbers and ${k} ${k === 1 ? "weight" : "weights"}`;
}

/** What the data and both models say about one pair. */
export function about(o: Outcome, exceptions: Cell[], cell: Cell): string {
  const [r, c] = cell;
  const left = num(o.embeddings.scores[r][c]);
  if (same(cell, UNSEEN)) {
    return `<b>${pair(cell)}</b> has never been shown to anyone, so there is nothing to learn a weight from. The embeddings answer all the same: ${left}.`;
  }
  const k = exceptions.findIndex((e) => same(e, cell));
  const beside = k < 0 ? "with crosses beside them" : `with a cross of ${signed(o.crosses.weights[k])} beside them`;
  return `<b>${pair(cell)}</b> is ${num(o.data[r][c])} in the data. Embeddings alone say ${left}; ${beside}, the score is ${num(o.crosses.scores[r][c])}.`;
}

export const full = `Four exceptions are all this table takes. Click one of them to withdraw it.`;

const KEY = [
  ['<i class="we-like" style="inset:8%"></i>', "tends to install"],
  ['<i class="we-dislike" style="inset:8%"></i>', "tends not to"],
  ['<i class="we-wrong" style="opacity:.45"></i>', "score is wrong"],
  ['<i class="we-exception"></i>', "your exception"],
  ['<i class="we-unseen"></i>', "never shown"],
]
  .map(([icon, words]) => `<span><b>${icon}</b>${words}</span>`)
  .join("");

export function render(): string {
  const exceptions = [START];
  const o = solve(exceptions, SIZES[0]);
  const sizes = SIZES.map((d) => `<label><input type="radio" name="we-size" value="${d}"${d === SIZES[0] ? " checked" : ""} disabled><span>${d}</span></label>`).join("");
  return `<p class="we-ask">Each row is people with one kind of app, each column a kind they are shown. Click a pair to make it an exception, up to four.</p>
<div class="we-pair">
<div class="we-side"><div class="we-head"><b>Embeddings alone</b><fieldset class="we-sizes"><legend>Numbers in each</legend>${sizes}</fieldset></div>
<div data-part="left">${tableHtml(o.embeddings, exceptions, "Scores from embeddings alone")}</div>
<p class="we-foot" data-part="left-foot">${leftFoot(o)}</p></div>
<div class="we-side"><div class="we-head"><b>Embeddings of 2, and crosses</b></div>
<div data-part="right">${tableHtml(o.crosses, exceptions, "Scores from embeddings and crosses together")}</div>
<p class="we-foot" data-part="right-foot">${rightFoot(o)}</p></div>
</div>
<p class="we-about" data-part="about" aria-live="polite">${about(o, exceptions, START)}</p>
<p class="we-key">${KEY}</p>`;
}
