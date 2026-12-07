// Open-addressing tables for the probe figure: linear probing (tombstone or
// backward-shift deletion), Robin Hood linear probing (backward shift) and
// double hashing (tombstones). No DOM access, so the tests and render.ts can
// run it in Node.

export type Scheme = "linear" | "robin" | "double";
export type DeleteMode = "tomb" | "shift";

export const EMPTY = -1;
export const TOMB = -2;

/** MurmurHash3's 32-bit finalizer (Appleby, SMHasher). */
export function fmix32(x: number): number {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Knuth's linear-probing approximations, TAOCP vol. 3, section 6.4. */
export const knuthHit = (a: number) => 0.5 * (1 + 1 / (1 - a));
export const knuthMiss = (a: number) => 0.5 * (1 + 1 / ((1 - a) * (1 - a)));
/** Uniform hashing (every probe sequence a random permutation). */
export const uniformHit = (a: number) => (a <= 0 ? 1 : Math.log(1 / (1 - a)) / a);
export const uniformMiss = (a: number) => 1 / (1 - a);

export interface Lookup {
  found: boolean;
  /** slots inspected, in order; the last is where the search stopped */
  path: number[];
}

export class Table {
  readonly m: number;
  readonly mask: number;
  readonly scheme: Scheme;
  readonly mode: DeleteMode;
  readonly seed: number;
  /** key, EMPTY or TOMB per slot */
  slot: Int32Array;
  n = 0;
  tombs = 0;

  constructor(lgM: number, scheme: Scheme, mode: DeleteMode, seed: number) {
    this.m = 1 << lgM;
    this.mask = this.m - 1;
    this.scheme = scheme;
    // Robin Hood here always shifts back; double hashing can only use tombstones.
    this.mode = scheme === "robin" ? "shift" : scheme === "double" ? "tomb" : mode;
    this.seed = seed >>> 0;
    this.slot = new Int32Array(this.m).fill(EMPTY);
  }

  hash(k: number): number {
    return fmix32((k ^ this.seed) >>> 0);
  }
  home(k: number): number {
    return this.hash(k) & this.mask;
  }
  /** Probe step: 1 for linear probing, an odd second hash for double hashing. */
  step(k: number): number {
    return this.scheme === "double" ? ((this.hash(k) >>> 16) | 1) & this.mask : 1;
  }
  /** Position of slot i in key k's probe sequence (0 = home). */
  disp(k: number, i: number): number {
    const h = this.home(k);
    if (this.scheme !== "double") return (i - h) & this.mask;
    const s = this.step(k);
    for (let j = 0, p = h; j < this.m; j++, p = (p + s) & this.mask) if (p === i) return j;
    return -1;
  }

  find(k: number): Lookup {
    const path: number[] = [];
    const s = this.step(k);
    let p = this.home(k);
    for (let j = 0; j < this.m; j++, p = (p + s) & this.mask) {
      path.push(p);
      const v = this.slot[p];
      if (v === k) return { found: true, path };
      if (v === EMPTY) return { found: false, path };
      // Robin Hood: stop at a resident closer to its home than the search is to k's.
      if (this.scheme === "robin" && v >= 0 && this.disp(v, p) < j) return { found: false, path };
    }
    return { found: false, path };
  }

  /** The probes an unsuccessful search starting at slot h with step s makes. */
  missFrom(h: number, s = 1): number {
    let p = h;
    for (let j = 0; j < this.m; j++, p = (p + s) & this.mask) {
      const v = this.slot[p];
      if (v === EMPTY) return j + 1;
      if (this.scheme === "robin" && v >= 0 && this.disp(v, p) < j) return j + 1;
    }
    return this.m;
  }

  /** Inserts k; returns false if the table has no free slot. */
  insert(k: number): boolean {
    if (this.find(k).found) return true;
    if (this.n >= this.m) return false;
    const s = this.step(k);
    let p = this.home(k);
    if (this.scheme === "robin") {
      let cur = k;
      let d = 0;
      for (let j = 0; j < this.m; j++, p = (p + 1) & this.mask, d++) {
        const v = this.slot[p];
        if (v === EMPTY) {
          this.slot[p] = cur;
          this.n++;
          return true;
        }
        const dv = this.disp(v, p);
        if (dv < d) {
          this.slot[p] = cur;
          cur = v;
          d = dv;
        }
      }
      return false;
    }
    for (let j = 0; j < this.m; j++, p = (p + s) & this.mask) {
      const v = this.slot[p];
      if (v === EMPTY || v === TOMB) {
        if (v === TOMB) this.tombs--;
        this.slot[p] = k;
        this.n++;
        return true;
      }
    }
    return false;
  }

  erase(k: number): boolean {
    const r = this.find(k);
    if (!r.found) return false;
    let i = r.path[r.path.length - 1];
    this.n--;
    if (this.mode === "tomb") {
      this.slot[i] = TOMB;
      this.tombs++;
      return true;
    }
    // Backward shift (Knuth's Algorithm R): move each later key of the
    // cluster into the hole unless its home lies cyclically in (i, j].
    for (let j = (i + 1) & this.mask; this.slot[j] !== EMPTY; j = (j + 1) & this.mask) {
      const h = this.home(this.slot[j]);
      const stays = i <= j ? i < h && h <= j : i < h || h <= j;
      if (stays) continue;
      this.slot[i] = this.slot[j];
      i = j;
    }
    this.slot[i] = EMPTY;
    return true;
  }

  keys(): number[] {
    const out: number[] = [];
    for (const v of this.slot) if (v >= 0) out.push(v);
    return out;
  }
}

export interface Stats {
  n: number;
  tombs: number;
  alpha: number;
  hitMean: number;
  hitMax: number;
  missMean: number;
  missMax: number;
}

/**
 * Exact averages over the present keys (successful search) and over every
 * possible start of an unsuccessful search: every home slot for the linear
 * schemes, every (home, odd step) pair for double hashing.
 */
export function stats(t: Table): Stats {
  let hs = 0;
  let hm = 0;
  for (let i = 0; i < t.m; i++) {
    const v = t.slot[i];
    if (v < 0) continue;
    const d = t.disp(v, i) + 1;
    hs += d;
    if (d > hm) hm = d;
  }
  let ms = 0;
  let mm = 0;
  let cnt = 0;
  const steps = t.scheme === "double" ? t.m / 2 : 1;
  for (let h = 0; h < t.m; h++) {
    for (let q = 0; q < steps; q++) {
      const c = t.missFrom(h, t.scheme === "double" ? 2 * q + 1 : 1);
      ms += c;
      if (c > mm) mm = c;
      cnt++;
    }
  }
  return { n: t.n, tombs: t.tombs, alpha: t.n / t.m, hitMean: t.n ? hs / t.n : NaN, hitMax: hm, missMean: ms / cnt, missMax: mm };
}

/** Keys of the figure: a seeded sequence of distinct integers below 1000. */
export function keySequence(seed: number, count: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  let x = seed >>> 0;
  while (out.length < count) {
    x = (x + 0x9e3779b9) >>> 0;
    const k = fmix32(x) % 1000;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

/** A table filled with the first n keys of the sequence. */
export function filled(lgM: number, scheme: Scheme, mode: DeleteMode, seed: number, n: number): Table {
  const t = new Table(lgM, scheme, mode, seed);
  for (const k of keySequence(seed ^ 0x5bd1e995, n)) t.insert(k);
  return t;
}

export const GRID = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95];

export interface SimPoint {
  alpha: number;
  hit: number;
  miss: number;
}

/**
 * Mean successful and unsuccessful probe counts of `fills` independent
 * random fills of a 2^lgM-slot table at each load factor in GRID, with
 * random 31-bit keys. Unsuccessful costs for double hashing average 4096
 * random (home, step) starts per fill instead of all of them.
 */
export function simulate(lgM: number, scheme: Scheme, fills: number, seed: number, rnd: (s: number) => () => number): SimPoint[] {
  const m = 1 << lgM;
  const acc = GRID.map((alpha) => ({ alpha, hit: 0, miss: 0 }));
  for (let f = 0; f < fills; f++) {
    const r = rnd((seed + 7919 * f) >>> 0);
    const t = new Table(lgM, scheme, "shift", (r() * 2 ** 32) >>> 0);
    const used = new Set<number>();
    let gi = 0;
    while (gi < GRID.length) {
      const target = Math.round(GRID[gi] * m);
      while (t.n < target) {
        const k = Math.floor(r() * 2 ** 31);
        if (used.has(k)) continue;
        used.add(k);
        t.insert(k);
      }
      let hs = 0;
      for (let i = 0; i < m; i++) if (t.slot[i] >= 0) hs += t.disp(t.slot[i], i) + 1;
      let ms = 0;
      let cnt = 0;
      if (scheme === "double") {
        for (let q = 0; q < 4096; q++) {
          ms += t.missFrom(Math.floor(r() * m), (Math.floor(r() * m) | 1) & (m - 1));
          cnt++;
        }
      } else {
        for (let h = 0; h < m; h++) {
          ms += t.missFrom(h);
          cnt++;
        }
      }
      acc[gi].hit += hs / t.n / fills;
      acc[gi].miss += ms / cnt / fills;
      gi++;
    }
  }
  return acc;
}
