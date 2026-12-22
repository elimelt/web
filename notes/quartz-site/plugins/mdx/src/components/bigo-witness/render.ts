// Markup for the big-O witness figure: a plane of candidate witnesses (c on
// the x axis, n0 on a log y axis) with the valid region shaded, the reader's
// point, and a readout. The build renders the note's example; the client
// redraws the same parts when the reader types f or g or picks a point.

import { esc } from "../../shared/format";
import { C_MAX, C_STEP, evaluate, firstFailure, N0_MAX, parse, plane, threshold, type Plane, type Poly } from "./model";

const P = "bigo-witness";

/** Two drawings of the plane: one for the page, one for a phone, so its text stays legible. */
export interface Geo {
  key: "wide" | "narrow";
  W: number;
  H: number;
  M: { left: number; right: number; top: number; bottom: number };
}
export const GEOS: Geo[] = [
  { key: "wide", W: 640, H: 330, M: { left: 58, right: 16, top: 18, bottom: 46 } },
  { key: "narrow", W: 360, H: 300, M: { left: 54, right: 12, top: 14, bottom: 42 } },
];
export const geoOf = (key: string | undefined): Geo => GEOS.find((g) => g.key === key) ?? GEOS[0];
const LOG_MAX = Math.log10(N0_MAX);

export const xOf = (g: Geo, c: number): number => g.M.left + (c / C_MAX) * (g.W - g.M.left - g.M.right);
export const cOf = (g: Geo, x: number): number => ((x - g.M.left) / (g.W - g.M.left - g.M.right)) * C_MAX;
export const yOf = (g: Geo, n: number): number => g.H - g.M.bottom - (Math.log10(n) / LOG_MAX) * (g.H - g.M.top - g.M.bottom);
export const nOf = (g: Geo, y: number): number => 10 ** (((g.H - g.M.bottom - y) / (g.H - g.M.top - g.M.bottom)) * LOG_MAX);

export interface State {
  fText: string;
  gText: string;
  f: Poly | null;
  g: Poly | null;
  error: string;
  /** The picked witness: c in tenths, n0 an integer. */
  cT: number;
  n0: number;
}

export const DEFAULT_F = "3n^2 + 10n + 5";
export const DEFAULT_G = "n^2";

export function makeState(fText: string, gText: string, cT = 40, n0 = 10): State {
  const f = parse(fText);
  const g = parse(gText);
  const error = !f.ok ? `f: ${f.why}` : !g.ok ? `g: ${g.why}` : "";
  return { fText, gText, f: f.ok ? f.poly : null, g: g.ok ? g.poly : null, error, cT, n0 };
}

export const clampC = (cT: number): number => Math.min(Math.round(C_MAX / C_STEP), Math.max(1, Math.round(cT)));
export const clampN = (n: number): number => Math.min(N0_MAX, Math.max(1, Math.round(n)));

const cText = (cT: number): string => (cT % 10 === 0 ? String(cT / 10) : (cT / 10).toFixed(1));
const big = (v: number): string => (Math.abs(v) < 1e15 ? String(Math.round(v * 10) / 10).replace("-", "−") : v.toExponential(3).replace("-", "−"));

/** The note's worked example, whose two witnesses (4, 11) and (18, 1) get marked. */
const isDefault = (s: State) => s.f?.join() === "5,10,3,0" && s.g?.join() === "0,0,1,0";

function regionPath(geo: Geo, pl: Plane): string {
  const parts: string[] = [];
  const top = yOf(geo, N0_MAX);
  pl.thresholds.forEach((t, i) => {
    if (!(t <= N0_MAX)) return;
    const c = (i + 1) * C_STEP;
    const x0 = xOf(geo, c - C_STEP / 2);
    const x1 = xOf(geo, Math.min(C_MAX, c + C_STEP / 2));
    parts.push(`M${x0.toFixed(1)} ${top}H${x1.toFixed(1)}V${yOf(geo, t).toFixed(1)}H${x0.toFixed(1)}Z`);
  });
  return parts.join("");
}

function edgePath(geo: Geo, pl: Plane): string {
  let d = "";
  let open = false;
  pl.thresholds.forEach((t, i) => {
    const c = (i + 1) * C_STEP;
    if (!(t <= N0_MAX)) {
      open = false;
      return;
    }
    const x0 = xOf(geo, c - C_STEP / 2);
    const x1 = xOf(geo, Math.min(C_MAX, c + C_STEP / 2));
    const y = yOf(geo, t).toFixed(1);
    d += open ? `V${y}H${x1.toFixed(1)}` : `M${x0.toFixed(1)} ${y}H${x1.toFixed(1)}`;
    open = true;
  });
  return d;
}

