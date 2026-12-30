// Markup: a score axis with one column a document, what the chosen loss
// charges for drawn on it, and the three totals above.

import { GRADES, HIGH, LETTERS, LOSSES, LOW, STATES, bill, type Bill, type Loss, type Show } from "./model.ts";

const W = 656;
const H = 340;
const TOP = HIGH + 0.35;
const SPAN = TOP - LOW + 0.45;
const N = GRADES.length;

/** Height of a score, as a share of the drawing from its top. */
export const share = (score: number): number => (TOP - score) / SPAN;
export const scoreAt = (part: number): number => TOP - part * SPAN;
const x = (doc: number): number => ((doc + 0.5) / N) * W;
const y = (score: number): number => share(score) * H;
const f = (v: number): string => v.toFixed(1);
const pct = (v: number): string => `${(100 * v).toFixed(2)}%`;

const NAMES: Record<Show, Record<Loss, string>> = {
  bills: { squared: "Squared error", pairs: "Pairs", ndcg: "NDCG lost" },
  pushes: { squared: "Squared error", pairs: "RankNet", ndcg: "LambdaRank" },
};
const SAYS: Record<Show, Record<Loss, string>> = {
  bills: {
    squared: "The bars show each document’s distance from its grade.",
    pairs: "A line joins every pair with different grades, thicker for a larger loss.",
    ndcg: "A line joins each pair in the wrong order, thicker for a larger effect on NDCG.",
  },
  pushes: {
    squared: "Each arrow points to the document’s grade and does not depend on the other scores.",
    pairs: "Each arrow is a sum over the document’s pairs and does not depend on position in the list.",
    ndcg: "Each arrow is a sum over the document’s pairs, weighted by the change in NDCG if the two were swapped.",
  },
};

export const amount = (loss: Loss, v: number): string => v.toFixed(loss === "ndcg" ? 3 : 2);

const line = (cls: string, x1: number, y1: number, x2: number, y2: number, width: number, opacity: number): string =>
  `<line class="${cls}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="currentColor" stroke-width="${width.toFixed(2)}" stroke-opacity="${opacity}" />`;
/** A level stroke in the page's own ink, centred on a document or across the drawing. */
const level = (cls: string, score: number, doc?: number): string =>
  `<i class="${cls}" style="top:${pct(share(score))}${doc === undefined ? "" : `;left:${pct((doc + 0.5) / N)}`}"></i>`;

/** A pair of documents, joined by an arc that rises with the columns between them, so that no two lie on each other. */
const arc = (cls: string, a: number, sa: number, b: number, sb: number, width: number, opacity: number): string =>
  `<path class="${cls}" d="M${f(x(a))} ${f(y(sa))}Q${f((x(a) + x(b)) / 2)} ${f((y(sa) + y(sb)) / 2 - 22 * (b - a - 1))} ${f(x(b))} ${f(y(sb))}" fill="none" stroke="currentColor" stroke-width="${width.toFixed(2)}" stroke-opacity="${opacity}" />`;

/** What the loss charges for, as marks on the drawing. */
function charges(b: Bill, scores: number[], loss: Loss): string {
  if (loss === "squared") return scores.map((s, k) => line("rb-item", x(k), y(s), x(k), y(GRADES[k]), 9, 0.55)).join("");
  const size = loss === "pairs" ? (p: Bill["pairs"][number]) => 1 + 3 * p.cost ** 1.5 : (p: Bill["pairs"][number]) => 1.2 + 42 * p.swap;
  return b.pairs
    .filter((p) => loss === "pairs" || p.wrong)
    .map((p) => arc(p.wrong ? "rb-item rb-wrong" : "rb-item", p.i, scores[p.i], p.j, scores[p.j], Math.min(size(p), 9), p.wrong ? 0.95 : 0.42))
    .join("");
}

