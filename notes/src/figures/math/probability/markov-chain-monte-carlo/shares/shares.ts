// How often tempered walks took each letter of a short message for each other one, from runs.mjs.
// Readings under 1% are left out.

export const MESSAGE = "the train leaves from platform nine at half past seven so pack a warm coat and wait by the clock";
export const SHARES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  a: { a: 0.998 },
  b: { c: 0.668, m: 0.153, b: 0.077, p: 0.023, q: 0.016, w: 0.016, u: 0.013 },
  c: { b: 0.845, c: 0.12, l: 0.02 },
  d: { g: 0.875, d: 0.067, f: 0.024, k: 0.012 },
  e: { e: 1 },
  f: { o: 0.891, f: 0.063, i: 0.016, u: 0.015 },
  h: { h: 0.999 },
  i: { i: 0.965, n: 0.022 },
  k: { y: 0.867, k: 0.12 },
  l: { l: 0.807, r: 0.158, p: 0.014, b: 0.012 },
  m: { d: 0.887, g: 0.054, y: 0.014, m: 0.013, k: 0.012 },
  n: { n: 0.957, d: 0.022, r: 0.012 },
  o: { u: 0.886, o: 0.106 },
  p: { w: 0.376, p: 0.279, f: 0.131, c: 0.107, m: 0.079, b: 0.028 },
  r: { r: 0.805, l: 0.165, n: 0.015, c: 0.011 },
  s: { s: 0.981 },
  t: { t: 0.998 },
  v: { v: 0.899, m: 0.062, p: 0.02 },
  w: { w: 0.497, m: 0.329, p: 0.069, f: 0.046, c: 0.045 },
  y: { k: 0.683, p: 0.116, y: 0.099, f: 0.034, u: 0.029, m: 0.015 },
};
