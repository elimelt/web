// The photo figure's model: the network of the note's
// segmentation section, built on a grayscale image, and its minimum cut by
// push-relabel. Following Boykov and Jolly (2001):
//
// - a_i, the capacity of (s, i), is the cost of labelling pixel i background:
//   -ln P(I_i | background), from a histogram of the background seeds;
// - b_i, the capacity of (i, t), is the cost of labelling it foreground:
//   -ln P(I_i | foreground), from the foreground seeds;
// - p_ij = lambda * exp(-(I_i - I_j)^2 / (2 sigma^2)) for 4-neighbours, with
//   sigma^2 the mean squared neighbour difference, the same smoothness term as
//   the note's segmentation benchmark instances;
// - seed pixels are hard constraints: a_i = K, b_i = 0 for a foreground seed.
//
// Capacities are rounded to integers so the max flow is exact. Nothing here
// touches the DOM, so the build, the browser and the tests run the same code.

export const BINS = 16;
/** Units per nat for the data and smoothness terms. */
export const SCALE = 10;
export const HARD = 1e9;

export interface Image {
  w: number;
  h: number;
  /** Row-major intensities 0-255. */
  px: ArrayLike<number>;
}

export interface Capacities {
  w: number;
  h: number;
  a: Float64Array;
  b: Float64Array;
  /** right[i] joins pixel i and i + 1 (0 on the last column); down[i] joins i and i + w. */
  right: Float64Array;
  down: Float64Array;
}

/** Seed labels per pixel: 0 none, 1 foreground, 2 background. */
export type Seeds = Uint8Array;

export const bin = (v: number): number => Math.min(BINS - 1, Math.floor((v * BINS) / 256));

/** Add-one smoothed histogram of the seeded pixels with the given label. */
export function histogram(img: Image, seeds: Seeds, label: 1 | 2): number[] {
  const counts = new Array(BINS).fill(1);
  for (let i = 0; i < seeds.length; i++) if (seeds[i] === label) counts[bin(img.px[i])] += 1;
  const total = counts.reduce((s, c) => s + c, 0);
  return counts.map((c) => c / total);
}

export function sigma2(img: Image): number {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const i = y * img.w + x;
      if (x + 1 < img.w) {
        sum += (img.px[i] - img.px[i + 1]) ** 2;
        n++;
      }
      if (y + 1 < img.h) {
        sum += (img.px[i] - img.px[i + img.w]) ** 2;
        n++;
      }
    }
  return sum / n || 1;
}

export function capacities(img: Image, seeds: Seeds, lambda: number): Capacities {
  const { w, h } = img;
  const N = w * h;
  const pf = histogram(img, seeds, 1);
  const pb = histogram(img, seeds, 2);
  const a = new Float64Array(N);
  const b = new Float64Array(N);
  const right = new Float64Array(N);
  const down = new Float64Array(N);
  const s2 = sigma2(img);
  const smooth = (u: number, v: number) => Math.round(SCALE * lambda * Math.exp(-((img.px[u] - img.px[v]) ** 2) / (2 * s2)));
  for (let i = 0; i < N; i++) {
    const k = bin(img.px[i]);
    if (seeds[i] === 1) {
      a[i] = HARD;
      b[i] = 0;
    } else if (seeds[i] === 2) {
      a[i] = 0;
      b[i] = HARD;
    } else {
      a[i] = Math.round(-SCALE * Math.log(pb[k]));
      b[i] = Math.round(-SCALE * Math.log(pf[k]));
    }
    const x = i % w;
    if (x + 1 < w) right[i] = smooth(i, i + 1);
    if (i + w < N) down[i] = smooth(i, i + w);
  }
  return { w, h, a, b, right, down };
}

export interface Cut {
  /** Max-flow value. */
  flow: number;
  /** 1 for pixels on the source side (foreground, A). */
  fg: Uint8Array;
}

