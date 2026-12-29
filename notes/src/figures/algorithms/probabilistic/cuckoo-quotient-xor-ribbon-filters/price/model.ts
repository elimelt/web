// Bits per key against the error rate. `halvings` is lg(1/rate).

export const lg = Math.log2;

/** Bloom at its best whole number of probes. */
export function bloom(halvings: number): number {
  const rate = 2 ** -halvings;
  let best = Infinity;
  for (let k = 1; k <= 60; k++) best = Math.min(best, -k / Math.log(1 - rate ** (1 / k)));
  return best;
}

/** Four slots to a bucket, 95% full: a lookup meets 8 x 0.95 fingerprints. */
export const cuckoo = (halvings: number, load = 0.95): number => (halvings + lg(8 * load)) / load;

/** Three bits to a slot besides the stored part of the hash. */
export const quotient = (halvings: number, load = 0.9): number => (halvings + lg(load) + 3) / load;

export const xor = (halvings: number): number => 1.23 * halvings;
export const fuse = (halvings: number): number => 1.125 * halvings;
export const ribbon = (halvings: number): number => 1.07 * halvings;

/** Bits per key of the smallest filter that lets through at most `rate`, when a fingerprint has whole bits. */
export function whole(kind: "ribbon" | "fuse" | "xor" | "cuckoo" | "quotient", rate: number, load = kind === "quotient" ? 0.9 : 0.95): number {
  const chances = kind === "cuckoo" ? 8 * load : kind === "quotient" ? load : 1;
  const bits = Math.ceil(lg(chances / rate));
  if (kind === "cuckoo") return bits / load;
  if (kind === "quotient") return (bits + 3) / load;
  return { ribbon, fuse, xor }[kind](bits);
}

/** The number of halvings at which f stops being larger than g. */
export function crossing(f: (h: number) => number, g: (h: number) => number, from = 2, to = 40): number {
  for (let i = 0; i < 60; i++) {
    const mid = (from + to) / 2;
    if (f(mid) > g(mid)) from = mid;
    else to = mid;
  }
  return to;
}
