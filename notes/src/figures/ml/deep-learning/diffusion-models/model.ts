// The arithmetic of this note's figures, free of the DOM: the best guess at a
// clean point, a trained network's guess, and the walk that uses either. Points
// lie flat in one array, x0 y0 x1 y1 ... The scale is the note's: noisy = clean
// + sigma * noise. tiny_diffusion.py and diffusion2d.py do the same in Python.

export type Points = Float64Array;
/** Where the clean point was, for each noisy point. */
export type Guess = (noisy: Points, sigma: number) => Points;

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal draws (Box-Muller). */
export function gaussians(count: number, seed: number): Float64Array {
  const next = random(seed);
  const out = new Float64Array(count);
  for (let i = 0; i < count; i += 2) {
    const r = Math.sqrt(-2 * Math.log(1 - next()));
    const v = 2 * Math.PI * next();
    out[i] = r * Math.cos(v);
    if (i + 1 < count) out[i + 1] = r * Math.sin(v);
  }
  return out;
}

const T = 1000;
/** DDPM's 1,000 noise levels (its linear schedule) on the note's scale. */
export const SIGMAS: Float64Array = (() => {
  const out = new Float64Array(T);
  let kept = 1;
  for (let t = 0; t < T; t++) {
    kept *= 1 - (1e-4 + ((0.02 - 1e-4) * t) / (T - 1));
    out[t] = Math.sqrt((1 - kept) / kept);
  }
  return out;
})();

/** The noise levels of k steps, evenly spaced in t, highest first. */
export function levels(k: number): number[] {
  if (k <= 1) return [SIGMAS[T - 1]];
  // Python's round() sends halves to the even neighbour.
  const even = (x: number) => (Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x));
  return Array.from({ length: k }, (_, i) => SIGMAS[even(i === k - 1 ? 0 : T - 1 - (i * (T - 1)) / (k - 1))]);
}

/** Which of the 1,000 levels is nearest, by ratio. */
export function nearest(sigma: number): number {
  let best = 0;
  for (let t = 1; t < T; t++) if (Math.abs(Math.log(SIGMAS[t] / sigma)) < Math.abs(Math.log(SIGMAS[best] / sigma))) best = t;
  return best;
}

/** How likely each data point is to be the origin of one noisy point; the shares sum to 1. */
export function shares(x: number, y: number, sigma: number, data: Points, width = 0): Float64Array {
  const n = data.length / 2;
  const out = new Float64Array(n);
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    out[i] = (x - data[2 * i]) ** 2 + (y - data[2 * i + 1]) ** 2;
    if (out[i] < least) least = out[i];
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += out[i] = Math.exp((least - out[i]) / (2 * (sigma * sigma + width * width)));
  for (let i = 0; i < n; i++) out[i] /= sum;
  return out;
}

/**
 * The best guess when the data are these points: their average, weighted by
 * shares(). With a width, the best guess when the data are endless draws from
 * round Gaussians of that width around the points.
 */
export function average(data: Points, width = 0): Guess {
  return (noisy, sigma) => {
    const out = new Float64Array(noisy.length);
    const pull = width ? width ** 2 / (width ** 2 + sigma ** 2) : 0;
    for (let p = 0; p < noisy.length; p += 2) {
      const w = shares(noisy[p], noisy[p + 1], sigma, data, width);
      for (let i = 0; i < w.length; i++) {
        out[p] += w[i] * data[2 * i];
        out[p + 1] += w[i] * data[2 * i + 1];
      }
      out[p] += pull * (noisy[p] - out[p]);
      out[p + 1] += pull * (noisy[p + 1] - out[p + 1]);
    }
    return out;
  };
}

/** The eight clusters of the note, scaled to unit variance. */
export const WIDTH = 0.1 / Math.sqrt(2.01);
export const CORNERS: Points = Float64Array.from({ length: 16 }, (_, i) => (2 / Math.sqrt(2.01)) * (i % 2 ? Math.sin : Math.cos)((Math.PI / 4) * (i >> 1)));