/**
 * Max flow by FIFO push-relabel with global relabelling (Goldberg and Tarjan
 * 1988), first phase only: it ends with a maximum preflow, whose value is the
 * max-flow value. The cut returned is the set of pixels from which t cannot
 * be reached in the residual network, the source side of a minimum cut.
 */
export function minCut(c: Capacities): Cut {
  const { w, h } = c;
  const N = w * h;
  const n = N + 2;
  const s = N;
  const t = N + 1;
  // Arc arrays: each undirected pixel pair is one arc pair with capacity in both directions.
  let m = 0;
  const maxArcs = 2 * (2 * N + 2 * N);
  const to = new Int32Array(maxArcs);
  const res = new Float64Array(maxArcs);
  const next = new Int32Array(maxArcs);
  const first = new Int32Array(n).fill(-1);
  const add = (u: number, v: number, cuv: number, cvu: number) => {
    to[m] = v;
    res[m] = cuv;
    next[m] = first[u];
    first[u] = m++;
    to[m] = u;
    res[m] = cvu;
    next[m] = first[v];
    first[v] = m++;
  };
  for (let i = 0; i < N; i++) {
    if (c.a[i] > 0) add(s, i, c.a[i], 0);
    if (c.b[i] > 0) add(i, t, c.b[i], 0);
    if (c.right[i] > 0) add(i, i + 1, c.right[i], c.right[i]);
    if (c.down[i] > 0) add(i, i + w, c.down[i], c.down[i]);
  }
  const excess = new Float64Array(n);
  const height = new Int32Array(n);
  const current = new Int32Array(n);
  const queue = new Int32Array(n);
  const inQueue = new Uint8Array(n);
  let qh = 0;
  let qt = 0;
  let qn = 0;
  const push = (v: number) => {
    queue[qt] = v;
    qt = (qt + 1) % n;
    qn++;
    inQueue[v] = 1;
  };
  const bfs = new Int32Array(n);
  const globalRelabel = () => {
    height.fill(n);
    height[t] = 0;
    let head = 0;
    let tail = 0;
    bfs[tail++] = t;
    while (head < tail) {
      const v = bfs[head++];
      for (let e = first[v]; e >= 0; e = next[e]) {
        const u = to[e];
        // u -> v has residual capacity on the reverse of arc e.
        if (res[e ^ 1] > 0 && height[u] === n && u !== s) {
          height[u] = height[v] + 1;
          bfs[tail++] = u;
        }
      }
    }
    height[s] = n;
    for (let v = 0; v < n; v++) current[v] = first[v];
  };
  for (let e = first[s]; e >= 0; e = next[e]) {
    const v = to[e];
    const d = res[e];
    if (d <= 0) continue;
    res[e] -= d;
    res[e ^ 1] += d;
    excess[v] += d;
    excess[s] -= d;
  }
  globalRelabel();
  for (let v = 0; v < N; v++) if (excess[v] > 0 && height[v] < n) push(v);
  let work = 0;
  while (qn > 0) {
    const u = queue[qh];
    qh = (qh + 1) % n;
    qn--;
    inQueue[u] = 0;
    if (height[u] >= n) continue;
    while (excess[u] > 0) {
      let e = current[u];
      if (e < 0) {
        // Relabel.
        let low = 2 * n;
        for (let f = first[u]; f >= 0; f = next[f]) if (res[f] > 0 && height[to[f]] < low) low = height[to[f]];
        height[u] = Math.min(n, low + 1);
        current[u] = first[u];
        if (++work > n) {
          work = 0;
          globalRelabel();
        }
        if (height[u] >= n) break;
        continue;
      }
      const v = to[e];
      if (res[e] > 0 && height[u] === height[v] + 1) {
        const d = Math.min(excess[u], res[e]);
        res[e] -= d;
        res[e ^ 1] += d;
        excess[u] -= d;
        excess[v] += d;
        if (v !== t && v !== s && !inQueue[v] && height[v] < n) push(v);
      } else current[u] = next[e];
    }
  }
  // Pixels that can still reach t in the residual network are background.
  const reach = new Uint8Array(n);
  reach[t] = 1;
  let head = 0;
  let tail = 0;
  bfs[tail++] = t;
  while (head < tail) {
    const v = bfs[head++];
    for (let e = first[v]; e >= 0; e = next[e]) {
      const u = to[e];
      if (!reach[u] && res[e ^ 1] > 0) {
        reach[u] = 1;
        bfs[tail++] = u;
      }
    }
  }
  const fg = new Uint8Array(N);
  for (let i = 0; i < N; i++) fg[i] = reach[i] ? 0 : 1;
  return { flow: excess[t], fg };
}

