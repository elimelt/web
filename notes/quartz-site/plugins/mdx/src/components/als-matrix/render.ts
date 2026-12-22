// Markup for the ALS figure. The build fits the goodbooks-10k matrix and
// renders the finished figure with its controls disabled; the client refits
// after every edit and redraws the same parts from these functions.

import { esc, num } from "../../shared/format";
import data from "../../../../../../content/ml/recommender-systems/recommender-systems-als-matrix/matrix.json";
import { DEFAULT_PARAMS, fit, MOVED, predict, predictions, rmse, type Factors, type Params } from "./model";

interface MatrixData {
  books: { id: number; label: string; title: string }[];
  users: number[];
  ratings: number[][];
}
export const DATA = data as MatrixData;
export const LABELS = DATA.books.map((b) => b.label);
export const USERS = DATA.users.map((_, u) => `u${u + 1}`);

export interface View {
  R: number[][];
  p: Params;
  F: Factors;
  sweeps: number;
  /** Predictions before the last change, to outline the cells it moved. */
  before: number[][] | null;
  /** Factors before the last change, for the trails in the plot. */
  prevF: Factors | null;
  edited: [number, number] | null;
  /** The cell under focus or the pointer, whose user and item the plot highlights. */
  hot: [number, number] | null;
}

export function initialView(): View {
  const R = DATA.ratings.map((row) => [...row]);
  const p = { ...DEFAULT_PARAMS };
  const { F, sweeps } = fit(R, p);
  return { R, p, F, sweeps, before: null, prevF: null, edited: null, hot: null };
}

const fmt = (v: number) => num(v, 1);

export function cellLabel(v: View, u: number, i: number): string {
  const r = v.R[u][i];
  const pred = predict(v.F, v.p, u, i);
  return `${USERS[u]}, ${DATA.books[i].title}: ${r ? `rated ${r}, fitted ${fmt(pred)}` : `no rating, predicted ${fmt(pred)}`}`;
}

export function matrix(v: View, live: boolean, cursor: [number, number] = [0, 0]): string {
  const P = predictions(v.F, v.p);
  const head = LABELS.map((l, i) => `<div class="alm-col" title="${esc(DATA.books[i].title)}"><span>${esc(l)}</span></div>`).join("");
  const rows = v.R.map((row, u) => {
    const cells = row
      .map((r, i) => {
        const moved = !r && v.before && Math.abs(P[u][i] - v.before[u][i]) > MOVED;
        const edited = v.edited && v.edited[0] === u && v.edited[1] === i;
        const cls = `alm-cell${r ? " alm-obs" : ""}${moved ? " alm-moved" : ""}${edited ? " alm-edited" : ""}`;
        return `<button type="button" class="${cls}" data-u="${u}" data-i="${i}" aria-label="${esc(cellLabel(v, u, i))}" tabindex="${live && u === cursor[0] && i === cursor[1] ? 0 : -1}"${live ? "" : " disabled"}>${r ? r : fmt(P[u][i])}</button>`;
      })
      .join("");
    return `<div class="alm-row">${USERS[u]}</div>${cells}`;
  });
  return `<div class="alm-grid" role="grid" aria-label="Ratings by user and book"><div class="alm-corner"></div>${head}${rows.join("")}</div>`;
}

// ---- The factor plot.
export const PW = 260;
const PM = 16;

function extent(F: Factors, prev: Factors | null): number {
  let m = 0;
  for (const set of [F, prev]) if (set) for (const v of [...set.X, ...set.Y]) for (const x of v) m = Math.max(m, Math.abs(x));
  return Math.max(1, Math.ceil(m * 2 + 0.2) / 2);
}

