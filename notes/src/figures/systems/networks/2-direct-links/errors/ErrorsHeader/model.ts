// One captured IPv4 header under two rules for filling its 16 check bits.
// No DOM here: the build, the browser and the tests run the same code.
//
// Bit i counts from 0 at the top left, the order the header is sent in. It
// sits in word i >> 4 and column i & 15, so it is worth 2 ** (15 - column) to
// the sum and stands for x ** (159 - i) in the division.

export type Rule = "sum" | "crc";

/** Frame 4 of http2-data-reassembly.pcap in Wireshark's test captures. */
export const HEADER = [0x4500, 0x0239, 0xc8c3, 0x4000, 0x4006, 0x0dd0, 0xac10, 0x0501, 0xac10, 0x050a];
export const CHECK_WORD = 5;
export const BITS = 160;
/** x^16 + x^12 + x^5 + 1, all 17 bits of it. */
export const G = 0x11021;
/** Where the ones of G fall, counted from its first bit. */
export const SHAPE = [...G.toString(2)].flatMap((b, i) => (b === "1" ? [i] : []));
/** The last place G's shape still fits. */
export const LAST_START = BITS - 17;

export const ROWS = [
  "version, header length, service",
  "total length",
  "identification",
  "flags, fragment offset",
  "time to live, protocol",
  "check bits",
  "source",
  "source",
  "destination",
  "destination",
];

const bitOf = (words: number[], i: number): number => (words[i >> 4] >> (15 - (i & 15))) & 1;

/** Remainder of the 160 bits divided by G, most significant bit first. */
export function remainder(words: number[]): number {
  let r = 0;
  for (let i = 0; i < words.length * 16; i++) {
    r = (r << 1) | bitOf(words, i);
    if (r > 0xffff) r ^= G;
  }
  return r;
}

/** Ones' complement sum: a carry out of the top is added at the bottom. */
export function total(words: number[]): number {
  let t = words.reduce((a, b) => a + b, 0);
  while (t > 0xffff) t = (t & 0xffff) + (t >> 16);
  return t;
}

/** The header as sent under a rule: the same nine words, the check bits filled in. */
export function sent(rule: Rule): number[] {
  const words = [...HEADER];
  words[CHECK_WORD] = 0;
  if (rule === "sum") {
    words[CHECK_WORD] = 0xffff - total(words);
    return words;
  }
  // Each check bit adds its own remainder. Solve for the bits that cancel the rest.
  const rows = Array.from({ length: 16 }, (_, b) => {
    const only = Array(10).fill(0);
    only[CHECK_WORD] = 1 << b;
    return { r: remainder(only), v: 1 << b };
  });
  let want = remainder(words);
  for (let top = 0x8000; top; top >>= 1) {
    const at = rows.findIndex((x) => x.r & top);
    if (at < 0) continue;
    const [pivot] = rows.splice(at, 1);
    for (const x of rows) if (x.r & top) (x.r ^= pivot.r), (x.v ^= pivot.v);
    if (want & top) (want ^= pivot.r), (words[CHECK_WORD] ^= pivot.v);
  }
  return words;
}

export const damage = (words: number[], flips: Iterable<number>): number[] => {
  const out = [...words];
  for (const i of flips) out[i >> 4] ^= 1 << (15 - (i & 15));
  return out;
};

/** The flips that G's shape makes when its first bit is at `start`. */
export const stamp = (start: number): number[] => {
  const at = Math.min(start, LAST_START);
  return SHAPE.map((s) => at + s);
};

/** Flips a set of places; a place flipped twice is back as it was. */
export function toggle(flips: Set<number>, places: number[]): Set<number> {
  const out = new Set(flips);
  for (const p of places) if (!out.delete(p)) out.add(p);
  return out;
}

/** Where copies of G's shape have to start to make exactly these flips, or null if no copies do. */
export function copies(flips: Set<number>): number[] | null {
  let left = new Set(flips);
  const starts: number[] = [];
  for (let i = 0; i <= LAST_START; i++) {
    if (!left.has(i)) continue;
    starts.push(i);
    left = toggle(left, stamp(i));
  }
  return left.size ? null : starts;
}

