// Markup for the KKT cone. The build renders the default problem with the
// candidate point on the edge of the first constraint, so the page shows a
// finished figure before any script runs; the client redraws the plot and the
// four conditions from these functions as the reader drags the candidate
// point or the objective's centre.

import { num } from "../../shared/format";
import { DEFAULT, eig, f0, grad, kkt, optimum, snap, type Kkt, type Problem, type Vec } from "./model";

export interface State {
  problem: Problem;
  /** Where the reader put the point; the evaluated point is this, snapped. */
  raw: Vec;
  /** Set once the reader has reached the optimum, until the objective moves. */
  found: boolean;
}

export const W = 360;
export const H = 360;
const PAD = 10;
const X0 = -0.6;
const Y0 = -1.4;
const SPAN = 5;
export const SCALE = (W - 2 * PAD) / SPAN;
/** Snap reach: 10 px in problem units. */
export const REACH = 10 / SCALE;
const GRAD_PX = 20;

export const px = (x: number): number => PAD + (x - X0) * SCALE;
export const py = (y: number): number => H - PAD - (y - Y0) * SCALE;
export const fromPx = (sx: number, sy: number): Vec => [X0 + (sx - PAD) / SCALE, Y0 + (H - PAD - sy) / SCALE];
export const clampDomain = (v: Vec): Vec => [Math.min(X0 + SPAN, Math.max(X0, v[0])), Math.min(Y0 + SPAN, Math.max(Y0, v[1]))];

export const pointOf = (s: State): Vec => snap(s.problem, s.raw, REACH);

export function initialState(): State {
  return { problem: { ...DEFAULT, c: [...DEFAULT.c] as Vec, cons: DEFAULT.cons.map((k) => ({ ...k })) }, raw: [0.8, 1.6], found: false };
}

/** Marks the optimum found once every condition holds at the snapped point. */
export function update(s: State): State {
  return { ...s, found: s.found || kkt(s.problem, pointOf(s)).all };
}

// ---- Geometry helpers.

const f = (v: number) => v.toFixed(1);

