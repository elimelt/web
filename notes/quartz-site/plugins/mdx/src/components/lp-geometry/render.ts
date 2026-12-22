// The LP geometry figure at build time: the feasible polygon of a
// two-variable LP drawn from its constraint lines, each line carrying two
// handles that move it, an objective dial whose arrow is c, the level line
// <c, x> = z* through the optimum, and a table of slacks and dual prices.
// The browser redraws the same markup from the same functions.

import { esc } from "../../shared/format";
import { BOX, C_MAX, PRESET, objective, q, qcmp, qstr, qv, solve, type Line, type Pt, type Q, type Row, type Solution } from "./model";

export interface Props {}

export const W = 360;
export const H = 340;
const L = 34;
const T = 10;
const S = 316;
const u = S / BOX;
export const sx = (x: number) => L + x * u;
export const sy = (y: number) => T + S - y * u;
export const fromScreen = (x: number, y: number): Pt => [(x - L) / u, (T + S - y) / u];
/** The objective dial: its centre in data units and its scale (data units per unit of c). */
export const DIAL: { c: Pt; k: number } = { c: [7.4, 7.4], k: 1.3 / C_MAX };
const f = (x: number) => x.toFixed(1);
const SUB = ["₁", "₂"];

export interface State {
  lines: Line[];
  c: Pt;
}
export const initialState = (): State => ({ lines: PRESET.lines.map((l) => ({ p: [...l.p] as Pt, q: [...l.q] as Pt })), c: [...PRESET.c] as Pt });

export function formula(r: Row, rel = "≤"): string {
  const terms: string[] = [];
  r.a.forEach((a, j) => {
    if (!a) return;
    const mag = Math.abs(a) === 1 ? "" : `${Math.abs(a)}`;
    const sign = a < 0 ? (terms.length ? " − " : "−") : terms.length ? " + " : "";
    terms.push(`${sign}${mag}x${SUB[j]}`);
  });
  return `${terms.join("") || "0"} ${rel} ${String(r.b).replace("-", "−")}`;
}

/** Clips the line a.x = b to the drawing box; returns its two ends or null. */
function clipLine(r: Row): [Pt, Pt] | null {
  const pts: Pt[] = [];
  const [a1, a2] = r.a;
  const add = (x: number, y: number) => {
    if (x >= -1e-9 && x <= BOX + 1e-9 && y >= -1e-9 && y <= BOX + 1e-9 && !pts.some((p) => Math.abs(p[0] - x) + Math.abs(p[1] - y) < 1e-9)) pts.push([x, y]);
  };
  if (a2) for (const x of [0, BOX]) add(x, (r.b - a1 * x) / a2);
  if (a1) for (const y of [0, BOX]) add((r.b - a2 * y) / a1, y);
  return pts.length >= 2 ? [pts[0], pts[pts.length - 1]] : null;
}

/** The feasible region cut to the drawing box, as a polygon in data units. */
function region(rows: Row[]): Pt[] {
  const all: Row[] = [...rows, { a: [-1, 0], b: 0 }, { a: [0, -1], b: 0 }, { a: [1, 0], b: BOX }, { a: [0, 1], b: BOX }];
  const pts: Pt[] = [];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const det = all[i].a[0] * all[j].a[1] - all[i].a[1] * all[j].a[0];
      if (!det) continue;
      const x = (all[i].b * all[j].a[1] - all[i].a[1] * all[j].b) / det;
      const y = (all[i].a[0] * all[j].b - all[i].b * all[j].a[0]) / det;
      if (all.every((r) => r.a[0] * x + r.a[1] * y <= r.b + 1e-9) && !pts.some((p) => Math.abs(p[0] - x) + Math.abs(p[1] - y) < 1e-9)) pts.push([x, y]);
    }
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
}

const xy = (x: Q[]): Pt => [qv(x[0]), qv(x[1])];

