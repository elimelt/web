// The receptive-field stack's model: a stack of convolution and pooling
// layers, each with a square kernel, a stride and a dilation, and no padding.
// For one output unit it counts, for every input pixel, the number of paths
// through the stack that connect the two. With every kernel weight set to 1
// that count is exactly the gradient of the unit with respect to the pixel,
// which is what Luo et al. (2016) call the effective receptive field.
//
// The kernels are square and act the same way along both axes, so the 2D
// count factors into the product of two 1D counts; the model computes the 1D
// count and the figure takes the outer product. Nothing here touches the DOM.

export type Kind = "conv" | "pool";

export interface Layer {
  kind: Kind;
  k: number;
  s: number;
  d: number;
}

export const MAX_LAYERS = 7;
export const KERNELS = [1, 2, 3, 5, 7];
export const STRIDES = [1, 2, 3];
export const DILATIONS = [1, 2, 3, 4];
/** Width and height of the input image in pixels. */
export const INPUT = 40;

export const DEFAULT_STACK: Layer[] = [
  { kind: "conv", k: 3, s: 1, d: 1 },
  { kind: "conv", k: 3, s: 1, d: 1 },
  { kind: "pool", k: 2, s: 2, d: 1 },
  { kind: "conv", k: 3, s: 1, d: 1 },
];

export interface Row {
  /** Receptive field after this layer, in input pixels (one side). */
  r: number;
  /** Distance in input pixels between neighbouring units of this layer. */
  j: number;
  /** Units along one side of this layer's output, with no padding. */
  n: number;
}

/** Span of a dilated kernel: d (k - 1) + 1 taps from first to last. */
export const span = (l: Layer): number => l.d * (l.k - 1) + 1;

/** The closed-form recurrence r_l = r_{l-1} + (k_l - 1) d_l j_{l-1}, j_l = j_{l-1} s_l, and the output size. */
export function rows(stack: Layer[], input = INPUT): Row[] {
  const out: Row[] = [];
  let r = 1;
  let j = 1;
  let n = input;
  for (const l of stack) {
    r += (l.k - 1) * l.d * j;
    j *= l.s;
    n = n >= span(l) ? Math.floor((n - span(l)) / l.s) + 1 : 0;
    out.push({ r, j, n });
  }
  return out;
}

/** Output size along one side after the whole stack (0 if the input is too small). */
export const outputSize = (stack: Layer[], input = INPUT): number => (stack.length ? rows(stack, input)[stack.length - 1].n : input);

/**
 * Paths from each input position to output unit `unit` along one axis.
 * Walks backward: a unit at index i of layer l reads inputs s i + d t of
 * layer l - 1 for t = 0 .. k - 1, so its count is added to each of them.
 */
export function paths1d(stack: Layer[], unit: number, input = INPUT): number[] {
  const sizes = [input, ...rows(stack, input).map((r) => r.n)];
  let counts = new Array<number>(sizes[sizes.length - 1]).fill(0);
  counts[unit] = 1;
  for (let l = stack.length - 1; l >= 0; l--) {
    const { k, s, d } = stack[l];
    const below = new Array<number>(sizes[l]).fill(0);
    for (let i = 0; i < counts.length; i++) {
      if (!counts[i]) continue;
      for (let t = 0; t < k; t++) below[s * i + d * t] += counts[i];
    }
    counts = below;
  }
  return counts;
}

export interface Field {
  /** Paths per input pixel along one axis; the 2D count is cx[x] * cy[y]. */
  cx: number[];
  cy: number[];
  /** First and last input index with a nonzero count, per axis. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  total: number;
  max: number;
  /** Pixels inside the bounding box that no path reaches. */
  holes: number;
  /** Share of all paths that land in the central half (by side) of the bounding box. */
  centre: number;
}

const bounds = (c: number[]): [number, number] => {
  const lo = c.findIndex((v) => v > 0);
  let hi = c.length - 1;
  while (hi > 0 && !c[hi]) hi--;
  return [lo, hi];
};

export function field(stack: Layer[], ux: number, uy: number, input = INPUT): Field {
  const cx = paths1d(stack, ux, input);
  const cy = paths1d(stack, uy, input);
  const [x0, x1] = bounds(cx);
  const [y0, y1] = bounds(cy);
  const sum = (c: number[]) => c.reduce((a, b) => a + b, 0);
  const total = sum(cx) * sum(cy);
  const max = Math.max(...cx) * Math.max(...cy);
  const zx = cx.slice(x0, x1 + 1).filter((v) => !v).length;
  const zy = cy.slice(y0, y1 + 1).filter((v) => !v).length;
  const wx = x1 - x0 + 1;
  const wy = y1 - y0 + 1;
  // A pixel is a hole if either axis count is zero there.
  const holes = wx * wy - (wx - zx) * (wy - zy);
  // Central half: the middle wx/2 by wy/2 pixels of the box.
  const mid = (c: number[], lo: number, w: number) => {
    const a = lo + Math.floor(w / 4);
    const b = lo + Math.floor((3 * w) / 4);
    let s = 0;
    for (let i = a; i < b; i++) s += c[i];
    return s;
  };
  const centre = w4(wx) && w4(wy) ? (mid(cx, x0, wx) * mid(cy, y0, wy)) / total : 1;
  return { cx, cy, x0, x1, y0, y1, total, max, holes, centre };
}

const w4 = (w: number) => w >= 4;

/** Clamp a stack to the allowed values, so a restored form or a bad prop cannot break the model. */
export function sanitize(stack: Layer[]): Layer[] {
  const pick = (v: number, allowed: number[], dflt: number) => (allowed.includes(v) ? v : dflt);
  return stack.slice(0, MAX_LAYERS).map((l) => ({
    kind: l.kind === "pool" ? "pool" : "conv",
    k: pick(l.k, KERNELS, 3),
    s: pick(l.s, STRIDES, 1),
    d: l.kind === "pool" ? 1 : pick(l.d, DILATIONS, 1),
  }));
}

/** Parses a prop such as "c3,c3,p2/2,c3d2": c or p, kernel, optional /stride, optional d dilation. */
export function parseStack(text: string | undefined): Layer[] {
  if (!text) return DEFAULT_STACK.map((l) => ({ ...l }));
  const out: Layer[] = [];
  for (const part of text.split(",")) {
    const m = /^\s*([cp])(\d+)(?:\/(\d+))?(?:d(\d+))?\s*$/.exec(part);
    if (!m) continue;
    const kind: Kind = m[1] === "p" ? "pool" : "conv";
    const k = Number(m[2]);
    out.push({ kind, k, s: m[3] ? Number(m[3]) : kind === "pool" ? k : 1, d: m[4] ? Number(m[4]) : 1 });
  }
  return sanitize(out.length ? out : DEFAULT_STACK);
}