export function plot(v: View): string {
  const lim = extent(v.F, v.prevF);
  const s = (PW / 2 - PM) / lim;
  const X = (x: number) => PW / 2 + x * s;
  const Y = (y: number) => PW / 2 - y * s;
  const parts: string[] = [];
  for (let t = -Math.floor(lim); t <= lim; t += 1) {
    if (t === 0) continue;
    parts.push(`<line class="alm-grid-line" x1="${X(t)}" x2="${X(t)}" y1="${PM / 2}" y2="${PW - PM / 2}"/><line class="alm-grid-line" y1="${Y(t)}" y2="${Y(t)}" x1="${PM / 2}" x2="${PW - PM / 2}"/>`);
  }
  parts.push(
    `<line class="alm-axis" x1="${PM / 2}" x2="${PW - PM / 2}" y1="${Y(0)}" y2="${Y(0)}"/><line class="alm-axis" y1="${PM / 2}" y2="${PW - PM / 2}" x1="${X(0)}" x2="${X(0)}"/>`,
    `<text class="alm-tick" x="${X(1) + 2}" y="${Y(0) + 11}">1</text><text class="alm-tick" x="${X(0) + 3}" y="${Y(1) + 4}">1</text>`,
  );
  const hu = v.hot?.[0];
  const hi = v.hot?.[1];
  // Place each label beside its point, trying several sides and keeping the one that
  // overlaps the fewest labels and points already placed (hot points first).
  type Pt = { kind: "user" | "item"; idx: number; vec: number[]; old: number[] | undefined; label: string; hot: boolean };
  const pts: Pt[] = [
    ...v.F.Y.map((vec, i) => ({ kind: "item" as const, idx: i, vec, old: v.prevF?.Y[i], label: LABELS[i], hot: i === hi })),
    ...v.F.X.map((vec, u) => ({ kind: "user" as const, idx: u, vec, old: v.prevF?.X[u], label: USERS[u], hot: u === hu })),
  ];
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const boxes: Box[] = pts.map((p) => ({ x0: X(p.vec[0]) - 4, y0: Y(p.vec[1]) - 4, x1: X(p.vec[0]) + 4, y1: Y(p.vec[1]) + 4 }));
  boxes.push({ x0: X(1) + 1, y0: Y(0) + 2, x1: X(1) + 9, y1: Y(0) + 13 }, { x0: X(0) + 2, y0: Y(1) - 5, x1: X(0) + 10, y1: Y(1) + 6 });
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const place = new Map<Pt, { x: number; y: number; anchor: string }>();
  const order = [...pts].sort((a, b) => Number(b.hot) - Number(a.hot));
  for (const p of order) {
    const cx = X(p.vec[0]);
    const cy = Y(p.vec[1]);
    const w = p.label.length * 6.2;
    // A hot point draws its vector from the origin, so its label goes on the far side.
    const pref = p.hot ? p.vec[0] >= 0 : p.vec[0] < lim * 0.55;
    const sides: Array<[number, number, "start" | "end"]> = [
      [6, 3.5, "start"],
      [-6, 3.5, "end"],
      [4, -6, "start"],
      [4, 13, "start"],
      [-4, -6, "end"],
      [-4, 13, "end"],
    ];
    if (!pref) sides.unshift(sides.splice(1, 1)[0]);
    let best: { x: number; y: number; anchor: string; box: Box } | null = null;
    let bestCost = Infinity;
    for (const [dx, dy, anchor] of sides) {
      const x = cx + dx;
      const y = cy + dy;
      const box = anchor === "start" ? { x0: x, y0: y - 9, x1: x + w, y1: y + 2 } : { x0: x - w, y0: y - 9, x1: x, y1: y + 2 };
      let cost = 0;
      for (const b of boxes) cost += overlap(box, b);
      cost += 4 * (Math.max(0, -box.x0) + Math.max(0, box.x1 - PW)) * 11 + 4 * (Math.max(0, -box.y0) + Math.max(0, box.y1 - PW)) * w;
      if (cost < bestCost - 1e-6) {
        bestCost = cost;
        best = { x, y, anchor, box };
      }
      if (cost === 0) break;
    }
    if (best) {
      boxes.push(best.box);
      place.set(p, best);
    }
  }
  for (const p of pts) {
    const { kind, vec, old, label, hot } = p;
    const at = place.get(p) as { x: number; y: number; anchor: string };
    const trail = old && Math.hypot(old[0] - vec[0], old[1] - vec[1]) * s > 1.5 ? `<line class="alm-trail" x1="${X(old[0])}" y1="${Y(old[1])}" x2="${X(vec[0])}" y2="${Y(vec[1])}"/>` : "";
    const arrow = hot ? `<line class="alm-vec" x1="${X(0)}" y1="${Y(0)}" x2="${X(vec[0])}" y2="${Y(vec[1])}"/>` : "";
    parts.push(
      `<g class="alm-pt alm-${kind}${hot ? " alm-hot" : ""}">${trail}${arrow}<circle cx="${X(vec[0])}" cy="${Y(vec[1])}" r="${hot ? 5 : 3.5}"/><text x="${at.x.toFixed(1)}" y="${at.y.toFixed(1)}" text-anchor="${at.anchor}">${esc(label)}</text></g>`,
    );
  }
  return `<svg class="alm-svg" viewBox="0 0 ${PW} ${PW}" role="img" aria-label="User vectors (blue) and book vectors (orange) in the two latent dimensions">${parts.join("")}</svg>`;
}