/** An arrow from each document, as long as its push; the longest of each loss is 1.3 grades long. It starts clear of the circle, so that a small push still shows. */
function pushes(b: Bill, scores: number[], loss: Loss): string {
  const push = b.push[loss];
  const most = Math.max(...push.map(Math.abs)) || 1;
  return push
    .map((p, k) => {
      const len = (Math.abs(p) / most) * 1.3;
      if (len < 0.03) return "";
      const dir = Math.sign(p);
      const from = scores[k] + dir * 0.33;
      const to = from + dir * len;
      const head = Math.min(len, 0.2);
      const tip = y(to);
      const neck = y(to - dir * head);
      return `${line("rb-item rb-arrow", x(k), y(from), x(k), neck, 6, 1)}<path fill="currentColor" d="M${f(x(k) - 9)} ${f(neck)}L${f(x(k))} ${f(tip)}L${f(x(k) + 9)} ${f(neck)}Z" />`;
    })
    .join("");
}

export const marks = (scores: number[], loss: Loss, show: Show): string => (show === "bills" ? charges : pushes)(bill(scores), scores, loss);

export const said = (b: Bill, loss: Loss, show: Show): string => {
  const order = b.wrong === 0 ? "All pairs are in the right order." : `${b.wrong} of ${b.pairs.length} pairs ${b.wrong === 1 ? "is" : "are"} in the wrong order.`;
  return `${order} <span class="rb-says">${SAYS[show][loss]}</span>`;
};

export const placeCells = (b: Bill): string => b.places.map((p, k) => `<span${b.pairs.some((q) => q.wrong && (q.i === k || q.j === k)) ? ' class="rb-off"' : ""}>${p}</span>`).join("");

export const dotLabel = (k: number, place: number): string => `Document ${LETTERS[k]}, grade ${GRADES[k]}, place ${place}`;

export function render(show: Show, state: string): string {
  const scores = STATES[state];
  const loss: Loss = show === "bills" ? "squared" : "pairs";
  const b = bill(scores);
  const tabs = LOSSES.map(
    (l) =>
      `<button type="button" class="rb-tab rb-${l}" value="${l}" aria-pressed="${l === loss}" disabled><span class="rb-in"><span>${NAMES[show][l]}</span>${show === "bills" ? `<b data-part="${l}">${amount(l, b.total[l])}</b><small data-part="${l}-was">&nbsp;</small>` : ""}</span></button>`,
  ).join("");
  const grid = [0, 1, 2, 3, 4, 5].map((v) => level("rb-grid", v)).join("");
  const targets = GRADES.map((g, k) => level("rb-target", g, k)).join("");
  const axis = [0, 1, 2, 3, 4, 5].map((v) => `<span style="top:${pct(share(v))}">${v}</span>`).join("");
  const dots = scores
    .map(
      (s, k) =>
        `<span class="rb-dot" role="slider" tabindex="0" data-doc="${k}" aria-orientation="vertical" aria-valuemin="${LOW}" aria-valuemax="${HIGH}" aria-valuenow="${s.toFixed(1)}" aria-label="${dotLabel(k, b.places[k])}" style="left:${pct((k + 0.5) / N)};top:${pct(share(s))}">${LETTERS[k]}</span>`,
    )
    .join("");
  return `<div class="rb-tabs" role="group" aria-label="Loss to show">${tabs}</div>
<div class="rb-plot rb-${loss}" data-part="plot"><div class="rb-axis" aria-hidden="true"><em>score</em>${axis}</div><div class="rb-field" data-part="field">${grid}${targets}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" data-part="marks">${marks(scores, loss, show)}</svg>${dots}</div></div>
<div class="rb-row"><em>grade</em>${GRADES.map((g) => `<span>${g}</span>`).join("")}</div>
<div class="rb-row rb-place"><em>place</em><div data-part="places">${placeCells(b)}</div></div>
<p class="rb-said" data-part="said" aria-live="polite">${said(b, loss, show)}</p>`;
}
