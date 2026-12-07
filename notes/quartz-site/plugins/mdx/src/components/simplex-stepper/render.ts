// Markup for the simplex stepper. The build renders the first dictionary of
// the preset, so the page shows a complete figure before any script runs; the
// client redraws the same parts from these functions after every step.

import { esc } from "../../shared/format";
import {
  DIRECTIONS,
  RULES,
  RULE_LABEL,
  fmtQ,
  nearestDirection,
  normalCone,
  polygon,
  presets,
  sign,
  solve,
  startPreset,
  toNumber,
  varName,
  isZero,
  type LP,
  type P2,
  type Q,
  type Rule,
  type Run,
} from "./model";

export interface Props {
  preset?: unknown;
}

const W = 340;
const H = 280;
const M = { left: 30, right: 14, top: 12, bottom: 26 };

/** Screen transform for a preset's view box. */
function frame(box: [number, number, number, number]) {
  const [x0, y0, x1, y1] = box;
  const sx = (W - M.left - M.right) / (x1 - x0);
  const sy = (H - M.top - M.bottom) / (y1 - y0);
  const at = (p: P2): P2 => [M.left + (p[0] - x0) * sx, H - M.bottom - (p[1] - y0) * sy];
  // A normal vector (or the objective) is a covector: under the map
  // diag(sx, −sy) it transforms by diag(1/sx, −1/sy), which keeps it
  // perpendicular to its line and keeps the cone test of the LP valid on screen.
  const dir = (v: number[], len: number): P2 => {
    const u: P2 = [v[0] / sx, -v[1] / sy];
    const k = len / Math.hypot(u[0], u[1]);
    return [u[0] * k, u[1] * k];
  };
  return { x0, y0, x1, y1, sx, sy, at, dir };
}

const f1 = (v: number): string => (Math.round(v * 10) / 10).toString();
const pt = (p: P2): string => `${f1(p[0])},${f1(p[1])}`;
const qpoint = (x: Q[]): string => `(${x.map(fmtQ).join(", ")})`;

/** Clips the line a·x = b to the view box; null if it misses. */
function clipLine(a: number[], b: number, box: [number, number, number, number]): [P2, P2] | null {
  const [x0, y0, x1, y1] = box;
  const pts: P2[] = [];
  const push = (p: P2) => {
    if (p[0] >= x0 - 1e-9 && p[0] <= x1 + 1e-9 && p[1] >= y0 - 1e-9 && p[1] <= y1 + 1e-9 && !pts.some((r) => Math.hypot(r[0] - p[0], r[1] - p[1]) < 1e-9)) pts.push(p);
  };
  if (a[1] !== 0) {
    push([x0, (b - a[0] * x0) / a[1]]);
    push([x1, (b - a[0] * x1) / a[1]]);
  }
  if (a[0] !== 0) {
    push([(b - a[1] * y0) / a[0], y0]);
    push([(b - a[1] * y1) / a[0], y1]);
  }
  return pts.length >= 2 ? [pts[0], pts[1]] : null;
}

function ticks(lo: number, hi: number): number[] {
  const span = hi - lo;
  const step = span > 12 ? 5 : 1;
  const out: number[] = [];
  for (let t = Math.max(0, Math.ceil(lo / step) * step); t <= hi + 1e-9; t += step) out.push(t);
  return out;
}

const nameOf = (lp: LP, j: number): string => varName(j, lp.c.length);
const normalName = (lp: LP, j: number): string => {
  const n = lp.c.length;
  return j < n ? `−e${"₁₂₃"[j]}` : `a${"₁₂₃₄₅₆"[j - n]}`;
};

