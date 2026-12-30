// Two-bit messages, two-bit pads, all messages equally likely beforehand and
// all remaining keys equally likely.

export const WORDS = ["00", "01", "10", "11"];

export const cipher = (message: number, key: number): number => message ^ key;

/** The keys, out of those allowed, that turn the message into what was seen. */
export const explains = (message: number, seen: number, keys: number[]): number[] => keys.filter((k) => cipher(message, k) === seen);

/** Chance of each message after seeing the cipher, as [top, bottom] in lowest terms. */
export function after(seen: number, keys: number[]): [number, number][] {
  const ways = [0, 1, 2, 3].map((m) => explains(m, seen, keys).length);
  const all = ways.reduce((a, b) => a + b, 0);
  return ways.map((w) => (w === 0 ? [0, 1] : w === all ? [1, 1] : [w, all]));
}
