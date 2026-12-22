// Markup for the eigenvalue orbit. The build renders the default matrix, so
// the page shows the finished figure before any script runs; the client
// redraws the three panels from these functions as the reader drags the
// eigenvalues, the eigenvector directions or the starting vector.

import { num } from "../../shared/format";
import { DEFAULT, DEFAULT_X0, FLOOR, matrix, rate, run, separate, skewDeg, STEPS, type Run, type Spectrum, type Vec } from "./model";

export interface State {
  s: Spectrum;
  x0: Vec;
  /** In a complex pair, which handle (0 or 1) sits at a + bi. */
  upper: 0 | 1;
}

export const initialState = (): State => ({ s: { ...DEFAULT }, x0: [...DEFAULT_X0] as Vec, upper: 0 });

/** Below this imaginary part a dragged eigenvalue snaps onto the real axis. */
export const SNAP = 0.06;
export const LIM = 1.5;
/** A real eigenvalue within this of the other's modulus snaps onto it. */
export const TIE_SNAP = 0.025;
const clampL = (v: number) => Math.max(-LIM, Math.min(LIM, v));

/** Moves eigenvalue handle i to re + i im, keeping a real matrix: a complex eigenvalue brings its conjugate. */
export function dragLambda(st: State, i: 0 | 1, re: number, im: number): State {
  const x = clampL(re);
  const y = clampL(im);
  const s = { ...st.s };
  if (Math.abs(y) < SNAP) {
    if (s.kind === "real") {
      // Snap onto |lambda_1| = |lambda_2| when close, so the no-gap cases can be reached by hand.
      const other = i === 0 ? s.l2 : s.l1;
      const m = Math.abs(other);
      const v = m > 0.05 && Math.abs(Math.abs(x) - m) < TIE_SNAP ? Math.sign(x || 1) * m : x;
      if (i === 0) s.l1 = v;
      else s.l2 = v;
    } else {
      s.kind = "real";
      s.l1 = x;
      s.l2 = x;
    }
    return { ...st, s };
  }
  s.kind = "complex";
  s.a = x;
  s.b = Math.abs(y);
  return { ...st, s, upper: (y > 0 ? i : 1 - i) as 0 | 1 };
}

/** Where eigenvalue handle i sits in the complex plane. */
export function lambdaAt(st: State, i: 0 | 1): Vec {
  const s = st.s;
  if (s.kind === "real") return [i === 0 ? s.l1 : s.l2, 0];
  return [s.a, i === st.upper ? s.b : -s.b];
}

/** Turns eigenvector direction i to angle t, keeping the two directions apart. */
export function turnVector(st: State, i: 0 | 1, t: number): State {
  const s = { ...st.s };
  if (i === 0) {
    s.t1 = t;
    s.t2 = separate(t, s.t2);
  } else s.t2 = separate(s.t1, t);
  return { ...st, s };
}

// ---- Geometry of the two square panels: [-1.7, 1.7] in both directions.

export const P = 300;
const R = 1.7;
export const K = P / (2 * R);
export const sx = (x: number): number => P / 2 + x * K;
export const sy = (y: number): number => P / 2 - y * K;
export const fromScreen = (x: number, y: number): Vec => [(x - P / 2) / K, (P / 2 - y) / K];

const f = (v: number) => v.toFixed(1);
const sub = ["₁", "₂"];

function lambdaLabel(st: State, i: 0 | 1): string {
  const [re, im] = lambdaAt(st, i);
  return im === 0 ? num(re, 2) : `${num(re, 2)} ${im > 0 ? "+" : "−"} ${num(Math.abs(im), 2)}i`;
}