/** The domain square clipped to a half-plane a.x <= b (Sutherland-Hodgman). */
function clip(poly: Vec[], a: Vec, b: number): Vec[] {
  const out: Vec[] = [];
  const inside = (p: Vec) => a[0] * p[0] + a[1] * p[1] <= b;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const ip = inside(p);
    const iq = inside(q);
    if (ip) out.push(p);
    if (ip !== iq) {
      const gp = a[0] * p[0] + a[1] * p[1] - b;
      const gq = a[0] * q[0] + a[1] * q[1] - b;
      const t = gp / (gp - gq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

const box: Vec[] = [
  [X0, Y0],
  [X0 + SPAN, Y0],
  [X0 + SPAN, Y0 + SPAN],
  [X0, Y0 + SPAN],
];

function arrow(cls: string, x1: number, y1: number, x2: number, y2: number, dashed = false): string {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 3) return "";
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const hx = x2 - ux * 9;
  const hy = y2 - uy * 9;
  return `<g class="${cls}"><line x1="${f(x1)}" y1="${f(y1)}" x2="${f(hx)}" y2="${f(hy)}"${dashed ? ' stroke-dasharray="4 3"' : ""}/><path d="M${f(x2)} ${f(y2)}L${f(hx - uy * 4.5)} ${f(hy + ux * 4.5)}L${f(hx + uy * 4.5)} ${f(hy - ux * 4.5)}Z"/></g>`;
}

/** A vector in problem coordinates as a screen offset, capped so it stays near the point. */
function screen(v: Vec, perUnit: number, cap = 140): [number, number] {
  let dx = v[0] * perUnit;
  let dy = -v[1] * perUnit;
  const len = Math.hypot(dx, dy);
  if (len > cap) {
    dx *= cap / len;
    dy *= cap / len;
  }
  return [dx, dy];
}

// ---- The plot.

export function svg(s: State, k: Kkt = kkt(s.problem, pointOf(s)), live = true): string {
  const focus = live ? 'tabindex="0"' : 'tabindex="-1" aria-disabled="true"';
  const p = s.problem;
  const x = pointOf(s);
  const parts: string[] = [];

  // Feasible set.
  let feas = box;
  for (const c of p.cons) feas = clip(feas, c.a, c.b);
  if (feas.length) parts.push(`<polygon class="kkt-cone-feasible" points="${feas.map((v) => `${f(px(v[0]))},${f(py(v[1]))}`).join(" ")}"/>`);

  // Contours of f0, one through the optimum drawn darker.
  const opt = optimum(p);
  const fstar = f0(p, opt.x);
  const { l1, l2, angle } = eig(p.q);
  const levels = fstar > 1e-6 ? [1 / 9, 4 / 9, 1, 16 / 9, 25 / 9, 4].map((t) => t * fstar) : [0.08, 0.32, 0.72, 1.28, 2, 2.88];
  parts.push(`<g class="kkt-cone-contours" transform="translate(${f(px(p.c[0]))} ${f(py(p.c[1]))}) rotate(${f((-angle * 180) / Math.PI)})">`);
  for (const L of levels) {
    const rx = Math.sqrt((2 * L) / l1) * SCALE;
    const ry = Math.sqrt((2 * L) / l2) * SCALE;
    const star = fstar > 1e-6 && Math.abs(L - fstar) < 1e-9;
    parts.push(`<ellipse${star ? ' class="kkt-cone-level"' : ""} rx="${f(rx)}" ry="${f(ry)}"/>`);
  }
  parts.push(`</g>`);

  // Constraint lines across the domain, with labels on the feasible side.
  p.cons.forEach((c, i) => {
    const pts: Vec[] = [];
    for (const [a, b] of [
      [box[0], box[1]],
      [box[1], box[2]],
      [box[2], box[3]],
      [box[3], box[0]],
    ] as [Vec, Vec][]) {
      const ga = c.a[0] * a[0] + c.a[1] * a[1] - c.b;
      const gb = c.a[0] * b[0] + c.a[1] * b[1] - c.b;
      if (ga === gb || ga * gb > 0) continue;
      const t = ga / (ga - gb);
      pts.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
    if (pts.length < 2) return;
    const active = k.active[i];
    parts.push(`<line class="kkt-cone-con${active ? " kkt-cone-on" : ""}" x1="${f(px(pts[0][0]))}" y1="${f(py(pts[0][1]))}" x2="${f(px(pts[1][0]))}" y2="${f(py(pts[1][1]))}"/>`);
    // Label near the end of the line that is inside the box, nudged to the feasible side.
    const end = pts[0][1] > pts[1][1] ? pts[0] : pts[1];
    const n = Math.hypot(c.a[0], c.a[1]);
    const lx = px(end[0]) - (c.a[0] / n) * 14 + (end === pts[0] ? 0 : 0);
    const ly = py(end[1]) + (c.a[1] / n) * 14 + 14;
    parts.push(`<text class="kkt-cone-conlabel" x="${f(Math.min(W - 40, Math.max(4, lx - 16)))}" y="${f(Math.min(H - 6, Math.max(14, ly)))}">g${i === 0 ? "₁" : "₂"} = 0</text>`);
  });

  // The cone spanned by the gradients of the active constraints.
  const X = px(x[0]);
  const Y = py(x[1]);
  const act = p.cons.filter((_, i) => k.active[i]);
  const R = 120;
  const unit = (v: Vec): [number, number] => {
    const n = Math.hypot(v[0], v[1]);
    return [v[0] / n, -v[1] / n];
  };
  if (act.length === 2) {
    const [a1, a2] = act.map((c) => unit(c.a));
    const cross = a1[0] * a2[1] - a1[1] * a2[0];
    parts.push(
      `<path class="kkt-cone-cone" d="M${f(X)} ${f(Y)}L${f(X + a1[0] * R)} ${f(Y + a1[1] * R)}A${R} ${R} 0 0 ${cross > 0 ? 1 : 0} ${f(X + a2[0] * R)} ${f(Y + a2[1] * R)}Z"/>`,
    );
  } else if (act.length === 1) {
    const a = unit(act[0].a);
    parts.push(`<line class="kkt-cone-ray" x1="${f(X)}" y1="${f(Y)}" x2="${f(X + a[0] * R)}" y2="${f(Y + a[1] * R)}"/>`);
  }
  // Constraint gradients at x: solid when active.
  p.cons.forEach((c, i) => {
    const a = unit(c.a);
    parts.push(arrow(`kkt-cone-ga${k.active[i] ? " kkt-cone-on" : ""}`, X, Y, X + a[0] * 36, Y + a[1] * 36));
  });
  // -grad f0 and the fitted combination sum lambda_i grad g_i.
  const g = grad(p, x);
  const [nx, ny] = screen([-g[0], -g[1]], GRAD_PX);
  const comb: Vec = [0, 0];
  p.cons.forEach((c, i) => {
    comb[0] += k.lambda[i] * c.a[0];
    comb[1] += k.lambda[i] * c.a[1];
  });
  const [cx, cy] = screen(comb, GRAD_PX);
  parts.push(arrow("kkt-cone-comb", X, Y, X + cx, Y + cy, true));
  parts.push(arrow("kkt-cone-neg", X, Y, X + nx, Y + ny));
  parts.push(`<text class="kkt-cone-veclabel" x="${f(X + nx + (nx >= 0 ? 6 : -6))}" y="${f(Y + ny + (ny >= 0 ? 14 : -6))}" text-anchor="${nx >= 0 ? "start" : "end"}">−∇f₀</text>`);

  // The optimum, once found.
  if (s.found) {
    const ox = px(opt.x[0]);
    const oy = py(opt.x[1]);
    const star = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? 4 : 10;
      const t = (Math.PI * i) / 5 - Math.PI / 2;
      return `${f(ox + r * Math.cos(t))},${f(oy + r * Math.sin(t))}`;
    }).join(" ");
    parts.push(`<polygon class="kkt-cone-star" points="${star}"/>`);
  }

  // Handles: the objective's centre and the candidate point.
  const ccx = px(p.c[0]);
  const ccy = py(p.c[1]);
  parts.push(
    `<g class="kkt-cone-handle kkt-cone-c" data-handle="c" ${focus} role="slider" aria-label="Unconstrained minimum of f0, at (${num(p.c[0], 2)}, ${num(p.c[1], 2)}). Arrow keys move it." aria-valuetext="(${num(p.c[0], 2)}, ${num(p.c[1], 2)})"><circle class="kkt-cone-hit" cx="${f(ccx)}" cy="${f(ccy)}" r="14"/><path d="M${f(ccx - 6)} ${f(ccy - 6)}L${f(ccx + 6)} ${f(ccy + 6)}M${f(ccx - 6)} ${f(ccy + 6)}L${f(ccx + 6)} ${f(ccy - 6)}"/><text x="${f(ccx + 9)}" y="${f(ccy - 8)}">c</text></g>`,
  );
  parts.push(
    `<g class="kkt-cone-handle kkt-cone-x" data-handle="x" ${focus} role="slider" aria-label="Candidate point x. Arrow keys move it; it snaps onto a constraint line or the corner when close." aria-valuetext="(${num(x[0], 2)}, ${num(x[1], 2)})"><circle class="kkt-cone-hit" cx="${f(X)}" cy="${f(Y)}" r="16"/><circle class="kkt-cone-dot" cx="${f(X)}" cy="${f(Y)}" r="7"/><text x="${f(X - 12)}" y="${f(Y + 4)}" text-anchor="end">x</text></g>`,
  );
  return `<svg class="kkt-cone-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Contours of a convex quadratic, the feasible set of two linear constraints shaded, and the gradients at the candidate point">${parts.join("")}</svg>`;
}

// ---- The four conditions.

const sub = ["₁", "₂"];
const v2 = (a: number[], d = 2) => a.map((t) => num(t, d)).join(", ");

export function lamps(s: State, k: Kkt = kkt(s.problem, pointOf(s))): string {
  const x = pointOf(s);
  const row = (ok: boolean, name: string, detail: string) =>
    `<li data-ok="${ok}"><span class="kkt-cone-mark" aria-hidden="true">${ok ? "✓" : "✗"}</span><span class="kkt-cone-name">${name}<span class="kkt-cone-sr">${ok ? " holds" : " fails"}</span></span><span class="kkt-cone-detail">${detail}</span></li>`;
  const gs = k.g.map((g, i) => `g${sub[i]} = ${num(g, 2)}`).join(", ");
  const ls = k.lambda.map((l, i) => `λ${sub[i]} = ${num(l, 2)}`).join(", ");
  const sl = k.slack.map((v, i) => `λ${sub[i]}g${sub[i]} = ${num(v, 2)}`).join(", ");
  const head = `<p class="kkt-cone-at">x = (${v2(x)}), f₀(x) = ${num(f0(s.problem, x), 3)}</p>`;
  const list = [
    `<ol class="kkt-cone-lamps">`,
    row(k.ok.primal, "Primal feasibility", gs),
    row(k.ok.dual, "Dual feasibility", `${ls}, nonnegative by the fit`),
    row(k.ok.slack, "Complementary slackness", sl),
    row(k.ok.stationary, "Stationarity", `|∇f₀ + Σλᵢ∇gᵢ| = ${num(k.residual, 3)}`),
    `</ol>`,
  ].join("");
  let foot: string;
  if (s.found) {
    const o = optimum(s.problem);
    const active = o.lambda.filter((l) => l > 1e-9).length;
    const where = active === 2 ? "a corner, where both multipliers are positive" : active === 1 ? "an edge, where the other multiplier is zero" : "the interior, where both multipliers are zero";
    foot = `<p class="kkt-cone-found" data-found="true">Optimum found at (${v2(o.x)}), ${where}: λ* = (${v2(o.lambda)}).</p>`;
  } else {
    foot = `<p class="kkt-cone-found" data-found="false">All four conditions hold only at the optimum.</p>`;
  }
  return head + list + foot;
}

export function render(): string {
  const s = update(initialState());
  const k = kkt(s.problem, pointOf(s));
  return [
    `<figure class="kkt-cone">`,
    `<div class="kkt-cone-grid">`,
    `<div class="kkt-cone-plot" data-part="plot">${svg(s, k, false)}</div>`,
    `<div class="kkt-cone-side" data-part="lamps" aria-live="polite">${lamps(s, k)}</div>`,
    `</div>`,
    `<figcaption>Minimize f₀(x) = ½(x − c)ᵀQ(x − c) over the shaded set g₁(x) = x₁ + 2x₂ − 4 ≤ 0, g₂(x) = 2x₁ − x₂ − 3 ≤ 0. Drag x (it snaps onto a line or the corner when close) or the center c. Blue is −∇f₀; the dashed arrow is Σλᵢ∇gᵢ with λ ≥ 0 fitted by nonnegative least squares; orange shades the cone of the active constraints' gradients. A star marks the optimum once x reaches it.</figcaption>`,
    `</figure>`,
  ].join("");
}

