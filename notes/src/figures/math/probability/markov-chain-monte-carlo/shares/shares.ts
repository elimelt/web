// How often tempered walks took each letter of a short message for each other one, from runs.mjs.
// Readings under 1% are left out.

export const MESSAGE = "the train leaves from platform nine at half past seven so pack a warm coat and wait by the clock";
export const SHARES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  a: { a: 0.999 },
  b: { c: 0.614, m: 0.173, b: 0.103, p: 0.024, w: 0.017, q: 0.016, u: 0.015 },
  c: { b: 0.803, c: 0.159, l: 0.022 },
  d: { g: 0.862, d: 0.074, f: 0.026, k: 0.013 },
  e: { e: 1 },
  f: { o: 0.879, f: 0.067, u: 0.018, i: 0.017 },
  h: { h: 0.998 },
  i: { i: 0.962, n: 0.025 },
  k: { y: 0.826, k: 0.159 },
  l: { l: 0.804, r: 0.157, p: 0.016, b: 0.015 },
  m: { d: 0.874, g: 0.06, y: 0.016, m: 0.014, k: 0.012 },
  n: { n: 0.951, d: 0.026, r: 0.013 },
  o: { u: 0.873, o: 0.119 },
  p: { w: 0.366, p: 0.28, f: 0.126, c: 0.111, m: 0.081, b: 0.034 },
  r: { r: 0.802, l: 0.164, n: 0.018, c: 0.011 },
  s: { s: 0.978 },
  t: { t: 0.997 },
  v: { v: 0.906, m: 0.056, p: 0.019 },
  w: { w: 0.498, m: 0.322, p: 0.067, c: 0.05, f: 0.047 },
  y: { k: 0.629, y: 0.132, p: 0.127, f: 0.039, u: 0.031, m: 0.016 },
};