export function svg(s: State, geo: Geo = GEOS[0]): string {
  const parts: string[] = [];
  const { W, H, M } = geo;
  const x0 = M.left;
  const x1 = W - M.right;
  const y0 = H - M.bottom;
  const y1 = M.top;
  for (let c = 0; c <= C_MAX; c += 5) {
    parts.push(
      `<line class="${P}-grid" x1="${xOf(geo, c)}" x2="${xOf(geo, c)}" y1="${y1}" y2="${y0}"/>`,
      `<text class="${P}-tick" x="${xOf(geo, c)}" y="${y0 + 18}" text-anchor="middle">${c}</text>`,
    );
  }
  for (const n of [1, 10, 100, 1000]) {
    parts.push(
      `<line class="${P}-grid" x1="${x0}" x2="${x1}" y1="${yOf(geo, n)}" y2="${yOf(geo, n)}"/>`,
      `<text class="${P}-tick" x="${x0 - 8}" y="${yOf(geo, n) + 4}" text-anchor="end">${n}</text>`,
    );
  }
  parts.push(
    `<text class="${P}-axis" x="${(x0 + x1) / 2}" y="${H - 6}" text-anchor="middle">constant c</text>`,
    `<text class="${P}-axis" x="12" y="${(y0 + y1) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(y0 + y1) / 2})">n₀ (log scale)</text>`,
  );
  if (s.f && s.g) {
    const pl = plane(s.f, s.g);
    parts.push(`<path class="${P}-region" d="${regionPath(geo, pl)}"/>`, `<path class="${P}-edge" d="${edgePath(geo, pl)}"/>`);
    const L = pl.limit;
    if (L === Infinity) {
      parts.push(`<text class="${P}-note" x="${(x0 + x1) / 2}" y="${(y0 + y1) / 2}" text-anchor="middle">no witness for any c: f/g is unbounded</text>`);
    } else if (L > 0 && L < C_MAX) {
      const x = xOf(geo, L);
      parts.push(
        `<line class="${P}-limit" x1="${x}" x2="${x}" y1="${y1}" y2="${y0}"/>`,
        `<text class="${P}-note" x="${x + 6}" y="${y1 + 14}">c = ${+L.toFixed(3)}</text>`,
      );
    }
    if (isDefault(s)) {
      for (const [c, n] of [
        [4, 11],
        [18, 1],
      ]) {
        const anchor = c > 15 ? "end" : "start";
        const dx = c > 15 ? -9 : 9;
        parts.push(
          `<circle class="${P}-ref" cx="${xOf(geo, c)}" cy="${yOf(geo, n)}" r="5"/>`,
          `<text class="${P}-reflabel" x="${xOf(geo, c) + dx}" y="${yOf(geo, n) - 8}" text-anchor="${anchor}">(${c}, ${n})</text>`,
        );
      }
    }
    const fail = firstFailure(s.f, s.g, s.cT, s.n0);
    const px = xOf(geo, s.cT * C_STEP);
    const py = yOf(geo, s.n0);
    parts.push(
      `<line class="${P}-cross" x1="${px}" x2="${px}" y1="${y0}" y2="${py}"/>`,
      `<line class="${P}-cross" x1="${x0}" x2="${px}" y1="${py}" y2="${py}"/>`,
      `<circle class="${P}-pick ${fail === null ? `${P}-pass` : `${P}-fail`}" cx="${px}" cy="${py}" r="7"/>`,
    );
  }
  return parts.join("");
}

export function readout(s: State): string {
  if (!s.f || !s.g) return `<p class="${P}-error">${esc(s.error)}</p>`;
  const c = cText(s.cT);
  const t = threshold(s.f, s.g, s.cT);
  const fail = firstFailure(s.f, s.g, s.cT, s.n0);
  const L = plane(s.f, s.g).limit;
  let head: string;
  if (fail === null) {
    head = `<strong>(c, n₀) = (${c}, ${s.n0}) is a witness:</strong> 0 ≤ f(n) ≤ ${c}·g(n) for every n ≥ ${s.n0}.`;
  } else {
    const fv = evaluate(s.f, fail);
    const gv = evaluate(s.g, fail);
    const why = fv < 0 ? `f(${fail}) = ${big(fv)} &lt; 0` : `f(${fail}) = ${big(fv)} &gt; ${c}·g(${fail}) = ${big((s.cT * gv) / 10)}`;
    head = `<strong>(${c}, ${s.n0}) fails at n = ${fail}:</strong> ${why}.`;
  }
  const best = t === Infinity ? `No n₀ works for c = ${c}.` : `For c = ${c} the smallest n₀ is ${t}${t > 1000 ? ", off the top of the plane" : ""}.`;
  const lim =
    L === Infinity
      ? "f(n)/g(n) grows without bound, so f is not O(g)."
      : L === 0
        ? "f(n)/g(n) tends to 0, so every c > 0 has a witness n₀."
        : `f(n)/g(n) tends to ${+L.toFixed(3)}, so every c above that has a witness n₀, and no smaller c does.`;
  return `<p class="${P}-verdict">${head} ${best}</p><p class="${P}-limitline">${lim}</p>`;
}

const ariaPlane = (s: State) =>
  `Plane of candidate witnesses, c from 0 to ${C_MAX} and n0 from 1 to ${N0_MAX}; picked c = ${cText(s.cT)}, n0 = ${s.n0}. Arrow keys move the point; Shift moves it further.`;

export function render(props: Record<string, unknown> = {}): string {
  const fText = typeof props.f === "string" ? props.f : DEFAULT_F;
  const gText = typeof props.g === "string" ? props.g : DEFAULT_G;
  const s = makeState(fText, gText);
  return `<figure class="${P}" aria-label="Witnesses (c, n0) for f(n) = O(g(n))">
<div class="${P}-fns">
<label class="${P}-fn"><span>f(n) =</span><input name="f" type="text" value="${esc(s.fText)}" spellcheck="false" autocomplete="off" disabled></label>
<label class="${P}-fn"><span>g(n) =</span><input name="g" type="text" value="${esc(s.gText)}" spellcheck="false" autocomplete="off" disabled></label>
</div>
${GEOS.map((g) => `<svg class="${P}-plane ${P}-${g.key}" data-geo="${g.key}" viewBox="0 0 ${g.W} ${g.H}" role="group" aria-label="${esc(ariaPlane(s))}">${svg(s, g)}</svg>`).join("\n")}
<div class="${P}-readout" data-part="readout" aria-live="polite">${readout(s)}</div>
<figcaption>Shaded: every (c, n₀) with 0 ≤ f(n) ≤ c·g(n) for all n ≥ n₀, found by an exact search over n for each c in steps of 0.1. Click the plane to test a pair. f and g are polynomials in n with integer coefficients, up to n³.</figcaption>
</figure>`;
}

export { ariaPlane, cText };