export function status(v: View): string {
  const n = v.R.flat().filter((r) => r > 0).length;
  const moved = v.before ? predictions(v.F, v.p).flatMap((row, u) => row.filter((x, i) => !v.R[u][i] && Math.abs(x - v.before![u][i]) > MOVED)).length : 0;
  const change = v.before ? ` The last change moved ${moved} empty cell${moved === 1 ? "" : "s"} by more than ${MOVED} (outlined).` : "";
  return `${n} ratings. ALS converged in ${v.sweeps} sweep${v.sweeps === 1 ? "" : "s"}; training RMSE ${num(rmse(v.R, v.F, v.p), 2)}.${change}`;
}

export function score(v: View): string {
  if (!v.hot) return "Focus or point at a cell to see its score.";
  const [u, i] = v.hot;
  const F = v.F;
  const d = F.X[u][0] * F.Y[i][0] + F.X[u][1] * F.Y[i][1];
  const terms = v.p.biases ? `μ ${num(F.mu, 2)} + b<sub>u</sub> ${num(F.bu[u], 2)} + b<sub>i</sub> ${num(F.bi[i], 2)} + ` : "";
  return `${USERS[u]} × ${esc(LABELS[i])}: ${terms}x<sub>u</sub>·y<sub>i</sub> ${num(d, 2)} = <strong>${num(predict(F, v.p, u, i), 2)}</strong>${v.R[u][i] ? ` (rated ${v.R[u][i]})` : ""}`;
}

/** The slider's stops; it moves through them in order. */
export const LAMBDAS = [0.05, 0.1, 0.2, 0.5, 1, 2, 4, 8, 16];
export const lambdaToSlider = (l: number) => Math.max(0, LAMBDAS.indexOf(l));
export const sliderToLambda = (x: number) => LAMBDAS[Math.max(0, Math.min(LAMBDAS.length - 1, Math.round(x)))];

export function render(_props: Record<string, unknown> = {}): string {
  const v = initialView();
  const digits = [1, 2, 3, 4, 5].map((r) => `<button type="button" name="rate" value="${r}" disabled>${r}</button>`).join("");
  return `<figure class="als-matrix">
<div class="alm-body">
<div class="alm-left"><div class="alm-wrap" data-part="matrix">${matrix(v, false)}</div>
<div class="alm-picker" data-part="picker" hidden><span>Rating</span>${digits}<button type="button" name="rate" value="0" disabled>clear</button></div>
<p class="alm-score" data-part="score">${score(v)}</p></div>
<div class="alm-side">
<div data-part="plot">${plot(v)}</div>
<div class="alm-legend"><span class="alm-key alm-key-user"></span>users <span class="alm-key alm-key-item"></span>books</div>
<label class="alm-slider"><span>Regularization λ <output name="lambda">${v.p.lambda}</output></span><input type="range" name="lambda" min="0" max="${LAMBDAS.length - 1}" step="1" value="${lambdaToSlider(v.p.lambda)}" aria-label="Regularization lambda" aria-valuetext="${v.p.lambda}" disabled></label>
<label class="alm-check"><input type="checkbox" name="biases"${v.p.biases ? " checked" : ""} disabled> user and book biases</label>
</div>
</div>
<p class="alm-status" data-part="status" aria-live="polite">${status(v)}</p>
<figcaption>Ratings from ${DATA.users.length} goodbooks-10k users on ten books; bold cells are observed ratings, grey cells the model's predictions. Click a cell, or focus it and type 1 to 5, to set a rating; Delete clears it. Every change refits rank-2 alternating least squares in the browser, starting from the previous solution.</figcaption>
</figure>`;
}
