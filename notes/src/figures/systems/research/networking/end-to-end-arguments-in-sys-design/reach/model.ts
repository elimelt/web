// One line of a source file on its way from disk A to disk B. Two of its bytes
// change places once, wherever the reader says. Each check takes a CRC-32 where
// its stretch begins and compares it where the stretch ends; if the two differ,
// that stretch is carried again.

export const LINE = "mode = 0644;";
/** The two bytes that change places. */
export const SWAP = 8;

export const PLACES = ["diskA", "memA", "cable1", "gateway", "cable2", "memB", "diskB"] as const;
export type Place = (typeof PLACES)[number];

export const KINDS = ["cable", "host", "disk"] as const;
export type Kind = (typeof KINDS)[number];

export interface Span {
  kind: Kind;
  /** First and last place that the check covers. */
  from: number;
  to: number;
}

/** Longest first. The disk check begins once the file has been read, so disk A lies before it. */
export const SPANS: Span[] = [
  { kind: "disk", from: 1, to: 6 },
  { kind: "host", from: 2, to: 4 },
  { kind: "cable", from: 2, to: 2 },
  { kind: "cable", from: 4, to: 4 },
];

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});

export function crc32(text: string): string {
  let c = 0xffffffff;
  for (const b of new TextEncoder().encode(text)) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

export const swapped = (s: string): string => s.slice(0, SWAP) + s[SWAP + 1] + s[SWAP] + s.slice(SWAP + 2);

export interface Verdict extends Span {
  /** The sums at the first comparison. */
  start: string;
  end: string;
}

export interface Trip {
  /** The line as it first left each place. */
  seen: string[];
  /** How often each place was passed. */
  passes: number[];
  verdicts: Verdict[];
  /** The check that noticed. */
  caught: Verdict | null;
  /** What disk B holds in the end. */
  stored: string;
}

export function carry(damage: Place, kinds: Kind[]): Trip {
  const at = PLACES.indexOf(damage);
  const spans = SPANS.filter((s) => kinds.includes(s.kind));
  const seen: string[] = [];
  const passes = PLACES.map(() => 0);
  const verdicts: Verdict[] = [];
  let caught: Verdict | null = null;
  let broken = false;

  /** Carries data over the places from..to, using the checks from spans[i] on. */
  const over = (from: number, to: number, data: string, i: number): string => {
    if (from > to) return data;
    const k = spans.findIndex((s, j) => j >= i && s.from >= from && s.to <= to);
    if (k < 0) {
      for (let p = from; p <= to; p++) {
        if (p === at && !broken) {
          broken = true;
          data = swapped(data);
        }
        passes[p]++;
        seen[p] ??= data;
      }
      return data;
    }
    const s = spans[k];
    data = over(from, s.from - 1, data, k + 1);
    const start = crc32(data);
    for (let first = true; ; first = false) {
      const out = over(s.from, s.to, data, k + 1);
      const end = crc32(out);
      const v = { ...s, start, end };
      if (first && !verdicts.some((w) => w.from === s.from && w.to === s.to)) verdicts.push(v);
      if (end === start) {
        data = out;
        break;
      }
      caught ??= v;
    }
    return over(s.to + 1, to, data, k + 1);
  };
  const stored = over(0, PLACES.length - 1, LINE, 0);
  return { seen, passes, verdicts, caught, stored };
}
