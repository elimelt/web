// A Bloom filter whose probes fall anywhere in the array, by the usual formula.

/** Share of the array that is one, with `bits` bits per key and `probes` probes. */
export const ones = (bits: number, probes: number): number => 1 - Math.exp(-probes / bits);

/** Of a million absent keys, how many are left before the first probe and after each. */
export function left(bits: number, probes: number): number[] {
  const share = ones(bits, probes);
  return Array.from({ length: probes + 1 }, (_, i) => 1e6 * share ** i);
}

export const BITS = 10;
export const MOST = 16;