/** How many points are within 0.3 of each cluster's centre; practically all of the data is. */
export function landed(x: Points): number[] {
  const out = Array<number>(8).fill(0);
  for (let i = 0; i < x.length; i += 2) {
    const c = corner(x[i], x[i + 1]);
    if (Math.hypot(x[i] - CORNERS[2 * c], x[i + 1] - CORNERS[2 * c + 1]) < 0.3) out[c]++;
  }
  return out;
}

/** One step: towards the guess by the share of the noise that goes. */
export function step(noisy: Points, clean: Points, now: number, then: number): Points {
  return noisy.map((x, i) => clean[i] + (then / now) * (x - clean[i]));
}

export interface Trace {
  sigmas: number[];
  /** guesses[i] was made at sigmas[i], from states[i]. */
  guesses: Points[];
  states: Points[];
}

/** DDIM: from start (already scaled by the first level) down to no noise. */
export function walk(guess: Guess, sigmas: number[], start: Points): Trace {
  const out: Trace = { sigmas, guesses: [], states: [start] };
  sigmas.forEach((now, i) => {
    const x = out.states[i];
    const clean = guess(x, now);
    out.guesses.push(clean);
    out.states.push(step(x, clean, now, sigmas[i + 1] ?? 0));
  });
  return out;
}

/** The same pure noise for every walk with this seed. */
export const noise = (n: number, seed: number, sigma = SIGMAS[T - 1]): Points => gaussians(2 * n, seed).map((z) => z * sigma);

// The trained network: noise = MLP([noisy / sqrt(1 + sigma^2), sin and cos of t]), SiLU.

export interface Weights {
  shapes: number[][];
  /** Little-endian float16, base64: a matrix, its bias, the next matrix ... */
  weights: string[];
}

function halves(text: string): Float64Array {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return Float64Array.from({ length: bytes.length / 2 }, (_, i) => {
    const h = bytes[2 * i] | (bytes[2 * i + 1] << 8);
    const e = (h >> 10) & 31;
    const m = (h & 1023) / 1024;
    return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m) : 2 ** -14 * m);
  });
}

const FREQS = 16;

/** The network's own output, for points on DDPM's scale. */
export function predictNoise(w: Weights): (x: Points, t: number) => Points {
  const a = w.weights.map(halves);
  return (x, t) => {
    const out = new Float64Array(x.length);
    for (let p = 0; p < x.length; p += 2) {
      let h = new Float64Array(2 + 2 * FREQS);
      h[0] = x[p];
      h[1] = x[p + 1];
      for (let j = 0; j < FREQS; j++) {
        const angle = t * Math.exp((-Math.log(1e4) * j) / FREQS);
        h[2 + j] = Math.sin(angle);
        h[2 + FREQS + j] = Math.cos(angle);
      }
      for (let l = 0; l < a.length; l += 2) {
        const next = Float64Array.from(a[l + 1]);
        for (let i = 0; i < h.length; i++) for (let o = 0; o < next.length; o++) next[o] += h[i] * a[l][i * next.length + o];
        h = l + 2 < a.length ? next.map((z) => z / (1 + Math.exp(-z))) : next;
      }
      out[p] = h[0];
      out[p + 1] = h[1];
    }
    return out;
  };
}

/** Its guess on the note's scale: noisy - sigma * predicted noise. */
export function network(w: Weights): Guess {
  const predict = predictNoise(w);
  return (noisy, sigma) => {
    const t = SIGMAS.indexOf(sigma);
    if (t < 0) throw new Error(`the network was not trained at sigma ${sigma}`);
    const e = predict(noisy.map((v) => v / Math.sqrt(1 + sigma * sigma)), t);
    return noisy.map((v, i) => v - sigma * e[i]);
  };
}

/** Guidance: past the wanted data's guess, away from the guess over everything. */
export function guided(wanted: Guess, everything: Guess, weight: number): Guess {
  return (noisy, sigma) => {
    const all = everything(noisy, sigma);
    return wanted(noisy, sigma).map((v, i) => (1 + weight) * v - weight * all[i]);
  };
}

/** Which of the eight corners each point is nearest to, 0 on the right and counting anticlockwise. */
export const corner = (x: number, y: number): number => (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8;

export const flat = (points: number[][], n = points.length): Points => Float64Array.from(points.slice(0, n).flat());
export const radius = (x: Points): number => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / (x.length / 2));