export function svg(run: Run, k: number, box: [number, number, number, number]): string {
  const lp = run.lp;
  const F = frame(box);
  const step = run.steps[k];
  const parts: string[] = [];
  // grid and axes
  for (const t of ticks(F.x0, F.x1)) {
    const [x] = F.at([t, F.y0]);
    parts.push(`<line class="sx-grid" x1="${f1(x)}" x2="${f1(x)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    parts.push(`<text class="sx-tick" x="${f1(x)}" y="${H - M.bottom + 15}" text-anchor="middle">${t}</text>`);
  }
  for (const t of ticks(F.y0, F.y1)) {
    const [, y] = F.at([F.x0, t]);
    parts.push(`<line class="sx-grid" x1="${M.left}" x2="${W - M.right}" y1="${f1(y)}" y2="${f1(y)}"/>`);
    parts.push(`<text class="sx-tick" x="${M.left - 6}" y="${f1(y + 4)}" text-anchor="end">${t}</text>`);
  }
  // The axes are the lines x₁ = 0 and x₂ = 0; the view box extends a little
  // below and left of them so the normals −e₁, −e₂ at the origin stay visible.
  const o = F.at([0, 0]);
  parts.push(`<line class="sx-axis" x1="${M.left}" x2="${W - M.right}" y1="${f1(o[1])}" y2="${f1(o[1])}"/>`);
  parts.push(`<line class="sx-axis" x1="${f1(o[0])}" x2="${f1(o[0])}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  parts.push(`<text class="sx-axname" x="${W - M.right - 2}" y="${f1(o[1] - 5)}" text-anchor="end">x₁</text>`);
  parts.push(`<text class="sx-axname" x="${f1(o[0] + 6)}" y="${M.top + 11}">x₂</text>`);
  // feasible region
  const poly = polygon(lp, box);
  if (poly.length) parts.push(`<polygon class="sx-region" points="${poly.map((p) => pt(F.at(p))).join(" ")}"/>`);
  // constraint lines, labelled s_i = 0 near their upper-left end
  lp.A.forEach((a, i) => {
    const seg = clipLine(a, lp.b[i], box);
    if (!seg) return;
    const [p, r] = seg.map(F.at);
    parts.push(`<line class="sx-con" x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(r[0])}" y2="${f1(r[1])}"/>`);
    const top = p[1] < r[1] ? p : r;
    const other = top === p ? r : p;
    const t = 0.2;
    const lx = top[0] + (other[0] - top[0]) * t;
    const ly = top[1] + (other[1] - top[1]) * t;
    const anchor = lx > W - 70 ? "end" : "start";
    parts.push(`<text class="sx-conlabel" x="${f1(lx + (anchor === "end" ? -5 : 5))}" y="${f1(Math.max(M.top + 10, ly - 5))}" text-anchor="${anchor}">${nameOf(lp, lp.c.length + i)} = 0</text>`);
  });
  // level line of the objective through the current vertex
  const xv = step.x.map(toNumber) as P2;
  const z = toNumber(step.dict.zeta);
  const lvl = clipLine(lp.c, z, box);
  if (lvl && (lp.c[0] || lp.c[1])) {
    const [p, r] = lvl.map(F.at);
    parts.push(`<line class="sx-level" x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(r[0])}" y2="${f1(r[1])}"/>`);
  }
  // path of visited vertices
  const path = run.steps.slice(0, k + 1).map((s) => F.at(s.x.map(toNumber) as P2));
  if (path.length > 1) parts.push(`<polyline class="sx-path" points="${path.map(pt).join(" ")}"/>`);
  for (const p of path.slice(0, -1)) parts.push(`<circle class="sx-visited" cx="${f1(p[0])}" cy="${f1(p[1])}" r="3.5"/>`);
  // normal cone at the current vertex: the normals of the constraints that
  // are tight in this basis, and the objective c as their combination
  const v = F.at(xv);
  const cone = normalCone(lp, step.dict);
  const L = 40;
  if (cone.length === 2) {
    // A wedge between the two normals, closed by an arc.
    const R = L * 1.15;
    const [u, w] = cone.map((c) => F.dir(c.normal, R));
    const cross = u[0] * w[1] - u[1] * w[0];
    parts.push(
      `<path class="sx-cone" d="M${pt(v)} L${pt([v[0] + u[0], v[1] + u[1]])} A${R} ${R} 0 0 ${cross > 0 ? 1 : 0} ${pt([v[0] + w[0], v[1] + w[1]])} Z"/>`,
    );
  }
  for (const c of cone) {
    const d = F.dir(c.normal, L * 0.8);
    const neg = sign(c.weight) < 0;
    parts.push(`<line class="sx-normal${neg ? " neg" : ""}" x1="${f1(v[0])}" y1="${f1(v[1])}" x2="${f1(v[0] + d[0])}" y2="${f1(v[1] + d[1])}" marker-end="url(#sx-head-${neg ? "neg" : "n"})"/>`);
    const lx = v[0] + d[0] * 1.32;
    // Labels of nearly horizontal normals sit above the arrow, clear of the tick labels.
    const ly = v[1] + d[1] * 1.32 + (Math.abs(d[0]) > 2 * Math.abs(d[1]) ? -6 : 4);
    parts.push(`<text class="sx-nlabel${neg ? " neg" : ""}" x="${f1(lx)}" y="${f1(ly)}" text-anchor="middle">${normalName(lp, c.j)}</text>`);
  }
  if (lp.c[0] || lp.c[1]) {
    const d = F.dir(lp.c, L);
    parts.push(`<line class="sx-obj" x1="${f1(v[0])}" y1="${f1(v[1])}" x2="${f1(v[0] + d[0])}" y2="${f1(v[1] + d[1])}" marker-end="url(#sx-head-c)"/>`);
    parts.push(`<text class="sx-clabel" x="${f1(v[0] + d[0] * 1.28)}" y="${f1(v[1] + d[1] * 1.28 + 4)}" text-anchor="middle">c</text>`);
  }
  parts.push(`<circle class="sx-here" cx="${f1(v[0])}" cy="${f1(v[1])}" r="5"/>`);
  const defs =
    `<defs>` +
    `<marker id="sx-head-c" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" class="sx-head-c"/></marker>` +
    `<marker id="sx-head-n" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8Z" class="sx-head-n"/></marker>` +
    `<marker id="sx-head-neg" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8Z" class="sx-head-neg"/></marker>` +
    `</defs>`;
  const label =
    `Feasible region of the LP with constraints ${lp.A.map((a, i) => `${a[0]}x₁ + ${a[1]}x₂ ≤ ${lp.b[i]}`).join(", ")}, x ≥ 0. ` +
    `Current vertex ${qpoint(step.x)} with objective ${fmtQ(step.dict.zeta)}; the path visits ${path.length} dictionar${path.length === 1 ? "y" : "ies"}.`;
  return `<svg class="sx-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${defs}${parts.join("")}</svg>`;
}

/** One term "− 1/2 x₂" of a dictionary row; coefficient 1 is left implicit. */
function term(coef: Q, name: string, first: boolean): string {
  const s = sign(coef);
  const mag = fmtQ(s < 0 ? { n: -coef.n, d: coef.d } : coef);
  const body = `${mag === "1" ? "" : `${mag} `}${name}`;
  if (first) return `${s < 0 ? "−" : ""}${body}`;
  return `${s < 0 ? "−" : "+"} ${body}`;
}

function rowText(constant: Q, coefs: Q[], lp: LP, enter: number | null): string {
  const out: string[] = [fmtQ(constant)];
  coefs.forEach((c, j) => {
    if (isZero(c)) return;
    const t = esc(term(c, nameOf(lp, j), false));
    out.push(j === enter ? `<b class="sx-ent">${t}</b>` : t);
  });
  return out.join(" ");
}

export function dictionary(run: Run, k: number): string {
  const lp = run.lp;
  const s = run.steps[k];
  const D = s.dict;
  const rows = D.basis.map((v, i) => {
    const r = s.ratios[i];
    const isLeave = s.row === i;
    const bound = r === null ? "" : `${s.enter !== null ? nameOf(lp, s.enter) : ""} ≤ ${fmtQ(r)}`;
    return (
      `<tr class="${isLeave ? "sx-leave" : ""}"><th scope="row">${nameOf(lp, v)}</th><td class="sx-eq">=</td>` +
      `<td class="sx-rhs">${rowText(D.beta[i], D.alpha[i], lp, s.enter)}</td><td class="sx-ratio">${esc(bound)}</td></tr>`
    );
  });
  const zrow = `<tr class="sx-z"><th scope="row">z</th><td class="sx-eq">=</td><td class="sx-rhs">${rowText(D.zeta, D.d, lp, s.enter)}</td><td class="sx-ratio"></td></tr>`;
  return `<table class="sx-dict"><tbody>${rows.join("")}${zrow}</tbody></table>`;
}

export function headline(run: Run, k: number): { text: string; tone: string } {
  const lp = run.lp;
  const s = run.steps[k];
  const at = `Vertex ${qpoint(s.x)}, z = ${fmtQ(s.dict.zeta)}.`;
  if (s.enter === null) {
    const y = `(${run.y.map(fmtQ).join(", ")})`;
    const by = fmtQ(run.steps[k].dict.zeta);
    return {
      text: `${at} Optimal after ${k} pivot${k === 1 ? "" : "s"}: no z-row coefficient is positive, so c lies in the cone of the tight constraints' normals. Dual values y = ${y}, and b·y = ${by}.`,
      tone: "good",
    };
  }
  const e = nameOf(lp, s.enter);
  const d = fmtQ(s.dict.d[s.enter]);
  if (s.row === null) return { text: `${at} ${e} has coefficient ${d} > 0 and no row bounds it: the LP is unbounded.`, tone: "bad" };
  const l = nameOf(lp, s.leave!);
  const r = s.ratios[s.row]!;
  const degenerate = isZero(r);
  const tail = degenerate ? ` The bound is 0, so the pivot is degenerate: the basis changes but the vertex does not.` : "";
  return {
    text: `${at} ${e} has z-row coefficient ${d} > 0, so it enters; the ratio test stops it at ${fmtQ(r)}, where ${l} reaches 0 and leaves.${tail}`,
    tone: degenerate ? "warn" : "",
  };
}

const CAPTION: Record<string, string> = {
  production: "max 3x₁ + 2x₂ subject to 2x₁ + x₂ ≤ 8, x₁ + 2x₂ ≤ 7, x₂ ≤ 3, x ≥ 0.",
  "klee-minty": "The Klee–Minty cube in two dimensions: max 2x₁ + x₂ subject to x₁ ≤ 5, 4x₁ + x₂ ≤ 25, x ≥ 0. Compare the three pivot rules.",
  degenerate: "max 2x₁ + 3x₂ subject to x₁ + x₂ ≤ 4, x₁ + 3x₂ ≤ 6, x₁ ≤ 3, x ≥ 0. Three constraint lines meet at (3, 1).",
};

export const objectiveLabel = (c: number[]): string => `(${c.map((v) => (v < 0 ? `−${-v}` : `${v}`)).join(", ")})`;

export function stepLabel(run: Run, k: number): string {
  return `Pivot ${k} of ${run.steps.length - 1}`;
}

export interface View {
  key: string;
  lp: LP;
  rule: Rule;
  run: Run;
  k: number;
}

export function initialView(key: string): View {
  const p = presets[key];
  const run = solve(p.lp, p.rule);
  return { key, lp: p.lp, rule: p.rule, run, k: 0 };
}

export function render(props: Props): string {
  const key = startPreset(props.preset);
  const p = presets[key];
  const view = initialView(key);
  const h = headline(view.run, 0);
  const dirIndex = nearestDirection(p.lp.c[0], p.lp.c[1]);
  return [
    `<figure class="sx" data-preset="${key}">`,
    `<div class="sx-bar"><button type="button" name="next" class="sx-primary" disabled>Next pivot</button><button type="button" name="back" disabled>Back</button><button type="button" name="reset" disabled>Reset</button><span class="sx-step" data-part="step">${esc(stepLabel(view.run, 0))}</span></div>`,
    `<p class="sx-headline" data-part="headline" data-tone="${h.tone}" aria-live="polite">${esc(h.text)}</p>`,
    `<div class="sx-body">`,
    `<div class="sx-plot" data-part="plot">${svg(view.run, 0, p.box)}</div>`,
    `<div class="sx-side"><div class="sx-dictwrap" data-part="dict">${dictionary(view.run, 0)}</div>`,
    `<div class="sx-legend"><span><i class="sx-k-obj"></i>objective c</span><span><i class="sx-k-normal"></i>normals of tight constraints</span><span><i class="sx-k-neg"></i>negative weight</span></div></div>`,
    `</div>`,
    `<form class="sx-controls">`,
    `<label class="sx-rule"><span>Entering rule</span><select name="rule" disabled>${RULES.map((r) => `<option value="${r}"${r === p.rule ? " selected" : ""}>${esc(RULE_LABEL[r])}</option>`).join("")}</select></label>`,
    `<label class="sx-dir"><span>Objective c = <output name="c">${esc(objectiveLabel(p.lp.c))}</output></span><input type="range" name="dir" min="0" max="${DIRECTIONS.length - 1}" step="1" value="${dirIndex}" disabled aria-label="objective direction"></label>`,
    `</form>`,
    `<figcaption>${esc(CAPTION[key])} The simplex method runs in the browser in exact rational arithmetic, starting from the origin. The line labelled sᵢ = 0 is constraint i. The shaded wedge spans the outward normals of the two constraints tight in the current basis, and the dictionary is optimal exactly when c lies inside it. Moving the objective slider re-solves and shows the optimum; Back steps through the path.</figcaption>`,
    `</figure>`,
  ].join("");
}
