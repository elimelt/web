import { CLASSES, type Table } from "../softmax.ts";
import { PENALTY, REVIEWS, STEPS, hasBest, train, type Review, type Run } from "./model.ts";

export interface State {
  /** Which of the seventeen are in the training set. */
  inside: boolean[];
  penalty: boolean;
  run: Run;
  best: boolean;
}

export const chosen = (inside: boolean[]): Review[] => REVIEWS.filter((_, i) => inside[i]);

export function opening(): State {
  const inside = REVIEWS.map(() => true);
  return { inside, penalty: false, run: train(REVIEWS, 0), best: hasBest(REVIEWS) };
}

// ---- The plane: good words across, bad words up.

const LO = -0.5;
const HI = 5.5;
const U = 44;
const LEFT = 26;
const px = (v: number): number => LEFT + (v - LO) * U;
const TOP_Y = 26;
const py = (v: number): number => TOP_Y + (HI - v) * U;
const n = (v: number): string => v.toFixed(1);

type Point = [number, number];

/** The part of the square where class k scores highest. */
export function region(W: Table, k: number): Point[] {
  let poly: Point[] = [[LO, LO], [HI, LO], [HI, HI], [LO, HI]];
  for (let j = 0; j < 3; j++) {
    if (j === k) continue;
    const lead = ([a, b]: Point) => (W[k][0] - W[j][0]) * a + (W[k][1] - W[j][1]) * b + W[k][2] - W[j][2];
    const out: Point[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const [fp, fq] = [lead(p), lead(q)];
      if (fp >= 0) out.push(p);
      if (fp >= 0 !== fq >= 0) out.push([p[0] + (fp / (fp - fq)) * (q[0] - p[0]), p[1] + (fp / (fp - fq)) * (q[1] - p[1])]);
    });
    poly = out;
    if (poly.length < 3) return [];
  }
  return poly;
}

const shape = (k: number, x: number, y: number): string =>
  k === 0
    ? `<circle cx="${x}" cy="${y}" r="7"/>`
    : k === 1
      ? `<rect x="${x - 6.2}" y="${y - 6.2}" width="12.4" height="12.4"/>`
      : `<path d="M${x} ${y - 8.6}L${x + 8.6} ${y}L${x} ${y + 8.6}L${x - 8.6} ${y}Z"/>`;

const words = (v: number, kind: string): string => `${v} ${kind} word${v === 1 ? "" : "s"}`;

export function planeHtml(s: State): string {
  const W = s.run.W;
  const out: string[] = [];
  for (let k = 0; k < 3; k++) {
    const poly = region(W, k);
    if (poly.length) out.push(`<polygon class="area c${k}" points="${poly.map(([a, b]) => `${n(px(a))},${n(py(b))}`).join(" ")}"/>`);
  }
  for (let v = 0; v <= 5; v++) {
    out.push(`<text class="tick" x="${px(v)}" y="${py(LO) + 15}" text-anchor="middle">${v}</text>`);
    out.push(`<text class="tick" x="${LEFT - 7}" y="${py(v) + 4}" text-anchor="end">${v}</text>`);
  }
  out.push(`<text class="axis" x="${px(HI)}" y="${py(LO) + 31}" text-anchor="end">good words</text>`);
  out.push(`<text class="axis" x="${LEFT}" y="12">bad words</text>`);
  REVIEWS.forEach((q, i) => {
    const label = `${CLASSES[q.truth]} review, ${words(q.good, "good")}, ${words(q.bad, "bad")}`;
    out.push(`<g class="dot c${q.truth}${s.inside[i] ? "" : " gone"}" data-i="${i}" role="button" tabindex="0" aria-pressed="${s.inside[i]}" aria-label="${label}"><circle class="hit" cx="${px(q.good)}" cy="${py(q.bad)}" r="20"/>${shape(q.truth, px(q.good), py(q.bad))}</g>`);
  });
  return `<svg viewBox="0 0 ${px(HI) + 2} ${py(LO) + 36}">${out.join("")}</svg>`;
}

