// Markup for the softmax regions figure. The build trains on the opening
// reviews from the note's weights and draws the result with the controls
// disabled; the client redraws the same parts from these functions while
// gradient descent runs in the browser.

import { esc, num } from "../../shared/format";
import {
  CLASSES,
  hasMinimizer,
  LAMBDA,
  MAX,
  NOTE_W,
  norm,
  OPENING,
  probs,
  separable,
  stacks,
  train,
  loss,
  type Cls,
  type Pt,
  type Run,
  type Weights,
} from "./model";

export interface State {
  pts: Pt[];
  cls: Cls;
  l2: boolean;
  run: Run;
  cursor: [number, number] | null;
  /** Separability and minimizer verdicts for the current points, recomputed on edit. */
  sep: boolean;
  min: boolean;
}

export function initialState(): State {
  const pts = OPENING.map((p) => ({ ...p }));
  return { pts, cls: 0, l2: false, run: train(NOTE_W, pts, 0), cursor: null, sep: separable(pts), min: hasMinimizer(pts) };
}

export const lambdaOf = (s: State): number => (s.l2 ? LAMBDA : 0);

const NAMES = ["positive", "negative", "neutral"];

// ---- The feature plane.

export const P = { size: 320, left: 36, right: 8, top: 8, bottom: 34 };
const LO = -0.5;
const HI = MAX + 0.5;
const span = P.size - P.left - P.right;
export const sx = (x: number) => P.left + ((x - LO) / (HI - LO)) * span;
export const sy = (y: number) => P.top + ((HI - y) / (HI - LO)) * span;
export const ux = (px: number) => LO + ((px - P.left) / span) * (HI - LO);
export const uy = (py: number) => HI - ((py - P.top) / span) * (HI - LO);

/** A class's marker: circle for positive, square for negative, diamond for neutral. */
function marker(c: Cls, x: number, y: number, r: number, extra = ""): string {
  const cl = `softmax-regions-mark softmax-regions-c${c}`;
  if (c === 0) return `<circle class="${cl}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"${extra}/>`;
  if (c === 1) {
    const d = r * 0.88;
    return `<rect class="${cl}" x="${(x - d).toFixed(1)}" y="${(y - d).toFixed(1)}" width="${(2 * d).toFixed(1)}" height="${(2 * d).toFixed(1)}"${extra}/>`;
  }
  const d = r * 1.2;
  return `<path class="${cl}" d="M${x.toFixed(1)} ${(y - d).toFixed(1)}L${(x + d).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y + d).toFixed(1)}L${(x - d).toFixed(1)} ${y.toFixed(1)}Z"${extra}/>`;
}

/** Clips a convex polygon to the half-plane a x + b y + c >= 0. */
function clip(poly: Array<[number, number]>, a: number, b: number, c: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] + c;
    const fq = a * q[0] + b * q[1] + c;
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

/** The region where class k has the highest score, inside the plotted square. */
export function region(W: Weights, k: number): Array<[number, number]> {
  let poly: Array<[number, number]> = [
    [LO, LO],
    [HI, LO],
    [HI, HI],
    [LO, HI],
  ];
  for (let j = 0; j < 3; j++) {
    if (j === k) continue;
    poly = clip(poly, W[k][0] - W[j][0], W[k][1] - W[j][1], W[k][2] - W[j][2]);
    if (poly.length < 3) return [];
  }
  return poly;
}

const CELLS = 28;