export function layers(st: State, s: Solution, focus: string | null, live: boolean): string {
  const out: string[] = [];
  // Grid and axes.
  for (let k = 0; k <= BOX; k++) {
    out.push(`<line class="lpg-grid" x1="${f(sx(k))}" y1="${f(sy(0))}" x2="${f(sx(k))}" y2="${f(sy(BOX))}"/><line class="lpg-grid" x1="${f(sx(0))}" y1="${f(sy(k))}" x2="${f(sx(BOX))}" y2="${f(sy(k))}"/>`);
    if (k % 3 === 0) out.push(`<text class="lpg-tick" x="${f(sx(k))}" y="${f(sy(0) + 14)}" text-anchor="middle">${k}</text><text class="lpg-tick" x="${f(sx(0) - 6)}" y="${f(sy(k) + 4)}" text-anchor="end">${k}</text>`);
  }
  out.push(`<line class="lpg-axis" x1="${f(sx(0))}" y1="${f(sy(0))}" x2="${f(sx(BOX))}" y2="${f(sy(0))}"/><line class="lpg-axis" x1="${f(sx(0))}" y1="${f(sy(0))}" x2="${f(sx(0))}" y2="${f(sy(BOX))}"/>`);
  out.push(`<text class="lpg-axname" x="${f(sx(BOX) - 2)}" y="${f(sy(0) - 6)}" text-anchor="end">x₁</text><text class="lpg-axname" x="${f(sx(0) + 6)}" y="${f(sy(BOX) + 12)}">x₂</text>`);
  // Feasible region.
  if (s.status !== "infeasible") {
    const poly = region(s.rows);
    if (poly.length >= 3) out.push(`<polygon class="lpg-region" points="${poly.map((p) => `${f(sx(p[0]))},${f(sy(p[1]))}`).join(" ")}"/>`);
  }
  // Level lines of the objective: the optimal one solid, three lower ones faint.
  if (s.status === "optimal" && s.z) {
    const z = qv(s.z);
    const norm = Math.hypot(st.c[0], st.c[1]);
    for (const k of [3, 2, 1, 0]) {
      const ends = clipLine({ a: st.c, b: z - k * 1.2 * norm });
      if (ends) out.push(`<line class="lpg-level${k ? " lpg-level-faint" : ""}" x1="${f(sx(ends[0][0]))}" y1="${f(sy(ends[0][1]))}" x2="${f(sx(ends[1][0]))}" y2="${f(sy(ends[1][1]))}"/>`);
    }
  }
  // Constraint lines with hatching on the infeasible side.
  const binding = new Set(s.status === "optimal" ? s.vertices[s.opt[0]].tight : []);
  s.rows.forEach((r, i) => {
    const ends = clipLine(r);
    if (!ends) return;
    const [[x1, y1], [x2, y2]] = ends;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const na = Math.hypot(r.a[0], r.a[1]) || 1;
    const hx = (r.a[0] / na) * 0.22;
    const hy = (r.a[1] / na) * 0.22;
    let hatch = "";
    for (let t = 0.35; t < len; t += 0.45) {
      const px = x1 + ((x2 - x1) * t) / len;
      const py = y1 + ((y2 - y1) * t) / len;
      hatch += `M${f(sx(px))} ${f(sy(py))}L${f(sx(px + hx))} ${f(sy(py + hy))}`;
    }
    const seg = `x1="${f(sx(x1))}" y1="${f(sy(y1))}" x2="${f(sx(x2))}" y2="${f(sy(y2))}"`;
    out.push(`<g class="lpg-con lpg-k${i}${binding.has(i) ? " lpg-binding" : ""}" data-line="${i}"><path class="lpg-hatch" d="${hatch}"/><line class="lpg-conhit" ${seg}/><line class="lpg-conline" ${seg}/></g>`);
  });
  // Vertices and the optimum.
  if (s.status === "optimal") {
    if (s.opt.length > 1) {
      const [a, b] = s.opt.map((i) => xy(s.vertices[i].x));
      out.push(`<line class="lpg-optedge" x1="${f(sx(a[0]))}" y1="${f(sy(a[1]))}" x2="${f(sx(b[0]))}" y2="${f(sy(b[1]))}"/>`);
    }
    s.vertices.forEach((v, i) => {
      const [x, y] = xy(v.x);
      out.push(`<circle class="lpg-vert${s.opt.includes(i) ? " lpg-opt" : ""}" cx="${f(sx(x))}" cy="${f(sy(y))}" r="${s.opt.includes(i) ? 6 : 3.2}"/>`);
    });
  } else if (s.status === "unbounded" && s.ray) {
    const v = xy(s.vertices[0].x);
    const n = Math.hypot(s.ray[0], s.ray[1]);
    const tx = v[0] + (s.ray[0] / n) * 3;
    const ty = v[1] + (s.ray[1] / n) * 3;
    out.push(`<line class="lpg-ray" x1="${f(sx(v[0]))}" y1="${f(sy(v[1]))}" x2="${f(sx(tx))}" y2="${f(sy(ty))}" marker-end="url(#lpg-arrow)"/>`);
  }
  // Handles: two per constraint, then the objective dial.
  const tab = (_id: string) => (live ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`);
  st.lines.forEach((l, i) => {
    (["p", "q"] as const).forEach((end, e) => {
      const [x, y] = l[end];
      const id = `${i}${end}`;
      out.push(
        `<g class="lpg-handle lpg-k${i}" data-h="${id}" role="button" ${tab(id)} aria-label="Constraint ${i + 1}, point ${e + 1} at (${x}, ${y}). Drag, or use the arrow keys, to move the line."><circle class="lpg-hit" cx="${f(sx(x))}" cy="${f(sy(y))}" r="13"/><circle class="lpg-dot" cx="${f(sx(x))}" cy="${f(sy(y))}" r="${e === 0 ? 7.5 : 6}"/>${e === 0 ? `<text x="${f(sx(x))}" y="${f(sy(y) + 3.9)}" text-anchor="middle">${i + 1}</text>` : ""}</g>`,
      );
    });
  });
  const [dx, dy] = DIAL.c;
  const R = C_MAX * DIAL.k;
  const tipx = dx + st.c[0] * DIAL.k;
  const tipy = dy + st.c[1] * DIAL.k;
  out.push(
    `<g class="lpg-dial"><circle class="lpg-dial-ring" cx="${f(sx(dx))}" cy="${f(sy(dy))}" r="${f(R * u)}"/>` +
      `<line class="lpg-carrow" x1="${f(sx(dx))}" y1="${f(sy(dy))}" x2="${f(sx(tipx))}" y2="${f(sy(tipy))}" marker-end="url(#lpg-arrow)"/>` +
      `<text class="lpg-clabel" x="${f(sx(dx))}" y="${f(sy(dy - R) + 15)}" text-anchor="middle">c = (${st.c.map((v) => String(v).replace("-", "−")).join(", ")})</text>` +
      `<g class="lpg-handle lpg-chandle" data-h="c" role="button" ${tab("c")} aria-label="Objective direction c = (${st.c.join(", ")}). Drag, or use the arrow keys, to turn it."><circle class="lpg-hit" cx="${f(sx(tipx))}" cy="${f(sy(tipy))}" r="13"/><circle class="lpg-dot" cx="${f(sx(tipx))}" cy="${f(sy(tipy))}" r="5"/></g></g>`,
  );
  return out.join("");
}

export function svg(st: State, s: Solution, live: boolean): string {
  return (
    `<svg class="lpg-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Feasible region of the LP; drag the numbered handles to move constraint lines and the arrow to change the objective">` +
    `<defs><marker id="lpg-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="lpg-arrowhead"/></marker></defs>` +
    `<g data-part="layers">${layers(st, s, null, live)}</g></svg>`
  );
}