export interface Terms {
  /** Sum of a_i over background pixels. */
  dataB: number;
  /** Sum of b_j over foreground pixels. */
  dataA: number;
  /** Sum of p_ij over separated neighbour pairs. */
  smooth: number;
  /** Number of separated neighbour pairs. */
  boundary: number;
  fgCount: number;
}

/** The three terms of q'(A, B) for a labelling: the capacity of its cut. */
export function terms(c: Capacities, fg: Uint8Array): Terms {
  const N = c.w * c.h;
  let dataB = 0;
  let dataA = 0;
  let smooth = 0;
  let boundary = 0;
  let fgCount = 0;
  for (let i = 0; i < N; i++) {
    if (fg[i]) {
      dataA += c.b[i];
      fgCount++;
    } else dataB += c.a[i];
    if (i % c.w < c.w - 1 && fg[i] !== fg[i + 1]) {
      smooth += c.right[i];
      boundary++;
    }
    if (i + c.w < N && fg[i] !== fg[i + c.w]) {
      smooth += c.down[i];
      boundary++;
    }
  }
  return { dataB, dataA, smooth, boundary, fgCount };
}

export interface Segmentation {
  caps: Capacities;
  cut: Cut;
  terms: Terms;
}

export function segment(img: Image, seeds: Seeds, lambda: number): Segmentation {
  const caps = capacities(img, seeds, lambda);
  const cut = minCut(caps);
  return { caps, cut, terms: terms(caps, cut.fg) };
}

/** Paints a square brush of the given radius centred on (x, y). */
export function paint(seeds: Seeds, w: number, h: number, x: number, y: number, r: number, label: number): void {
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const X = x + dx;
      const Y = y + dy;
      if (X >= 0 && X < w && Y >= 0 && Y < h) seeds[Y * w + X] = label;
    }
}

/** Paints the straight segment between two pixels, so a fast stroke leaves no gaps. */
export function paintLine(seeds: Seeds, w: number, h: number, from: [number, number], to: [number, number], r: number, label: number): void {
  const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]), 1);
  for (let k = 0; k <= steps; k++) {
    paint(seeds, w, h, Math.round(from[0] + ((to[0] - from[0]) * k) / steps), Math.round(from[1] + ((to[1] - from[1]) * k) / steps), r, label);
  }
}

/**
 * The opening strokes on the 48 x 48 head crop: one foreground stroke down
 * the face and across the hair, background strokes down both edges.
 */
export const PRESET_STROKES: { label: 1 | 2; pts: [number, number][] }[] = [
  { label: 1, pts: [[24, 9], [24, 36]] },
  { label: 1, pts: [[13, 13], [35, 13]] },
  { label: 1, pts: [[17, 25], [31, 25]] },
  { label: 2, pts: [[2, 2], [2, 45], [45, 45], [45, 2], [2, 2]] },
];
/** A stroke on the hair at the right, which the opening strokes leave outside. */
export const HAIR: [[number, number], [number, number]] = [[39, 16], [39, 26]];
export const BRUSH = 1;
export const LAMBDA = 8;

export function presetSeeds(w: number, h: number): Seeds {
  const seeds = new Uint8Array(w * h);
  for (const s of PRESET_STROKES) for (let k = 1; k < s.pts.length; k++) paintLine(seeds, w, h, s.pts[k - 1], s.pts[k], BRUSH, s.label);
  return seeds;
}
