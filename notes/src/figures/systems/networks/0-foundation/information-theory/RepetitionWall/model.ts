// A line of 1,000 symbols a second that gets one symbol in a hundred wrong.
// What two ways of adding redundancy deliver, and how often they still fail.

export const SYMBOLS = 1000;
export const WRONG = 0.01;

export const uncertainty = (p: number): number => (p <= 0 || p >= 1 ? 0 : p * Math.log2(1 / p) + (1 - p) * Math.log2(1 / (1 - p)));

/** Shannon's limit in bits a second: what is sent, less what the receiver has to be told about the errors. */
export const limit = (p = WRONG): number => SYMBOLS * (1 - uncertainty(p));

/** The chance that more than t of n symbols arrive wrong, summed from the largest term down so nothing small is lost. */
export function tooMany(n: number, t: number, p = WRONG): number {
  let term = (1 - p) ** n, sum = 0;
  for (let i = 1; i <= n; i++) {
    term *= ((n - i + 1) / i) * (p / (1 - p));
    if (i > t) sum += term;
    if (i > t && term < sum * 1e-17) break;
  }
  return sum;
}

/** Data bits in the binary BCH code of length 2^m - 1 built to correct t errors: n less the roots its generator needs. */
export function dataBits(n: number, t: number): number {
  const roots = new Set<number>();
  for (let i = 1; i <= 2 * t; i++) for (let j = i % n; !roots.has(j); j = (2 * j) % n) roots.add(j);
  return n - roots.size;
}

export interface Way {
  length: number; // copies, or symbols in a block
  rate: number; // data bits delivered a second
  fails: number; // share of bits or blocks that come out wrong
}

export const repeat = (copies: number): Way => ({ length: copies, rate: SYMBOLS / copies, fails: copies === 1 ? WRONG : tooMany(copies, (copies - 1) / 2) });

/** The fastest BCH code of this length whose blocks fail less than once in a million. */
export function block(n: number, below = 1e-6): Way & { t: number; data: number } {
  for (let t = 1; ; t++) {
    const fails = tooMany(n, t);
    if (fails >= below) continue;
    const data = dataBits(n, t);
    return { length: n, rate: (SYMBOLS * data) / n, fails, t, data };
  }
}

export const REPEATS = [1, 3, 5, 7].map(repeat);
export const BLOCKS = [63, 255, 1023, 4095].map((n) => block(n));
