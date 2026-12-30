// The small MNIST network trained by content/ml/deep-learning/cnn-mnist/cnn_mnist.py,
// run in JavaScript. The test compares its scores with the ones NumPy recorded.
//
//   image 1x28x28
//   conv1 5x5, 1 -> 8, pad 2,  relu, max pool 2  ->  8x14x14
//   conv2 5x5, 8 -> 16, pad 2, relu, max pool 2  ->  16x7x7
//   linear 784 -> 10

import file from "./weights.json" with { type: "json" };

const bytes = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function unpack(t: { scale: number; data: string }): Float32Array {
  const view = new DataView(bytes(t.data).buffer);
  return Float32Array.from({ length: view.byteLength / 2 }, (_, i) => view.getInt16(2 * i, true) * t.scale);
}

export const N = 28;
export const MAPS1 = 8;
export const MAPS2 = 16;
export const K = 5;
const PAD = 2;

const w = file.weights;
export const W1 = unpack(w.w1);
export const B1 = unpack(w.b1);
const W2 = unpack(w.w2);
const B2 = unpack(w.b2);
const W3 = unpack(w.w3);
const B3 = unpack(w.b3);

export interface Digit {
  label: number;
  image: Float32Array;
  logits: number[];
}
export const DIGITS: Digit[] = file.digits.map((d) => ({ label: d.label, logits: d.logits, image: Float32Array.from(bytes(d.pixels), (v) => v / 255) }));

/** 5x5 filters over an n x n input with zeros around it: [from][n][n] -> [to][n][n]. */
function conv(x: Float32Array, from: number, n: number, wt: Float32Array, b: Float32Array, to: number): Float32Array {
  const out = new Float32Array(to * n * n);
  for (let o = 0; o < to; o++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let s = b[o];
        for (let c = 0; c < from; c++)
          for (let u = 0; u < K; u++) {
            const y = i + u - PAD;
            if (y < 0 || y >= n) continue;
            for (let v = 0; v < K; v++) {
              const xx = j + v - PAD;
              if (xx >= 0 && xx < n) s += wt[((o * from + c) * K + u) * K + v] * x[(c * n + y) * n + xx];
            }
          }
        out[(o * n + i) * n + j] = s;
      }
  return out;
}

const relu = (x: Float32Array): Float32Array => x.map((v) => (v > 0 ? v : 0));

function pool(x: Float32Array, maps: number, n: number): Float32Array {
  const m = n / 2;
  const out = new Float32Array(maps * m * m);
  for (let k = 0; k < maps; k++)
    for (let i = 0; i < m; i++)
      for (let j = 0; j < m; j++) {
        const at = (k * n + 2 * i) * n + 2 * j;
        out[(k * m + i) * m + j] = Math.max(x[at], x[at + 1], x[at + n], x[at + n + 1]);
      }
  return out;
}

export interface Pass {
  image: Float32Array;
  map1: Float32Array; // 8x28x28, after relu
  pool1: Float32Array; // 8x14x14
  pool2: Float32Array; // 16x7x7
  logits: Float32Array;
  probs: number[];
  answer: number;
}

export function run(image: Float32Array): Pass {
  const map1 = relu(conv(image, 1, N, W1, B1, MAPS1));
  const pool1 = pool(map1, MAPS1, N);
  const pool2 = pool(relu(conv(pool1, MAPS1, N / 2, W2, B2, MAPS2)), MAPS2, N / 2);
  const logits = new Float32Array(10);
  for (let o = 0; o < 10; o++) {
    let s = B3[o];
    for (let i = 0; i < 784; i++) s += pool2[i] * W3[i * 10 + o];
    logits[o] = s;
  }
  const top = Math.max(...logits);
  const e = Array.from(logits, (v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return { image, map1, pool1, pool2, logits, probs: e.map((v) => v / sum), answer: logits.indexOf(top) };
}

/** The picture moved by whole pixels. What leaves the frame is lost. */
export function move(image: Float32Array, dy: number, dx: number): Float32Array {
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const sy = y - dy;
      const sx = x - dx;
      if (sy >= 0 && sy < N && sx >= 0 && sx < N) out[y * N + x] = image[sy * N + sx];
    }
  return out;
}

/** The furthest a digit may go before its ink would leave the frame, as [up, down, left, right]. */
export function room(image: Float32Array): [number, number, number, number] {
  let [y0, y1, x0, x1] = [N, -1, N, -1];
  image.forEach((v, i) => {
    if (v <= 0) return;
    const y = Math.floor(i / N);
    const x = i % N;
    [y0, y1, x0, x1] = [Math.min(y0, y), Math.max(y1, y), Math.min(x0, x), Math.max(x1, x)];
  });
  return y1 < 0 ? [0, 0, 0, 0] : [y0, N - 1 - y1, x0, N - 1 - x1];
}

export type Point = [number, number]; // x, y in pixels of the 28x28 frame

/** Ink of a pen stroke through these points: full within the pen, fading over a pixel. */
export function ink(strokes: Point[][], pen = 1.1): Float32Array {
  const out = new Float32Array(N * N);
  for (const stroke of strokes)
    stroke.forEach((b, i) => {
      const a = stroke[Math.max(0, i - 1)];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len = dx * dx + dy * dy;
      const lo = (v: number) => Math.max(0, Math.floor(v - pen - 1));
      const hi = (v: number) => Math.min(N - 1, Math.ceil(v + pen + 1));
      for (let y = lo(Math.min(a[1], b[1])); y <= hi(Math.max(a[1], b[1])); y++)
        for (let x = lo(Math.min(a[0], b[0])); x <= hi(Math.max(a[0], b[0])); x++) {
          const [px, py] = [x + 0.5 - a[0], y + 0.5 - a[1]];
          const t = len ? Math.min(1, Math.max(0, (px * dx + py * dy) / len)) : 0;
          const v = Math.min(1, Math.max(0, pen + 0.5 - Math.hypot(px - t * dx, py - t * dy)));
          if (v > out[y * N + x]) out[y * N + x] = v;
        }
    });
  return out;
}

/** A drawing made the way MNIST's digits were: into a 20x20 box, then its centre of mass to the middle. */
export function asMnist(strokes: Point[][]): Float32Array {
  const all = strokes.flat();
  if (!all.length) return new Float32Array(N * N);
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [wide, high] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const k = 17.8 / Math.max(wide, high, 4);
  const at = (p: Point): Point => [14 + (p[0] - x0 - wide / 2) * k, 14 + (p[1] - y0 - high / 2) * k];
  const image = ink(strokes.map((s) => s.map(at)));
  let [mass, my, mx] = [0, 0, 0];
  image.forEach((v, i) => {
    mass += v;
    my += v * Math.floor(i / N);
    mx += v * (i % N);
  });
  return move(image, Math.round(13.5 - my / mass), Math.round(13.5 - mx / mass));
}
