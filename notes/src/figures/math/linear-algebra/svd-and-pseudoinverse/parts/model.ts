// The smear: every row of a 128 x 128 photo is averaged over its neighbours with
// Gaussian weights (standard deviation 2 pixels, cut at 13), the row mirrored at its ends.
// Mirrored ends make the singular vectors cosines, so sigma and the patterns have a
// closed form. smear.py gets the same from numpy.linalg.svd; model.test.ts compares.

import photo from "./photo.json" with { type: "json" };

export const N = photo.n;
const REACH = 13;
const WIDTH = 2;

export type Picture = Float64Array;

const weights = Array.from({ length: REACH + 1 }, (_, j) => Math.exp(-0.5 * (j / WIDTH) ** 2));
const total = weights.reduce((sum, w, j) => sum + (j ? 2 * w : w), 0);

/** The singular values, largest first. */
export const SIGMA = Float64Array.from({ length: N }, (_, i) =>
  weights.reduce((sum, w, j) => sum + ((j ? 2 : 1) * w * Math.cos((Math.PI * i * j) / N)) / total, 0),
);

/** Pattern i, a cosine with i half waves across the row, is PATTERNS[i * N + column]. */
const PATTERNS = Float64Array.from({ length: N * N }, (_, at) => {
  const i = Math.floor(at / N);
  return Math.sqrt((i ? 2 : 1) / N) * Math.cos((Math.PI * i * ((at % N) + 0.5)) / N);
});

export const PHOTO: Picture = Float64Array.from(atob(photo.grey), (c) => c.charCodeAt(0));

/** How much of each pattern is in each row. */
export function sharesOf(picture: Picture): Picture {
  const out = new Float64Array(N * N);
  for (let row = 0; row < N; row++)
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let col = 0; col < N; col++) sum += picture[row * N + col] * PATTERNS[i * N + col];
      out[row * N + i] = sum;
    }
  return out;
}

/** Adds up the first k patterns, pattern i taken shares[i] * strength(i) times. */
export function build(shares: Picture, k: number, strength: (i: number) => number): Picture {
  const out = new Float64Array(N * N);
  for (let i = 0; i < k; i++) {
    const f = strength(i);
    for (let row = 0; row < N; row++) {
      const s = shares[row * N + i] * f;
      for (let col = 0; col < N; col++) out[row * N + col] += s * PATTERNS[i * N + col];
    }
  }
  return out;
}

const photoShares = sharesOf(PHOTO);

/** The photo smeared with the first k parts. */
export const smear = (k: number): Picture => build(photoShares, k, (i) => SIGMA[i]);
export const FULL: Picture = smear(N);
/** The smeared photo as a file keeps it: whole grey levels. */
export const FILE: Picture = FULL.map(Math.round);
export const fileShares = sharesOf(FILE);
/** That file with the smear undone by the first k parts, each turned round. */
export const undo = (k: number): Picture => build(fileShares, k, (i) => 1 / SIGMA[i]);

export const worst = (a: Picture, b: Picture): number => a.reduce((max, x, i) => Math.max(max, Math.abs(x - b[i])), 0);
export const rms = (a: Picture, b?: Picture): number => Math.sqrt(a.reduce((sum, x, i) => sum + (x - (b?.[i] ?? 0)) ** 2, 0) / a.length);

/** Root mean square over the rows of the shares of each pattern. */
export const perPart = (shares: Picture): number[] =>
  Array.from({ length: N }, (_, i) => rms(Float64Array.from({ length: N }, (_, row) => shares[row * N + i])));
