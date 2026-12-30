import { esc } from "#lib/format.ts";
import { CLASSES } from "../softmax.ts";
import { features, LARGEST, MOST, RATE, reading, review, start, type State } from "./model.ts";

const minus = (t: string): string => t.replace("-", "−");
export const fixed = (v: number, d: number): string => minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d));
const signed = (v: number): string => (v > 0.0005 ? "+" : "") + fixed(v, 3);

const FEATURES = ["good words", "bad words", "always"];

const head = (s: State, j: number): string => {
  const n = features(s)[j];
  const count = j === 2
    ? `<span class="count"><b>1</b></span>`
    : `<span class="count"><button type="button" data-less="${j}" aria-label="One ${j ? "bad" : "good"} word less"${n === 0 ? " disabled" : ""}>−</button><b>${n}</b><button type="button" data-more="${j}" aria-label="One ${j ? "bad" : "good"} word more"${n === MOST ? " disabled" : ""}>+</button></span>`;
  return `<th scope="col">${FEATURES[j]}${count}</th>`;
};

/** A correction as a bar from the middle of its cell, on one scale in every state. */
const bar = (v: number): string => {
  const w = (Math.min(1, Math.abs(v) / MOST) * 50).toFixed(2);
  return `<i class="track"><i class="move" style="width:${w}%;${v < 0 ? "right" : "left"}:50%"></i></i>`;
};

export function tableHtml(s: State): string {
  const r = reading(s);
  const rows = CLASSES.map((c, k) => {
    const cells = s.W[k].map((w, j) => {
      const id = `${k},${j}`;
      const picked = s.picks.includes(id);
      const weight = `<b>${fixed(w, 2)}</b>`;
      if (!s.shown) return `<td class="cell"><button type="button" class="guess" data-cell="${id}" aria-pressed="${picked}" aria-label="${c}, ${FEATURES[j]}, weight ${fixed(w, 2)}">${weight}<span class="fix" aria-hidden="true">?</span></button></td>`;
      return `<td class="cell${picked ? " picked" : ""}">${weight}${bar(r.D[k][j])}<span class="fix">${signed(r.D[k][j])}</span></td>`;
    });
    const p = r.p[k];
    return `<tr class="c${k}"><th scope="row"><label><input type="radio" name="truth" value="${k}"${s.truth === k ? " checked" : ""} disabled><span>${c}</span></label></th>${cells.join("")}<td class="score">${fixed(r.scores[k], Math.abs(r.scores[k]) < 100 ? 2 : 1)}</td><td class="prob"><i style="width:${(p * 100).toFixed(1)}%"></i><b>${p.toFixed(3)}</b></td></tr>`;
  });
  const sums = r.sums.map((v) => `<td>${s.shown ? fixed(v, 3) : "?"}</td>`).join("");
  return `<table><thead><tr><th scope="col">a person said</th>${[0, 1, 2].map((j) => head(s, j)).join("")}<th scope="col">score</th><th scope="col">probability</th></tr></thead><tbody>${rows.join("")}</tbody><tfoot><tr><th scope="row">corrections add to</th>${sums}<td></td><td></td></tr></tfoot></table>`;
}

export function noteHtml(s: State): string {
  const r = reading(s);
  if (!s.shown) return "Press the two weights that you think should change most.";
  const hit = s.picks.filter((p) => LARGEST.includes(p)).length;
  const verdict = s.steps || !s.picks.length ? "" : `${hit === 2 ? "Both right. " : hit ? "One of the two. " : "Neither of these two. "}`;
  const after = s.steps ? `after ${s.steps} step${s.steps > 1 ? "s" : ""}` : "before any step";
  return `${verdict}Loss ${after}: <b>${fixed(r.loss, 3)}</b>`;
}

export const reviewHtml = (s: State): string => `“${esc(review(s.words))}”`;

export function render(s: State = start()): string {
  return `<p class="review" data-part="review">${reviewHtml(s)}</p>
<div data-part="table">${tableHtml(s)}</div>
<div class="foot"><span data-part="note" aria-live="polite">${noteHtml(s)}</span><span class="acts"><button type="button" class="act" name="go" disabled>Take a step</button><button type="button" class="act quiet" name="again" disabled>Start over</button></span></div>
<p class="hint">The small number under a weight is its correction. A step adds ${RATE === 0.1 ? "a tenth" : RATE} of it to the weight.</p>`;
}
