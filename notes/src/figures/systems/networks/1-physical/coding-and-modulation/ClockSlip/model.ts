// A receiver that has only its own clock. A line code turns data bits into
// levels; the receiver samples at the middle of every tick of a clock that is
// a little fast or slow, and starts its tick afresh at each edge it sees.
// No DOM here: the build, the browser and the tests run this file.

export type CodeId = "nrz" | "nrzi" | "manchester" | "4b5b" | "scrambled";

export const BITS = 24;

/** 4B/5B data codewords (FDDI, 100BASE-X), indexed by the 4-bit value. */
export const FOUR_B_FIVE_B = [
  "11110", "01001", "10100", "10101", "01010", "01011", "01110", "01111",
  "10010", "10011", "10110", "10111", "11010", "11011", "11100", "11101",
];

/** SONET's scrambler sequence, 1 + x^6 + x^7 started from seven ones. */
export function sonet(n: number): number[] {
  const s = [1, 1, 1, 1, 1, 1, 1];
  return Array.from({ length: n }, () => {
    const out = s[6];
    s.unshift(s[5] ^ s[6]);
    s.pop();
    return out;
  });
}

const hold = (bits: number[]): number[] => {
  let level = 0;
  return bits.map((b) => (level ^= b));
};

/** The code bits a row prints above its wave, where they differ from the data. */
export function codeBits(code: CodeId, bits: number[]): number[] {
  if (code === "scrambled") return sonet(bits.length).map((s, i) => s ^ bits[i]);
  if (code === "4b5b") {
    const out: number[] = [];
    for (let i = 0; i < bits.length; i += 4) out.push(...[...FOUR_B_FIVE_B[parseInt(bits.slice(i, i + 4).join(""), 2)]].map(Number));
    return out;
  }
  return bits;
}

/** Levels on the wire, one per symbol. The wire is low before the first. */
export function encode(code: CodeId, bits: number[]): number[] {
  if (code === "manchester") return bits.flatMap((b) => [1 - b, b]);
  if (code === "nrzi" || code === "4b5b") return hold(codeBits(code, bits));
  return codeBits(code, bits);
}

export interface Look {
  /** When the receiver looked, in symbols. */
  at: number;
  /** The symbol it landed in. */
  symbol: number;
  level: number;
}

/** error 0.05 is a clock 5% fast, -0.05 one 5% slow. */
export function look(levels: number[], error: number): Look[] {
  const looks: Look[] = [];
  let start = 0;
  while (start < levels.length) {
    let end = start + 1;
    while (end < levels.length && levels[end] === levels[start]) end++;
    for (let k = 0; ; k++) {
      const at = start + (k + 0.5) / (1 + error);
      if (at >= end - 1e-9) break;
      looks.push({ at, symbol: Math.floor(at), level: levels[start] });
    }
    start = end;
  }
  return looks;
}

export interface Read {
  /** The data bit, or null where the symbols are no valid code. */
  bit: number | null;
  /** Middle of the symbols it came from, in symbols. */
  at: number;
}

export function decode(code: CodeId, looks: Look[]): Read[] {
  const mid = (xs: Look[]) => xs.reduce((s, x) => s + x.at, 0) / xs.length;
  if (code === "nrz") return looks.map((l) => ({ bit: l.level, at: l.at }));
  if (code === "scrambled") {
    const s = sonet(looks.length);
    return looks.map((l, i) => ({ bit: l.level ^ s[i], at: l.at }));
  }
  if (code === "manchester") {
    const out: Read[] = [];
    for (let i = 0; i + 1 < looks.length; i += 2) {
      const [a, b] = [looks[i], looks[i + 1]];
      out.push({ bit: a.level === b.level ? null : b.level, at: mid([a, b]) });
    }
    return out;
  }
  const changes = looks.map((l, i) => l.level ^ (i ? looks[i - 1].level : 0));
  if (code === "nrzi") return looks.map((l, i) => ({ bit: changes[i], at: l.at }));
  const out: Read[] = [];
  for (let i = 0; i + 4 < looks.length; i += 5) {
    const value = FOUR_B_FIVE_B.indexOf(changes.slice(i, i + 5).join(""));
    const from = looks[i].symbol;
    for (let k = 0; k < 4; k++) out.push({ bit: value < 0 ? null : (value >> (3 - k)) & 1, at: from + (k + 0.5) * 1.25 });
  }
  return out;
}

export interface Result {
  code: CodeId;
  levels: number[];
  looks: Look[];
  read: Read[];
  /** Symbols the receiver looked at twice, or never. */
  twice: number[];
  never: number[];
  /** Longest stretch without an edge, in symbols: start and length. */
  flat: [number, number];
  /** The data came back exactly. */
  ok: boolean;
}

export function run(code: CodeId, bits: number[], error: number): Result {
  const levels = encode(code, bits);
  const looks = look(levels, error);
  const read = decode(code, looks);
  const seen = levels.map(() => 0);
  for (const l of looks) seen[l.symbol]++;
  let flat: [number, number] = [0, 0];
  for (let i = 0, from = 0; i <= levels.length; i++) {
    if (i < levels.length && levels[i] === levels[from]) continue;
    if (i - from > flat[1]) flat = [from, i - from];
    from = i;
  }
  const at = (want: (n: number) => boolean) => seen.flatMap((n, i) => (want(n) ? [i] : []));
  const ok = read.length === bits.length && read.every((r, i) => r.bit === bits[i]);
  return { code, levels, looks, read, twice: at((n) => n > 1), never: at((n) => n === 0), flat, ok };
}

export const parse = (text: string): number[] => {
  const bits = [...text.replace(/[^01]/g, "")].slice(0, BITS).map(Number);
  while (bits.length < BITS) bits.push(0);
  return bits;
};