// ---- The size of the weights while training runs.

const T = { w: 292, h: 326, left: 24, right: 4, top: 26, bottom: 36 };
export const TOP = 21;
const tx = (step: number): number => T.left + (Math.log10(step) / Math.log10(STEPS)) * (T.w - T.left - T.right);
const ty = (v: number): number => T.top + (1 - v / TOP) * (T.h - T.top - T.bottom);
const line = (path: Array<[number, number]>): string => path.map(([a, b], i) => `${i ? "L" : "M"}${n(tx(a))} ${n(ty(b))}`).join("");

const reference = train(REVIEWS, 0);

export function chartHtml(s: State): string {
  const out: string[] = [];
  for (const v of [0, 5, 10, 15, 20]) out.push(`<line class="grid" x1="${T.left}" x2="${T.w - T.right}" y1="${n(ty(v))}" y2="${n(ty(v))}"/><text class="tick" x="${T.left - 6}" y="${n(ty(v) + 4)}" text-anchor="end">${v}</text>`);
  for (const [v, t] of [[1, "1"], [100, "100"], [10000, "10,000"]] as Array<[number, string]>) out.push(`<text class="tick" x="${n(tx(v))}" y="${T.h - T.bottom + 15}" text-anchor="middle">${t}</text>`);
  out.push(`<text class="axis" x="${T.left}" y="12">size of the nine weights</text><text class="axis" x="${T.w - T.right}" y="${T.h - T.bottom + 31}" text-anchor="end">training steps</text>`);
  const all = s.inside.every(Boolean) && !s.penalty;
  const last = s.run.path.at(-1);
  const level = reference.path.at(-1)![1];
  // The label goes on the side of the dashed line that the solid one leaves free.
  const over = last !== undefined && s.run.settled && last[1] < level;
  if (!all) out.push(`<path class="before" d="${line([...reference.path, [STEPS, level]])}"/><text class="tick" x="${T.w - T.right}" y="${n(ty(level) + (over ? -7 : 16))}" text-anchor="end">all seventeen, no penalty</text>`);
  if (last) {
    // A run that settled stays where it is.
    const path: Array<[number, number]> = s.run.settled ? [...s.run.path, [STEPS, last[1]]] : s.run.path;
    const end = path.at(-1)!;
    out.push(`<path class="now" d="${line(path)}"/><circle class="tip" cx="${n(tx(end[0]))}" cy="${n(ty(end[1]))}" r="3.5"/>`);
    out.push(`<text class="value" x="${n(Math.min(tx(end[0]), T.w - T.right) - 7)}" y="${n(ty(end[1]) + (over ? 17 : -9))}" text-anchor="end">${end[1].toFixed(1)}</text>`);
  }
  return `<svg viewBox="0 0 ${T.w} ${T.h}" role="img" aria-label="Size of the weights against training steps, on a logarithmic axis">${out.join("")}</svg>`;
}

export function verdictHtml(s: State): string {
  const out = s.inside.filter((v) => !v).length;
  const which = out ? `${out} removed. ` : "";
  if (out === REVIEWS.length) return "No reviews in the training set.";
  if (s.penalty) return `${which}<b>With the penalty, exactly one table has the lowest loss.</b>`;
  return s.best ? `${which}<b>Training converges.</b>` : `${which}<b>No minimum.</b> Some larger table always has a lower loss.`;
}

export function render(s: State = opening()): string {
  return `<div class="pair"><div data-part="plane">${planeHtml(s)}</div><div class="foot"><span data-part="verdict" aria-live="polite">${verdictHtml(s)}</span><label><input type="checkbox" name="penalty" disabled> penalty on large weights</label></div><div data-part="chart">${chartHtml(s)}</div></div>
<p class="hint">${CLASSES.map((c, k) => `<span class="c${k}"><svg viewBox="0 0 18 18">${shape(k, 9, 9)}</svg>${c}</span>`).join("")}<span>shaded: the class with the highest score</span><span>dashed: removed</span></p>`;
}

export { PENALTY };
