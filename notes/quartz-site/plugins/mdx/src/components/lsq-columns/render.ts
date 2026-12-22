// Markup for the least-squares columns figure. The build renders the default
// problem, so the page shows the finished figure before any script runs; the
// client redraws the view, the chart and the table from these functions as
// the reader drags the columns, b or the kappa marker.

import { num } from "../../shared/format";
import { DEFAULT, digitsLost, gap, gapFor, LEN, METHOD_NAMES, METHODS, planeVectors, solveAll, type Method, type Result, type Shape, type Vec3 } from "./model";

export interface Probe {
  logKappa: number;
  lost: Record<Method, number | null>;
}

export interface State {
  shape: Shape;
  /** Earlier probes, oldest first, drawn faded on the chart. */
  history: Probe[];
}

export const initialState = (): State => ({ shape: { ...DEFAULT }, history: [] });

export const MAX_LOGK = 15.5;
export const H_MAX = 1;
export const HISTORY = 60;

export function probe(r: Result): Probe {
  const lost = {} as Record<Method, number | null>;
  for (const m of METHODS) lost[m] = r.err[m] === null ? null : digitsLost(r.err[m]!);
  return { logKappa: Math.log10(r.kappa), lost };
}

// ---- Shape edits.

const clampLen = (l: number) => Math.min(LEN.max, Math.max(LEN.min, l));
/** Smallest gap allowed, so kappa stays below 10^MAX_LOGK. */
const minGap = (s: Shape) => gapFor(s, 10 ** MAX_LOGK);

/** Puts column i's tip at plane point (u, v), keeping the columns apart by at least the minimum gap. */
export function moveColumn(s: Shape, i: 0 | 1, u: number, v: number): Shape {
  const t = Math.atan2(v, u);
  const l = clampLen(Math.hypot(u, v));
  const next = i === 0 ? { ...s, t1: t, l1: l } : { ...s, t2: t, l2: l };
  return keepApart(next, i);
}

/** Moves the column that was not just edited, if needed, so the gap stays in [min, pi - min]. */
function keepApart(s: Shape, moved: 0 | 1): Shape {
  const g = gap(s);
  const lo = minGap(s);
  if (g >= lo && g <= Math.PI - lo) return s;
  const d = Math.atan2(Math.sin(s.t2 - s.t1), Math.cos(s.t2 - s.t1));
  const sign = d >= 0 ? 1 : -1;
  const want = g < lo ? lo : Math.PI - lo;
  return moved === 0 ? { ...s, t1: s.t2 - sign * want } : { ...s, t2: s.t1 + sign * want };
}

/** Sets the gap between the columns so that kappa = 10^logK, turning column 2. */
export function setKappa(s: Shape, logK: number): Shape {
  const g = gapFor(s, 10 ** Math.min(MAX_LOGK, Math.max(0, logK)));
  const d = Math.atan2(Math.sin(s.t2 - s.t1), Math.cos(s.t2 - s.t1));
  return { ...s, t2: s.t1 + (d >= 0 ? 1 : -1) * g };
}

/** Scales the gap by a factor (keyboard steps close it geometrically). */
export function scaleGap(s: Shape, i: 0 | 1, factor: number): Shape {
  const d = Math.atan2(Math.sin(s.t2 - s.t1), Math.cos(s.t2 - s.t1));
  const g = Math.min(Math.PI / 2, Math.abs(d) * factor);
  const sign = d >= 0 ? 1 : -1;
  const next = i === 1 ? { ...s, t2: s.t1 + sign * g } : { ...s, t1: s.t2 - sign * g };
  return keepApart(next, i);
}

/** b's height above the plane, in [0, H_MAX]; within 0.035 of the plane it snaps onto it (tan theta = 0). */
export const setHeight = (s: Shape, h: number): Shape => ({ ...s, h: h < 0.035 ? 0 : Math.min(H_MAX, h) });
export const setLength = (s: Shape, i: 0 | 1, l: number): Shape => (i === 0 ? { ...s, l1: clampLen(l) } : { ...s, l2: clampLen(l) });

// ---- The 3D view: an oblique projection of plane coordinates (u, v, w).