export function plane(s: State): string {
  const W = s.run.W;
  const parts: string[] = [];
  const cw = span / CELLS;
  for (let i = 0; i < CELLS; i++) {
    for (let j = 0; j < CELLS; j++) {
      const x = LO + ((i + 0.5) / CELLS) * (HI - LO);
      const y = HI - ((j + 0.5) / CELLS) * (HI - LO);
      const p = probs(W, x, y);
      const k = p.indexOf(Math.max(...p));
      const op = 0.1 + 0.42 * ((p[k] - 1 / 3) * 1.5);
      parts.push(
        `<rect class="softmax-regions-cell softmax-regions-f${k}" x="${(P.left + i * cw).toFixed(3)}" y="${(P.top + j * cw).toFixed(3)}" width="${cw.toFixed(3)}" height="${cw.toFixed(3)}" fill-opacity="${op.toFixed(3)}"/>`,
      );
    }
  }
  for (let k = 0; k < 3; k++) {
    const poly = region(W, k);
    if (poly.length >= 3)
      parts.push(`<polygon class="softmax-regions-region" points="${poly.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(" ")}"/>`);
  }
  for (let v = 0; v <= MAX; v++) {
    parts.push(
      `<text class="softmax-regions-tick" x="${sx(v)}" y="${P.size - P.bottom + 15}" text-anchor="middle">${v}</text>`,
      `<text class="softmax-regions-tick" x="${P.left - 8}" y="${sy(v) + 4}" text-anchor="end">${v}</text>`,
    );
    for (let w = 0; w <= MAX; w++) parts.push(`<circle class="softmax-regions-lattice" cx="${sx(v)}" cy="${sy(w)}" r="1.3"/>`);
  }
  parts.push(
    `<text class="softmax-regions-axis" x="${P.left + span / 2}" y="${P.size - 3}" text-anchor="middle">positive-lexicon words, n+</text>`,
    `<text class="softmax-regions-axis" x="11" y="${P.top + span / 2}" text-anchor="middle" transform="rotate(-90 11 ${P.top + span / 2})">negative-lexicon words, n−</text>`,
  );
  for (const [key, idx] of stacks(s.pts)) {
    const [x, y] = key.split(",").map(Number);
    const n = idx.length;
    idx.forEach((i, k) => {
      const off = n === 1 ? 0 : (k - (n - 1) / 2) * Math.min(11, 26 / (n - 1));
      const p = s.pts[i];
      parts.push(marker(p.c, sx(x) + off, sy(y), 6.5, ` data-i="${i}"`));
    });
  }
  if (s.cursor) {
    const [cx, cy] = s.cursor;
    parts.push(`<rect class="softmax-regions-cursor" x="${sx(cx) - 13}" y="${sy(cy) - 13}" width="26" height="26" rx="4"/>`);
  }
  return `<svg class="softmax-regions-plane" viewBox="0 0 ${P.size} ${P.size}" role="img" aria-label="Feature plane with the three softmax regions and the training reviews">${parts.join("")}</svg>`;
}

// ---- The probability simplex.

const V: Array<[number, number]> = [
  [110, 22],
  [20, 176],
  [200, 176],
];
const at = (p: number[]): [number, number] => [
  p[0] * V[0][0] + p[1] * V[1][0] + p[2] * V[2][0],
  p[0] * V[0][1] + p[1] * V[1][1] + p[2] * V[2][1],
];

export function simplex(s: State): string {
  const W = s.run.W;
  const parts: string[] = [`<polygon class="softmax-regions-tri" points="${V.map((v) => v.join(",")).join(" ")}"/>`];
  // Lines where two classes tie at 1/2 each are the triangle's medians' halves; draw the argmax borders.
  const c = at([1 / 3, 1 / 3, 1 / 3]);
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [0, 2],
  ]) {
    const mid = at([0, 1, 2].map((k) => (k === a || k === b ? 0.5 : 0)));
    parts.push(`<line class="softmax-regions-tie" x1="${c[0].toFixed(1)}" y1="${c[1].toFixed(1)}" x2="${mid[0].toFixed(1)}" y2="${mid[1].toFixed(1)}"/>`);
  }
  parts.push(
    `<text class="softmax-regions-vertex" x="${V[0][0]}" y="${V[0][1] - 8}" text-anchor="middle">pos</text>`,
    `<text class="softmax-regions-vertex" x="${V[1][0] - 2}" y="${V[1][1] + 16}" text-anchor="start">neg</text>`,
    `<text class="softmax-regions-vertex" x="${V[2][0] + 2}" y="${V[2][1] + 16}" text-anchor="end">neu</text>`,
  );
  for (const p of s.pts) {
    const [x, y] = at(probs(W, p.x, p.y));
    parts.push(marker(p.c, x, y, 4.2));
  }
  return `<svg class="softmax-regions-simplex" viewBox="0 0 220 196" role="img" aria-label="Each review's predicted distribution as a point in the probability triangle">${parts.join("")}</svg>`;
}

// ---- The weight norm over iterations.

const T = { w: 220, h: 112, left: 30, right: 8, top: 18, bottom: 24 };

export function trace(run: Run): string {
  const pts = run.trace;
  const ymax = Math.max(4, Math.ceil(Math.max(...pts.map((p) => p[1])) / 4) * 4);
  const xOf = (i: number) => T.left + (Math.log10(i + 1) / 5) * (T.w - T.left - T.right);
  const yOf = (v: number) => T.top + (1 - v / ymax) * (T.h - T.top - T.bottom);
  const parts: string[] = [];
  for (let e = 0; e <= 5; e++) {
    const x = xOf(10 ** e - 1);
    parts.push(
      `<line class="softmax-regions-grid" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T.top}" y2="${T.h - T.bottom}"/>`,
      `<text class="softmax-regions-tick${e % 2 ? " softmax-regions-odd" : ""}" x="${x.toFixed(1)}" y="${T.h - T.bottom + 13}" text-anchor="middle">${e === 0 ? "1" : `10${["", "", "²", "³", "⁴", "⁵"][e]}`}</text>`,
    );
  }
  for (const v of [0, ymax / 2, ymax]) {
    parts.push(
      `<line class="softmax-regions-grid" x1="${T.left}" x2="${T.w - T.right}" y1="${yOf(v).toFixed(1)}" y2="${yOf(v).toFixed(1)}"/>`,
      `<text class="softmax-regions-tick" x="${T.left - 4}" y="${(yOf(v) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`,
    );
  }
  parts.push(
    `<polyline class="softmax-regions-line" points="${pts.map(([i, v]) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ")}"/>`,
    `<text class="softmax-regions-axis" x="${T.left}" y="10">‖W‖ by iteration</text>`,
  );
  return `<svg class="softmax-regions-trace" viewBox="0 0 ${T.w} ${T.h}" role="img" aria-label="Weight norm against iteration, log scale">${parts.join("")}</svg>`;
}

