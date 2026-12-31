// SplitMix64's five steps on 64-bit words kept as two 32-bit halves, and how
// often flipping one input bit flips each output bit after every step.

export type Word = [high: number, low: number];
export type Step = { shift: number } | { times: Word };

export const STEPS: readonly Step[] = [
  { shift: 30 },
  { times: [0xbf58476d, 0x1ce4e5b9] },
  { shift: 27 },
  { times: [0x94d049bb, 0x133111eb] },
  { shift: 31 },
];
export const ALL: readonly boolean[] = STEPS.map(() => true);
export const BITS = 64;
export const SAMPLES = 512;

/** x ^ x >> s, for 0 < s < 32. */
const shifted = ([h, l]: Word, s: number): Word => [(h ^ (h >>> s)) >>> 0, (l ^ ((l >>> s) | (h << (32 - s)))) >>> 0];

/** The upper half of a 32 by 32 bit product. */
function high(a: number, b: number): number {
  const [a1, a0, b1, b0] = [a >>> 16, a & 0xffff, b >>> 16, b & 0xffff];
  const mid = a1 * b0 + ((a0 * b0) >>> 16);
  const rest = a0 * b1 + (mid & 0xffff);
  return (a1 * b1 + Math.floor(mid / 65536) + Math.floor(rest / 65536)) >>> 0;
}

const product = ([h, l]: Word, [ch, cl]: Word): Word => [(high(l, cl) + Math.imul(h, cl) + Math.imul(l, ch)) >>> 0, Math.imul(l, cl) >>> 0];

export const apply = (x: Word, s: Step): Word => ("shift" in s ? shifted(x, s.shift) : product(x, s.times));

/** The word after each step; a step that is off leaves it as it is. */
export function trace(x: Word, on: readonly boolean[] = ALL): Word[] {
  let y = x;
  return STEPS.map((s, i) => (y = on[i] ? apply(y, s) : y));
}

export const flip = ([h, l]: Word, bit: number): Word => (bit < 32 ? [h, (l ^ (1 << bit)) >>> 0] : [(h ^ (1 << (bit - 32))) >>> 0, l]);

/** Inputs, the same on every page: a 32-bit xorshift generator fills both halves. */
export function inputs(n = SAMPLES): Word[] {
  let s = 2463534242;
  const next = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>>= 0);
  };
  return Array.from({ length: n }, () => [next(), next()] as Word);
}

/** For each step, 64 x 64 shares: [input bit * 64 + output bit]. */
export function reach(on: readonly boolean[] = ALL, xs: Word[] = inputs()): Float64Array[] {
  const share = STEPS.map(() => new Float64Array(BITS * BITS));
  const each = 1 / xs.length;
  for (const x of xs) {
    const before = trace(x, on);
    for (let i = 0; i < BITS; i++) {
      const after = trace(flip(x, i), on);
      for (let k = 0; k < STEPS.length; k++) {
        const [h, l] = [before[k][0] ^ after[k][0], before[k][1] ^ after[k][1]];
        const to = share[k];
        for (let j = 0; j < 32; j++) {
          if ((l >>> j) & 1) to[i * BITS + j] += each;
          if ((h >>> j) & 1) to[i * BITS + j + 32] += each;
        }
      }
    }
  }
  return share;
}

/** Output bits that change when one input bit does, on average over the 64. */
export const spread = (share: Float64Array): number => share.reduce((a, p) => a + p, 0) / BITS;

/** never, seldom, less than half, about half, more than half, always. */
export const LEVELS = 6;
export const level = (p: number): number => (p < 0.005 ? 0 : p < 0.2 ? 1 : p < 0.4 ? 2 : p <= 0.6 ? 3 : p < 0.995 ? 4 : 5);