export const VW = 340;
export const VH = 290;
const OX = 90;
const OY = 204;
const S = 126;
const PU: [number, number] = [0.95, -0.18]; // screen (x, up) per unit u
const PV: [number, number] = [0.38, 0.55]; // per unit v
export const project = (p: Vec3): [number, number] => [OX + S * (p[0] * PU[0] + p[1] * PV[0]), OY - S * (p[0] * PU[1] + p[1] * PV[1] + p[2])];
/** Screen point to plane coordinates (w = 0). */
export function unproject(x: number, y: number): [number, number] {
  const X = (x - OX) / S;
  const Y = (OY - y) / S;
  const det = PU[0] * PV[1] - PV[0] * PU[1];
  return [(X * PV[1] - Y * PV[0]) / det, (PU[0] * Y - PU[1] * X) / det];
}
/** Screen y of the projection p, for reading b's height from the pointer. */
export const heightAt = (s: Shape, y: number): number => {
  const { p } = planeVectors(s);
  return (project(p)[1] - y) / S;
};

const f = (v: number) => v.toFixed(1);

function arrow(cls: string, from: [number, number], to: [number, number], dashed = false): string {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 4) return "";
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const hx = x2 - ux * 10;
  const hy = y2 - uy * 10;
  return `<g class="${cls}"><line x1="${f(x1)}" y1="${f(y1)}" x2="${f(hx)}" y2="${f(hy)}"${dashed ? ' stroke-dasharray="4 3"' : ""}/><path d="M${f(x2)} ${f(y2)}L${f(hx - uy * 4.5)} ${f(hy + ux * 4.5)}L${f(hx + uy * 4.5)} ${f(hy - ux * 4.5)}Z"/></g>`;
}

function handle(attr: string, at: [number, number], label: string, aria: string, value: string, live: boolean): string {
  const focus = live ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`;
  return `<g class="lsq-columns-handle" ${attr} ${focus} role="slider" aria-label="${aria}" aria-valuetext="${value}"><circle class="lsq-columns-hit" cx="${f(at[0])}" cy="${f(at[1])}" r="15"/><circle class="lsq-columns-knob" cx="${f(at[0])}" cy="${f(at[1])}" r="6"/><text x="${f(at[0] + 9)}" y="${f(at[1] - 8)}">${label}</text></g>`;
}

export function view(st: State, r: Result, live = true): string {
  const s = st.shape;
  const { a1, a2, p, b } = planeVectors(s);
  const o = project([0, 0, 0]);
  const parts: string[] = [];
  const corners: Vec3[] = [
    [-0.5, -0.6, 0],
    [1.4, -0.6, 0],
    [1.4, 1.3, 0],
    [-0.5, 1.3, 0],
  ];
  parts.push(`<polygon class="lsq-columns-plane" points="${corners.map((c) => project(c).map(f).join(",")).join(" ")}"/>`);
  const lab = project([1.4, 1.25, 0]);
  parts.push(`<text class="lsq-columns-small" x="${f(lab[0] - 4)}" y="${f(lab[1] + 14)}" text-anchor="end">col(A)</text>`);
  // The segment between the column tips: the projection p = (a1 + a2)/2 is its midpoint.
  parts.push(`<line class="lsq-columns-para" x1="${f(project(a1)[0])}" y1="${f(project(a1)[1])}" x2="${f(project(a2)[0])}" y2="${f(project(a2)[1])}"/>`);
  // b, its projection and the residual.
  const pp = project(p);
  const bp = project(b);
  if (s.h !== 0) {
    parts.push(`<line class="lsq-columns-res" x1="${f(pp[0])}" y1="${f(pp[1])}" x2="${f(bp[0])}" y2="${f(bp[1])}"/>`);
    const up = s.h > 0 ? -1 : 1;
    parts.push(`<path class="lsq-columns-right" d="M${f(pp[0] + 9)} ${f(pp[1] - 1)}L${f(pp[0] + 9)} ${f(pp[1] + up * 9 - 1)}L${f(pp[0])} ${f(pp[1] + up * 9)}"/>`);
    parts.push(`<text class="lsq-columns-small lsq-columns-rlabel" x="${f(pp[0] - 6)}" y="${f((pp[1] + bp[1]) / 2 + 4)}" text-anchor="end">r</text>`);
  }
  parts.push(arrow("lsq-columns-b", o, bp));
  parts.push(arrow("lsq-columns-col", o, project(a1)), arrow("lsq-columns-col", o, project(a2)));
  parts.push(`<circle class="lsq-columns-p" cx="${f(pp[0])}" cy="${f(pp[1])}" r="3.5"/><text class="lsq-columns-small" x="${f(pp[0] + 7)}" y="${f(pp[1] + 14)}">Ax̂</text>`);
  const deg = r.gapDeg >= 0.01 ? num(r.gapDeg, 2) : r.gapDeg.toExponential(1);
  parts.push(
    handle(`data-col="0"`, project(a1), "a₁", "Column a1. Drag in the plane; arrow keys: left and right close or open the angle to a2, up and down change its length.", `${deg}° from a₂`, live),
    handle(`data-col="1"`, project(a2), "a₂", "Column a2. Drag in the plane; arrow keys: left and right close or open the angle to a1, up and down change its length.", `${deg}° from a₁`, live),
    handle(`data-b="1"`, bp, "b", "Right-hand side b. Drag up or down to move it off the plane; arrow keys do the same.", `tan theta ${num(r.tan, 2)}`, live),
  );
  return `<svg class="lsq-columns-view" viewBox="0 0 ${VW} ${VH}" role="group" aria-label="The column space of A as a plane, with the two columns, b, its projection and the residual">${parts.join("")}</svg>`;
}

// ---- The chart: digits lost against log10 kappa.

export const CW = 300;
export const CH = 290;
const CM = { l: 34, r: 10, t: 12, b: 44 };
const LOGK_MAX = 16;
const LOST_MAX = 17;
export const cx = (lk: number) => CM.l + (Math.min(lk, LOGK_MAX) / LOGK_MAX) * (CW - CM.l - CM.r);
export const logKAt = (x: number) => ((x - CM.l) / (CW - CM.l - CM.r)) * LOGK_MAX;
const cy = (d: number) => CH - CM.b - (Math.min(d, LOST_MAX) / LOST_MAX) * (CH - CM.t - CM.b);
const FAIL_Y = CM.t - 2;

const marker = (m: Method, x: number, y: number, r: number, cls: string) => {
  if (m === "normal") return `<rect class="${cls} lsq-columns-m-normal" x="${f(x - r)}" y="${f(y - r)}" width="${f(2 * r)}" height="${f(2 * r)}"/>`;
  if (m === "qr") return `<circle class="${cls} lsq-columns-m-qr" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
  return `<path class="${cls} lsq-columns-m-svd" d="M${f(x)} ${f(y - r * 1.25)}L${f(x + r * 1.15)} ${f(y + r * 0.85)}L${f(x - r * 1.15)} ${f(y + r * 0.85)}Z"/>`;
};