// ---- Readouts.

export function weights(W: Weights): string {
  const rows = W.map(
    (w, k) =>
      `<tr><th scope="row">${marker2(k as Cls)}${CLASSES[k]}</th>${w.map((v) => `<td>${num(v, 2)}</td>`).join("")}</tr>`,
  ).join("");
  return `<table class="softmax-regions-weights"><thead><tr><th scope="col">class</th><th scope="col">w for n+</th><th scope="col">w for n−</th><th scope="col">bias</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const marker2 = (c: Cls) => `<svg class="softmax-regions-key" viewBox="0 0 14 14" aria-hidden="true">${marker(c, 7, 7, 5)}</svg>`;

export function readout(s: State): string {
  const r = s.run;
  const lam = lambdaOf(s);
  const p = probs(r.W, 2, 1);
  const state = r.done ? (r.iter >= 100000 ? "stopped at the cap" : "converged") : "running";
  let verdict: string;
  if (s.pts.length === 0) verdict = "No reviews: add some on the plane.";
  else if (lam > 0) verdict = `With the L2 penalty the loss is strictly convex and has one minimizer.`;
  else if (s.sep) verdict = `The classes are linearly separable, so the loss has no minimum: ‖W‖ grows without bound while the regions settle.`;
  else if (!s.min) verdict = `Not separable, but some direction splits classes without penalizing any review, so the loss still has no minimum and ‖W‖ keeps growing.`;
  else verdict = `The classes overlap in every direction, so the loss has a minimum.`;
  return (
    `<p class="softmax-regions-stat">Iteration <b>${r.iter.toLocaleString("en-US")}</b> (${state}) · loss <b>${num(loss(r.W, s.pts, lam), 3)}</b> · ‖W‖ <b>${num(norm(r.W), 2)}</b></p>` +
    `<p class="softmax-regions-verdict">${esc(verdict)}</p>` +
    `<p class="softmax-regions-example">The note's review (2, 1): p = ${p.map((v, k) => `${CLASSES[k]} ${v.toFixed(3)}`).join(", ")}</p>`
  );
}

export function render(): string {
  const s = initialState();
  const classButtons = CLASSES.map(
    (c, k) =>
      `<button type="button" name="cls" value="${k}" aria-pressed="${k === s.cls}" aria-label="${NAMES[k]}" disabled>${marker2(k as Cls)}${c}</button>`,
  ).join("");
  return [
    `<figure class="softmax-regions">`,
    `<div class="softmax-regions-layout">`,
    `<div class="softmax-regions-left">`,
    `<div class="softmax-regions-tools" role="group" aria-label="Class of an added review"><span class="softmax-regions-hint">Click to add:</span>${classButtons}</div>`,
    `<div class="softmax-regions-planebox" data-part="plane" tabindex="0" role="application" aria-label="Feature plane. Click or press Enter to add a review of the chosen class; click a review or press Delete to remove it; arrow keys move the cursor.">${plane(s)}</div>`,
    `</div>`,
    `<div class="softmax-regions-right">`,
    `<div data-part="simplex">${simplex(s)}</div>`,
    `<div data-part="trace">${trace(s.run)}</div>`,
    `<label class="softmax-regions-check"><input type="checkbox" name="l2" disabled/> L2 penalty, λ = ${LAMBDA}</label>`,
    `</div>`,
    `</div>`,
    `<div class="softmax-regions-bottom">`,
    `<div data-part="readout" aria-live="polite">${readout(s)}</div>`,
    `<div class="softmax-regions-wbox"><div data-part="weights">${weights(s.run.W)}</div>`,
    `<div class="softmax-regions-wtools"><button type="button" name="shift" disabled>Add (1, 1, 1) to every class</button><button type="button" name="reset" disabled>Opening reviews, note's weights</button></div></div>`,
    `</div>`,
    `<figcaption>Multinomial logistic regression on (n+, n−, 1), trained by gradient descent in the browser on the summed cross-entropy, step size 1/L for a bound L on the Hessian. The opening reviews are placed for illustration; the neutral one at (2, 1) is the example above. Shading shows the winning class's probability.</figcaption>`,
    `</figure>`,
  ].join("");
}