function handle(attrs: string, x: number, y: number, cls: string, label: string, aria: string, live: boolean): string {
  const focus = live ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`;
  return `<g class="eigen-orbit-handle ${cls}" ${attrs} ${focus} role="slider" aria-label="${aria}" aria-valuetext="${label}"><circle class="eigen-orbit-hit" cx="${f(x)}" cy="${f(y)}" r="16"/><circle class="eigen-orbit-knob" cx="${f(x)}" cy="${f(y)}" r="7"/></g>`;
}

export function complexPanel(st: State, live = true): string {
  const s = st.s;
  const parts: string[] = [];
  parts.push(
    `<line class="eigen-orbit-axis" x1="0" y1="${sy(0)}" x2="${P}" y2="${sy(0)}"/>`,
    `<line class="eigen-orbit-axis" x1="${sx(0)}" y1="0" x2="${sx(0)}" y2="${P}"/>`,
    `<circle class="eigen-orbit-unit" cx="${sx(0)}" cy="${sy(0)}" r="${K}"/>`,
    `<text class="eigen-orbit-tick" x="${f(sx(1) + 3)}" y="${f(sy(0) + 13)}">1</text>`,
    `<text class="eigen-orbit-tick" x="${f(sx(-1) - 3)}" y="${f(sy(0) + 13)}" text-anchor="end">−1</text>`,
    `<text class="eigen-orbit-tick" x="${f(sx(0) + 4)}" y="${f(sy(1) - 3)}">i</text>`,
    `<text class="eigen-orbit-title" x="8" y="18">eigenvalues</text>`,
  );
  // Dashed circle at the dominant modulus: the other eigenvalue inside it means convergence.
  const m = s.kind === "real" ? Math.max(Math.abs(s.l1), Math.abs(s.l2)) : Math.hypot(s.a, s.b);
  if (m > 1e-6) parts.push(`<circle class="eigen-orbit-dom" cx="${sx(0)}" cy="${sy(0)}" r="${f(m * K)}"/>`);
  for (const i of [0, 1] as const) {
    const [re, im] = lambdaAt(st, i);
    const x = sx(re);
    const y = sy(im);
    parts.push(handle(`data-lambda="${i}"`, x, y, `eigen-orbit-s${i}`, lambdaLabel(st, i), `Eigenvalue lambda ${i + 1}. Arrow keys move it; off the real axis it brings its conjugate.`, live));
    parts.push(`<text class="eigen-orbit-hlabel eigen-orbit-t${i}" x="${f(x + 10)}" y="${f(y + (i === 0 ? -9 : 17))}">λ${sub[i]}</text>`);
  }
  return `<svg class="eigen-orbit-panel" viewBox="0 0 ${P} ${P}" role="group" aria-label="Complex plane with the two eigenvalues and the unit circle">${parts.join("")}</svg>`;
}

export function phasePanel(st: State, r: Run, live = true): string {
  const s = st.s;
  const parts: string[] = [];
  parts.push(
    `<line class="eigen-orbit-axis" x1="0" y1="${sy(0)}" x2="${P}" y2="${sy(0)}"/>`,
    `<line class="eigen-orbit-axis" x1="${sx(0)}" y1="0" x2="${sx(0)}" y2="${P}"/>`,
    `<circle class="eigen-orbit-unit" cx="${sx(0)}" cy="${sy(0)}" r="${K}"/>`,
    `<text class="eigen-orbit-title" x="8" y="18">phase plane</text>`,
  );
  // Eigenvector lines (or, for a complex pair, the columns of P).
  const ts = [s.t1, s.t2];
  for (const i of [0, 1] as const) {
    const c = Math.cos(ts[i]);
    const n = Math.sin(ts[i]);
    parts.push(`<line class="eigen-orbit-vec eigen-orbit-v${i}${s.kind === "complex" ? " eigen-orbit-pcol" : ""}" x1="${f(sx(-2 * c))}" y1="${f(sy(-2 * n))}" x2="${f(sx(2 * c))}" y2="${f(sy(2 * n))}"/>`);
  }
  // The unnormalized orbit A^k x0, while it stays in view.
  const pts: string[] = [];
  for (const y of r.raw) {
    pts.push(`${f(sx(y[0]))},${f(sy(y[1]))}`);
    if (Math.hypot(y[0], y[1]) > 2.6) break;
  }
  if (pts.length > 1) parts.push(`<polyline class="eigen-orbit-raw" points="${pts.join(" ")}"/>`);
  // Normalized iterates on the unit circle, fading with k.
  r.xs.forEach((x, k) => {
    if (k === 0) return;
    const o = Math.max(0.15, 1 - k / 14);
    parts.push(`<circle class="eigen-orbit-iter" cx="${f(sx(x[0]))}" cy="${f(sy(x[1]))}" r="${k < 4 ? 4.5 : 3.5}" fill-opacity="${o.toFixed(2)}"/>`);
  });
  for (const k of [1, 2, 3]) {
    const x = r.xs[k];
    parts.push(`<text class="eigen-orbit-klabel" x="${f(sx(x[0] * 1.17))}" y="${f(sy(x[1] * 1.17) + 4)}" text-anchor="middle">${k}</text>`);
  }
  // Handles: eigenvector directions at radius 1.4, the start on the unit circle.
  for (const i of [0, 1] as const) {
    const x = sx(1.4 * Math.cos(ts[i]));
    const y = sy(1.4 * Math.sin(ts[i]));
    const word = s.kind === "complex" ? `Column ${i + 1} of P` : `Eigenvector v${i + 1}`;
    const deg = Math.round(((((ts[i] * 180) / Math.PI) % 180) + 180) % 180);
    parts.push(handle(`data-vec="${i}"`, x, y, `eigen-orbit-s${i}`, `${deg}°`, `${word} direction. Arrow keys turn it.`, live));
    parts.push(`<text class="eigen-orbit-hlabel eigen-orbit-t${i}" x="${f(x + 11)}" y="${f(y - 9)}">${s.kind === "complex" ? `p${sub[i]}` : `v${sub[i]}`}</text>`);
  }
  const x0 = r.xs[0];
  const deg0 = Math.round((((Math.atan2(x0[1], x0[0]) * 180) / Math.PI) + 360) % 360);
  parts.push(handle(`data-start="1"`, sx(x0[0]), sy(x0[1]), "eigen-orbit-x0", `${deg0}°`, "Starting vector x0. Arrow keys turn it.", live));
  parts.push(`<text class="eigen-orbit-hlabel" x="${f(sx(x0[0]) - 10)}" y="${f(sy(x0[1]) - 10)}" text-anchor="end">x₀</text>`);
  return `<svg class="eigen-orbit-panel" viewBox="0 0 ${P} ${P}" role="group" aria-label="Phase plane with the eigenvector directions, the starting vector and the power iterates">${parts.join("")}</svg>`;
}

// ---- The log chart of the two errors per step.

export const CW = 460;
export const CH = 170;
const CM = { l: 40, r: 10, t: 12, b: 28 };
const cx = (k: number) => CM.l + (k / STEPS) * (CW - CM.l - CM.r);
const LOG_TOP = 1;
const LOG_BOT = -16;
const cy = (e: number) => {
  const l = Math.log10(Math.max(e, FLOOR));
  return CM.t + ((LOG_TOP - Math.min(LOG_TOP, l)) / (LOG_TOP - LOG_BOT)) * (CH - CM.t - CM.b);
};

function series(e: number[], cls: string): string {
  return `<polyline class="${cls}" points="${e.map((v, k) => `${f(cx(k))},${f(cy(v))}`).join(" ")}"/>`;
}

export function chart(st: State, r: Run): string {
  const parts: string[] = [];
  for (const l of [0, -4, -8, -12, -16]) {
    const y = cy(10 ** l);
    parts.push(`<line class="eigen-orbit-grid" x1="${CM.l}" x2="${CW - CM.r}" y1="${f(y)}" y2="${f(y)}"/>`, `<text class="eigen-orbit-tick" x="${CM.l - 5}" y="${f(y + 3.5)}" text-anchor="end">${l === 0 ? "1" : `1e${l}`}</text>`);
  }
  for (let k = 0; k <= STEPS; k += 10) parts.push(`<text class="eigen-orbit-tick" x="${f(cx(k))}" y="${CH - 12}" text-anchor="middle">${k}</text>`);
  parts.push(`<text class="eigen-orbit-tick" x="${CW - CM.r}" y="${CH - 1}" text-anchor="end">step k</text>`);
  if (r.angleErr && r.rhoErr) {
    const e0 = r.angleErr[0];
    const q0 = r.rhoErr[0];
    if (!r.tie && r.r > 0) {
      parts.push(series(r.angleErr.map((_, k) => e0 * r.r ** k), "eigen-orbit-ref eigen-orbit-c0"));
      parts.push(series(r.rhoErr.map((_, k) => q0 * r.r ** (2 * k)), "eigen-orbit-ref eigen-orbit-c1"));
    }
    parts.push(series(r.angleErr, "eigen-orbit-line eigen-orbit-c0"), series(r.rhoErr, "eigen-orbit-line eigen-orbit-c1"));
  } else {
    parts.push(`<text class="eigen-orbit-key" x="${(CW + CM.l) / 2}" y="${CH / 2 - 4}" text-anchor="middle">A complex pair has no real eigenvector,</text><text class="eigen-orbit-key" x="${(CW + CM.l) / 2}" y="${CH / 2 + 12}" text-anchor="middle">so there is no error to plot.</text>`);
  }
  return `<svg class="eigen-orbit-chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Errors of power iteration per step, on a log scale">${parts.join("")}</svg>`;
}

// ---- The sentence under the chart.

export function readout(st: State, r: Run): string {
  const s = st.s;
  const a = matrix(s);
  const mat = `A = [${num(a[0], 2)} ${num(a[1], 2)}; ${num(a[2], 2)} ${num(a[3], 2)}]`;
  if (s.kind === "complex") {
    const mod = Math.hypot(s.a, s.b);
    const arg = (Math.atan2(s.b, s.a) * 180) / Math.PI;
    const tail = r.rho.slice(10);
    const lo = Math.min(...tail);
    const hi = Math.max(...tail);
    const rq =
      hi - lo < 1e-9
        ? `the Rayleigh quotient stays at Re λ = ${num(lo, 3)}, which is not an eigenvalue`
        : `the Rayleigh quotient keeps oscillating between ${num(lo, 3)} and ${num(hi, 3)}`;
    return `${mat}. λ = ${num(s.a, 2)} ± ${num(s.b, 2)}i, both of modulus ${num(mod, 2)}. The normalized iterate turns by an angle that averages ${num(arg, 0)}° per step and never settles, and ${rq}.`;
  }
  const skew = skewDeg(s);
  const vecs = skew > 89.95 ? "orthogonal eigenvectors" : `eigenvectors ${num(skew, 1)}° apart`;
  if (r.tie) {
    const flip = Math.sign(s.l1) !== Math.sign(s.l2) ? " with λ₂ = −λ₁ the iterate alternates between two directions" : " with λ₁ = λ₂ every vector is an eigenvector";
    return `${mat}, ${vecs}. |λ₁| = |λ₂|, so there is no gap: the component along the second eigenvector never decays, and${flip}. Error to v₁ after ${STEPS} steps: ${num(r.angleErr![STEPS], 3)}.`;
  }
  const ra = rate(r.angleErr);
  const rr = rate(r.rhoErr);
  const meas = (v: number | null) => (v === null ? "too fast to measure" : `×${num(v, 3)}`);
  return `${mat}, ${vecs}, r = ${num(r.r, 3)}. Measured per step: angle error ${meas(ra)} (r = ${num(r.r, 3)}), eigenvalue error ${meas(rr)} (r² = ${num(r.r * r.r, 3)}).`;
}

/** The chart's key, in HTML so it wraps on a phone. */
export function key(r: Run): string {
  if (!r.angleErr) return `<span class="eigen-orbit-keyitem">&nbsp;</span>`;
  const v = sub[r.dom ?? 0];
  return [
    `<span class="eigen-orbit-keyitem"><i class="eigen-orbit-sw eigen-orbit-k0"></i>sin of the angle from xₖ to v${v}</span>`,
    `<span class="eigen-orbit-keyitem"><i class="eigen-orbit-sw eigen-orbit-k1"></i>|ρₖ − λ${v}|, Rayleigh quotient error</span>`,
    `<span class="eigen-orbit-keyitem"><i class="eigen-orbit-sw eigen-orbit-kd"></i>slopes rᵏ and r²ᵏ</span>`,
  ].join("");
}

export function render(): string {
  const st = initialState();
  const r = run(st.s, st.x0);
  return [
    `<figure class="eigen-orbit">`,
    `<div class="eigen-orbit-panels">`,
    `<div data-part="complex">${complexPanel(st, false)}</div>`,
    `<div data-part="phase">${phasePanel(st, r, false)}</div>`,
    `</div>`,
    `<div data-part="chart">${chart(st, r)}</div>`,
    `<p class="eigen-orbit-key" data-part="key">${key(r)}</p>`,
    `<p class="eigen-orbit-readout" data-part="readout" aria-live="polite">${readout(st, r)}</p>`,
    `<figcaption>Left: drag λ₁ and λ₂; off the real axis an eigenvalue brings its conjugate, and the dashed circle marks the larger modulus. Right: drag the eigenvector directions v₁, v₂ and the start x₀. Dots are the normalized power iterates x₁, x₂, … (fading with k); the gray path is A<sup>k</sup>x₀ before normalization. Computed in double precision in the page.</figcaption>`,
    `</figure>`,
  ].join("");
}