export function chart(st: State, r: Result, live = true): string {
  const parts: string[] = [];
  for (let d = 0; d <= 16; d += 4) parts.push(`<line class="lsq-columns-gridline" x1="${CM.l}" x2="${CW - CM.r}" y1="${f(cy(d))}" y2="${f(cy(d))}"/><text class="lsq-columns-tick" x="${CM.l - 5}" y="${f(cy(d) + 3.5)}" text-anchor="end">${d}</text>`);
  for (let k = 0; k <= 16; k += 4) parts.push(`<text class="lsq-columns-tick" x="${f(cx(k))}" y="${CH - CM.b + 14}" text-anchor="middle">${k === 0 ? "1" : `1e${k}`}</text>`);
  parts.push(`<line class="lsq-columns-axis" x1="${CM.l}" x2="${CW - CM.r}" y1="${f(cy(0))}" y2="${f(cy(0))}"/>`);
  parts.push(`<text class="lsq-columns-tick" x="${CW - CM.r}" y="${CH - 3}" text-anchor="end">κ(A)</text>`);
  parts.push(`<text class="lsq-columns-tick" x="${CM.l + 4}" y="${CM.t + 10}">digits lost</text>`);
  parts.push(`<text class="lsq-columns-tick lsq-columns-fail" x="${CW - CM.r}" y="${FAIL_Y + 1}" text-anchor="end">Cholesky failed</text>`);
  // Guides: kappa^2 for the normal equations, kappa (1 + kappa tan/eta) for QR and the SVD.
  const g2: string[] = [];
  const g1: string[] = [];
  for (let lk = 0; lk <= LOGK_MAX; lk += 0.25) {
    const k = 10 ** lk;
    if (2 * lk <= LOST_MAX) g2.push(`${f(cx(lk))},${f(cy(2 * lk))}`);
    const q = Math.log10(k * (1 + (k * r.tan) / r.eta));
    if (q <= LOST_MAX) g1.push(`${f(cx(lk))},${f(cy(q))}`);
  }
  parts.push(`<polyline class="lsq-columns-guide lsq-columns-g-normal" points="${g2.join(" ")}"/>`, `<polyline class="lsq-columns-guide lsq-columns-g-qr" points="${g1.join(" ")}"/>`);
  // Earlier probes, faded.
  for (const pr of st.history) {
    for (const m of METHODS) {
      const d = pr.lost[m];
      parts.push(marker(m, cx(pr.logKappa), d === null ? FAIL_Y : cy(d), 2.6, "lsq-columns-old"));
    }
  }
  // The current problem.
  const now = probe(r);
  for (const m of METHODS) {
    const d = now.lost[m];
    parts.push(marker(m, cx(now.logKappa), d === null ? FAIL_Y : cy(d), 5.5, "lsq-columns-now"));
  }
  // The kappa marker under the axis, draggable.
  const kx = cx(now.logKappa);
  const ky = cy(0) + 22;
  const focus = live ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`;
  parts.push(
    `<g class="lsq-columns-handle lsq-columns-kappa" data-kappa="1" ${focus} role="slider" aria-label="Condition number of A; dragging it turns a2 toward or away from a1" aria-valuemin="0" aria-valuemax="${MAX_LOGK}" aria-valuenow="${now.logKappa.toFixed(2)}" aria-valuetext="kappa ${r.kappa.toPrecision(2)}"><rect class="lsq-columns-hit" x="${f(kx - 14)}" y="${f(ky - 14)}" width="28" height="24"/><path class="lsq-columns-knob" d="M${f(kx)} ${f(ky - 10)}L${f(kx + 7)} ${f(ky + 2)}L${f(kx - 7)} ${f(ky + 2)}Z"/></g>`,
  );
  return `<svg class="lsq-columns-chart" viewBox="0 0 ${CW} ${CH}" role="group" aria-label="Digits lost by each method against the condition number">${parts.join("")}</svg>`;
}

// ---- The table and the readout line.

const sci = (e: number) => {
  if (e === 0) return "0";
  const p = Math.floor(Math.log10(e));
  const m = e / 10 ** p;
  return `${m.toFixed(1)} × 10<sup>${p < 0 ? "−" + -p : p}</sup>`;
};

export function table(r: Result): string {
  const rows = METHODS.map((m) => {
    const e = r.err[m];
    const cells = e === null ? `<td>Cholesky failed</td><td>all</td>` : `<td>${sci(e)}</td><td>${num(digitsLost(e), 1)}</td>`;
    return `<tr><th scope="row"><svg class="lsq-columns-key" viewBox="-7 -7 14 14" aria-hidden="true">${marker(m, 0, 0, 4.5, "lsq-columns-now")}</svg>${METHOD_NAMES[m]}</th>${cells}</tr>`;
  }).join("");
  return `<table class="lsq-columns-table"><thead><tr><th scope="col">Solver</th><th scope="col">Relative error</th><th scope="col">Digits lost</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function readout(r: Result): string {
  const deg = r.gapDeg >= 1 ? num(r.gapDeg, 1) : r.gapDeg >= 0.01 ? num(r.gapDeg, 3) : sci(r.gapDeg);
  return `Columns ${deg}° apart: κ(A) = ${r.kappa < 1e3 ? num(r.kappa, 1) : sci(r.kappa)}. b is ${r.tan === 0 ? "in col(A)" : `off the plane, tan θ = ${num(r.tan, 2)}`}, η = ${num(r.eta, 2)}.`;
}

export function render(): string {
  const st = initialState();
  const r = solveAll(st.shape);
  return [
    `<figure class="lsq-columns">`,
    `<div class="lsq-columns-grid">`,
    `<div data-part="view">${view(st, r, false)}</div>`,
    `<div data-part="chart">${chart(st, r, false)}</div>`,
    `</div>`,
    `<p class="lsq-columns-readout" data-part="readout" aria-live="polite">${readout(r)}</p>`,
    `<div class="lsq-columns-tablewrap" data-part="table">${table(r)}</div>`,
    `<figcaption>Drag the tips of a₁ and a₂ within the plane, or the marker under the κ axis, to change the angle between the columns; drag b up or down to move it off the plane. Each change solves the stored 3 × 2 problem in double precision three ways and compares with its exact solution in rational arithmetic. Earlier problems stay on the chart, faded. Dashed guides: κ² (normal equations) and κ(1 + κ tan θ/η) (QR and the SVD).</figcaption>`,
    `</figure>`,
  ].join("");
}

export { LEN };