export interface Judged {
  words: number[];
  accepted: boolean;
  /** sum: what each column's flips add to the total, in units of the column. */
  columns: number[];
  /** sum: what all flips together add to the total. */
  change: number;
  /** sum: the total; crc: the remainder. */
  value: number;
  /** crc: starts of the copies of G, when accepted. */
  starts: number[];
}

export function judge(rule: Rule, flips: Set<number>): Judged {
  const from = sent(rule);
  const words = damage(from, flips);
  const columns = Array(16).fill(0) as number[];
  let change = 0;
  for (const i of flips) {
    const d = bitOf(from, i) ? -1 : 1;
    columns[i & 15] += d;
    change += d * 2 ** (15 - (i & 15));
  }
  if (rule === "sum") return { words, columns, change, value: total(words), accepted: total(words) === 0xffff, starts: [] };
  const value = remainder(words);
  return { words, columns, change, value, accepted: value === 0, starts: value ? [] : copies(flips)! };
}

const addr = (hi: number, lo: number): string => [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
const PROTOCOL: Record<number, string> = { 1: "ICMP", 6: "TCP", 17: "UDP" };

const FIELDS: [string, (w: number[]) => string][] = [
  ["Version", (w) => String(w[0] >> 12)],
  ["Header length", (w) => `${((w[0] >> 8) & 15) * 4} bytes`],
  ["Type of service", (w) => String(w[0] & 255)],
  ["Total length", (w) => `${w[1]} bytes`],
  ["Identification", (w) => String(w[2])],
  ["Flags", (w) => (["none", "MF", "DF", "DF, MF"][(w[3] >> 13) & 3]) + (w[3] >> 15 ? ", reserved" : "")],
  ["Fragment offset", (w) => String((w[3] & 0x1fff) * 8)],
  ["Time to live", (w) => String(w[4] >> 8)],
  ["Protocol", (w) => `${w[4] & 255}${PROTOCOL[w[4] & 255] ? ` (${PROTOCOL[w[4] & 255]})` : ""}`],
  ["Check bits", (w) => hex(w[5])],
  ["Source", (w) => addr(w[6], w[7])],
  ["Destination", (w) => addr(w[8], w[9])],
];

export const hex = (v: number): string => "0x" + v.toString(16).padStart(4, "0");

/** The fields that now read differently, in header order. */
export function misread(from: number[], to: number[]): { name: string; was: string; now: string }[] {
  return FIELDS.flatMap(([name, read]) => {
    const was = read(from), now = read(to);
    return was === now ? [] : [{ name, was, now }];
  });
}

/** What a receiver makes of the first byte before it adds or divides anything, if that byte is off. */
export function firstByte(words: number[]): string {
  const version = words[0] >> 12, size = ((words[0] >> 8) & 15) * 4;
  if (version !== 4) return `The version now says ${version}, though, so a receiver would drop the packet anyway.`;
  if (size < 20) return `The header length now says ${size} bytes, though, less than any header has, so a receiver would drop the packet anyway.`;
  if (size > 20) return `The header length now says ${size} bytes, though, so a receiver would test more than these ten numbers.`;
  return "";
}

/** Flips that turn one word list into another. */
export function difference(a: number[], b: number[]): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < BITS; i++) if (bitOf(a, i) !== bitOf(b, i)) out.add(i);
  return out;
}

/** States the text and the build ask for by name. */
export function state(rule: Rule, name: string): Set<number> {
  const at = (word: number, bit: number) => word * 16 + 15 - bit;
  const base = sent(rule);
  switch (name) {
    case "sent": return new Set();
    // The destination's last bit: 172.16.5.10 becomes 172.16.5.11.
    case "astray": return new Set([at(9, 0)]);
    case "length": return new Set([at(9, 0), at(1, 0)]);
    // Source and destination trade places.
    case "swap": return difference(base, [...base.slice(0, 6), base[8], base[9], base[6], base[7]]);
    case "shape": return new Set(stamp(at(8, 3)));
    // The astray packet, let in by copying the remainder into the last word.
    case "forced": {
      const flips = state(rule, "length");
      const r = remainder(damage(base, flips));
      return toggle(flips, Array.from({ length: 16 }, (_, b) => b).filter((b) => (r >> b) & 1).map((b) => at(9, b)));
    }
    default: throw new Error(`no state ${name}`);
  }
}
