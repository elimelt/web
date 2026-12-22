// The RC scope's model. The input is a sampled waveform (the reader's
// sketch) that repeats with period T. Between samples it is taken as a
// straight line, and dV/dt = (Vin − V)/RC is integrated exactly over each
// interval, so the output carries no step-size error beyond that
// interpolation. The output shown is the periodic steady state: the solution
// that returns to its starting value after one period.

export const N = 500;
/** The screen's time window, which is also the period of the repeating input, in seconds. */
export const T = 5e-3;
export const DT = T / N;
export const V_MAX = 2;

export const R_VALUES = [220, 470, 1000, 2200, 4700, 10000, 22000];
export const C_VALUES = [10e-9, 22e-9, 47e-9, 100e-9, 220e-9, 470e-9, 1e-6];

/**
 * One exact step of the RC equation over an interval of length h with the
 * input going linearly from u0 to u1. It is a convex combination of y0, u0
 * and u1, so the output never leaves the input's range.
 */
export function step(y0: number, u0: number, u1: number, h: number, tau: number): number {
  const a = Math.exp(-h / tau);
  // (1 − a)·τ/h, computed stably for small h/τ.
  const x = h / tau;
  const k = x < 1e-6 ? 1 - x / 2 : -Math.expm1(-x) / x;
  const c = 1 - k;
  return a * y0 + (1 - a - c) * u0 + c * u1;
}

/** The response to samples u[0..n−1] from initial value y0, one value per sample. */
export function respond(u: number[], h: number, tau: number, y0: number): number[] {
  const y = [y0];
  for (let i = 1; i < u.length; i++) y.push(step(y[i - 1], u[i - 1], u[i], h, tau));
  return y;
}

/** The periodic steady state for one period of samples u (u[N] is taken to equal u[0]). */
export function periodic(u: number[], h: number, tau: number): number[] {
  const n = u.length;
  // y_n = A·y_0 + B; run from 0 to find B, then solve y_0 = A·y_0 + B.
  let y = 0;
  for (let i = 0; i < n; i++) y = step(y, u[i], u[(i + 1) % n], h, tau);
  const A = Math.exp((-h * n) / tau);
  const y0 = y / (1 - A);
  const out = [y0];
  for (let i = 1; i < n; i++) out.push(step(out[i - 1], u[i - 1], u[i], h, tau));
  return out;
}

/** Discrete Fourier coefficient of bin k, scaled so a cosine of amplitude A gives magnitude A. */
export function dft(u: number[], k: number): { re: number; im: number } {
  const n = u.length;
  let re = 0;
  let im = 0;
  for (let i = 0; i < n; i++) {
    const w = (2 * Math.PI * k * i) / n;
    re += u[i] * Math.cos(w);
    im -= u[i] * Math.sin(w);
  }
  return { re: (2 * re) / n, im: (2 * im) / n };
}

/** The non-DC bin with the largest amplitude, or 0 for a constant input. */
export function dominant(u: number[]): number {
  let best = 0;
  let bestMag = 1e-9;
  for (let k = 1; k <= u.length / 2; k++) {
    const { re, im } = dft(u, k);
    const mag = Math.hypot(re, im);
    if (mag > bestMag * (1 + 1e-9)) {
      best = k;
      bestMag = mag;
    }
  }
  return best;
}

/** The phasor gain of the low-pass at angular frequency w: 1/(1 + jωRC). */
export function gain(w: number, tau: number): { mag: number; phase: number } {
  return { mag: 1 / Math.sqrt(1 + (w * tau) ** 2), phase: -Math.atan(w * tau) };
}

export interface Analysis {
  out: number[];
  k: number;
  f: number;
  formula: { mag: number; phase: number };
  measured: { mag: number; phase: number } | null;
}

export function analyse(u: number[], tau: number): Analysis {
  const out = periodic(u, DT, tau);
  const k = dominant(u);
  const f = k / T;
  const formula = gain(2 * Math.PI * f, tau);
  let measured = null;
  if (k) {
    const x = dft(u, k);
    const y = dft(out, k);
    const den = x.re * x.re + x.im * x.im;
    const re = (y.re * x.re + y.im * x.im) / den;
    const im = (y.im * x.re - y.re * x.im) / den;
    measured = { mag: Math.hypot(re, im), phase: Math.atan2(im, re) };
  }
  return { out, k, f, formula, measured };
}

// ---- Input shapes the reader can start from.

const clampV = (v: number) => Math.max(-V_MAX, Math.min(V_MAX, v));

export const shapes: Record<string, { label: string; make: () => number[] }> = {
  sine: { label: "1 kHz sine", make: () => Array.from({ length: N }, (_, i) => 1.5 * Math.sin((2 * Math.PI * 1000 * i * DT))) },
  square: { label: "400 Hz square", make: () => Array.from({ length: N }, (_, i) => (Math.floor((i * DT * 400 * 2) % 2) === 0 ? 1.5 : -1.5)) },
  zero: { label: "Clear", make: () => new Array(N).fill(0) },
};

/** Draws a straight stroke into the samples from (i0, v0) to (i1, v1). */
export function stroke(u: number[], i0: number, v0: number, i1: number, v1: number): number[] {
  const out = [...u];
  const a = Math.max(0, Math.min(N - 1, Math.round(i0)));
  const b = Math.max(0, Math.min(N - 1, Math.round(i1)));
  if (a === b) {
    out[a] = clampV(v1);
    return out;
  }
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  for (let i = lo; i <= hi; i++) {
    const t = (i - a) / (b - a);
    out[i] = clampV(v0 + (v1 - v0) * t);
  }
  return out;
}