const objFormula = (c: Pt) => formula({ a: c, b: 0 }).replace(/ ≤ 0$/, "");

export function panel(st: State, s: Solution): string {
  const v = s.status === "optimal" ? s.vertices[s.opt[0]] : null;
  const rows = s.rows
    .map((r, i) => {
      let slack = "–";
      let price = "–";
      if (v && s.y) {
        const ax = q(r.a[0] * v.x[0].n * v.x[1].d + r.a[1] * v.x[1].n * v.x[0].d, v.x[0].d * v.x[1].d);
        const sl = q(r.b * ax.d - ax.n, ax.d);
        slack = qstr(sl);
        price = qstr(s.y[i]);
      }
      const bind = v && v.tight.includes(i);
      return `<tr class="lpg-k${i}${bind ? " lpg-bind" : ""}"><td><span class="lpg-sw"></span>${esc(formula(r))}</td><td>${slack}</td><td class="lpg-y">${price}</td></tr>`;
    })
    .join("");
  let lines: string;
  if (s.status === "infeasible") lines = `<p>Infeasible: no point satisfies every constraint, so there is no optimum and the dual is infeasible or unbounded.</p>`;
  else if (s.status === "unbounded") lines = `<p>Unbounded: max ${esc(objFormula(st.c))} grows without limit along the arrow from a vertex, so the dual has no feasible y.</p>`;
  else {
    const at = s.opt.map((i) => `(${s.vertices[i].x.map(qstr).join(", ")})`);
    const dual = s.rows.map((r, i) => `${i === 0 ? (r.b < 0 ? "−" : "") : r.b < 0 ? " − " : " + "}${Math.abs(r.b)}·${qstr(s.y![i])}`).join("");
    lines =
      `<p>max ${esc(objFormula(st.c))} = <b>${qstr(s.z!)}</b> at ${s.opt.length > 1 ? `every point of the edge from ${at[0]} to ${at[1]}` : `x* = ${at[0]}`}.</p>` +
      `<p>⟨b, y⟩ = ${dual} = <b>${qstr(objective(st.c, s.vertices[s.opt[0]].x))}</b>.${s.degenerate ? " More than two lines meet at x*, so other optimal y may exist." : ""}</p>`;
  }
  return `<table class="lpg-table"><thead><tr><th>constraint</th><th>slack</th><th>price y</th></tr></thead><tbody>${rows}</tbody></table><div class="lpg-lines" aria-live="polite">${lines}</div>`;
}

export function render(_props: Props = {}): string {
  const st = initialState();
  const s = solve(st.lines, st.c);
  return (
    `<figure class="lpg">` +
    `<div class="lpg-body"><div class="lpg-plot" data-part="plot">${svg(st, s, false)}</div>` +
    `<div class="lpg-panel" data-part="panel">${panel(st, s)}</div></div>` +
    `<div class="lpg-buttons"><button type="button" name="reset" disabled>Back to the note's example</button></div>` +
    `<figcaption>Drag a constraint line to shift it, or drag one of its handles (or focus the handle and use the arrow keys) to turn it; hatching marks its infeasible side. Drag the arrow in the dial to change c. The orange dashed line is the level set of the objective through the optimum; the table gives each constraint's slack at x* and its dual price, which is nonzero only on a binding constraint.</figcaption>` +
    `</figure>`
  );
}

export { qcmp };
