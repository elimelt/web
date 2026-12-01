// Line codes for the coding-and-modulation note: NRZ, NRZI, Manchester and
// 4B/5B followed by NRZI. Each encoder turns data bits into a sequence of
// signal levels (0 low, 1 high) of a fixed width measured in data-bit times,
// so all four can be drawn on one time axis. No DOM here; the tests and the
// build run the same code as the browser.

export type CodeId = "nrz" | "nrzi" | "manchester" | "4b5b";

export interface Signal {
  /** One level per signal element. */
  levels: number[];
  /** Width of one element in data-bit times. */
  width: number;
}

/** The 4B/5B data codewords (FDDI, 100 Mbps Ethernet), indexed by the 4-bit value. */
export const FOUR_B_FIVE_B = [
  "11110", "01001", "10100", "10101", "01010", "01011", "01110", "01111",
  "10010", "10011", "10110", "10111", "11010", "11011", "11100", "11101",
];

/** NRZ: high for 1, low for 0. */
export const nrz = (bits: number[]): Signal => ({ levels: [...bits], width: 1 });

/** NRZI: a 1 toggles the level at the start of its bit, a 0 holds it. Starts low. */
export function nrzi(bits: number[], start = 0): Signal {
  let level = start;
  const levels = bits.map((b) => (level ^= b));
  return { levels, width: 1 };
}

/** Manchester, IEEE 802.3 convention: the second half of each bit carries the bit, the first half its complement. */
export function manchester(bits: number[]): Signal {
  return { levels: bits.flatMap((b) => [1 - b, b]), width: 0.5 };
}

/** The 4B/5B code bits for data whose length is a multiple of 4. */
export function fourBFiveBBits(bits: number[]): number[] {
  if (bits.length % 4) throw new Error("4B/5B needs whole 4-bit groups");
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 4) {
    const v = bits[i] * 8 + bits[i + 1] * 4 + bits[i + 2] * 2 + bits[i + 3];
    for (const c of FOUR_B_FIVE_B[v]) out.push(Number(c));
  }
  return out;
}

/** 4B/5B code bits sent with NRZI; five elements in the time of four data bits. */
export function fourBFiveB(bits: number[]): Signal {
  return { levels: nrzi(fourBFiveBBits(bits)).levels, width: 4 / 5 };
}

export function encode(code: CodeId, bits: number[]): Signal {
  switch (code) {
    case "nrz":
      return nrz(bits);
    case "nrzi":
      return nrzi(bits);
    case "manchester":
      return manchester(bits);
    case "4b5b":
      return fourBFiveB(bits);
  }
}

/** Times, in data-bit times, at which the level changes. */
export function transitions(s: Signal): number[] {
  const out: number[] = [];
  for (let i = 1; i < s.levels.length; i++) if (s.levels[i] !== s.levels[i - 1]) out.push(i * s.width);
  return out;
}

/**
 * The longest stretch of the signal with no transition, as [start, end] in
 * data-bit times. The edges of the window count as boundaries.
 */
export function longestGap(s: Signal): [number, number] {
  const total = s.levels.length * s.width;
  const marks = [0, ...transitions(s), total];
  let best: [number, number] = [0, 0];
  for (let i = 1; i < marks.length; i++) {
    if (marks[i] - marks[i - 1] > best[1] - best[0] + 1e-9) best = [marks[i - 1], marks[i]];
  }
  return best;
}

/** Signal elements sent per data bit (the baud rate over the bit rate). */
export const elementsPerBit = (s: Signal): number => 1 / s.width;

/**
 * Parses the reader's input: keeps 0s and 1s, drops spaces, pads with 0s to a
 * whole number of 4-bit groups and caps the length. Returns null if anything
 * else was typed.
 */
export function parseBits(text: string, max = 20): { bits: number[]; padded: number; truncated: boolean } | null {
  const clean = text.replace(/[\s_]/g, "");
  if (!/^[01]*$/.test(clean)) return null;
  const bits = [...clean.slice(0, max)].map(Number);
  if (!bits.length) return null;
  const padded = (4 - (bits.length % 4)) % 4;
  for (let i = 0; i < padded; i++) bits.push(0);
  return { bits, padded, truncated: clean.length > max };
}

/** Bits grouped by four for display: "0110 0000". */
export const groupBits = (bits: number[]): string => bits.join("").replace(/(.{4})(?=.)/g, "$1 ");

export const CODES: { id: CodeId; name: string }[] = [
  { id: "nrz", name: "NRZ" },
  { id: "nrzi", name: "NRZI" },
  { id: "manchester", name: "Manchester" },
  { id: "4b5b", name: "4B/5B + NRZI" },
];

export const PRESETS: Record<string, string> = {
  mixed: "0110 0000 0000 1101",
  zeros: "0000 0000 0000 0000",
  ones: "1111 1111 1111 1111",
};
