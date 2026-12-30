// The table lookup: which programs there are, what each does with a value,
// and what the two kernels answered. The answers are recorded; whether a
// program is safe is worked out here by running it.

import recorded from "./rulings.json" with { type: "json" };

export const KERNELS = ["6.18", "7.4"] as const;
export type Kernel = (typeof KERNELS)[number];
export type Width = 1 | 8;

export const LIMITS: { id: string; label: string }[] = [
  { id: "none", label: "no limit" },
  { id: "and15", label: "r1 &= 15" },
  { id: "and31", label: "r1 &= 31" },
  { id: "mod16", label: "r1 %= 16" },
  { id: "mod10", label: "r1 %= 10" },
  { id: "div16", label: "r1 /= 16" },
  { id: "shr4", label: "r1 >>= 4" },
  { id: "gt15", label: "exit if r1 > 15" },
  { id: "gt16", label: "exit if r1 > 16" },
  { id: "sgt15", label: "exit if r1 s> 15" },
  { id: "test_double", label: "exit if 2 * r1 > 30" },
  { id: "sub_self", label: "r1 -= copy of r1" },
];
export const WIDTHS: Width[] = [1, 8];
export const TABLE = 16;

interface Answer {
  loads: boolean;
  r1: string;
  says?: string;
}
type Record_ = { code: string[] } & { [K in Kernel]: Answer };

export const key = (width: Width, limit: string): string => `${width}:${limit}`;
export const programs = recorded as unknown as Record<string, Record_>;
export const keys: string[] = LIMITS.flatMap((l) => WIDTHS.map((w) => key(w, l.id)));

const split = (id: string): [Width, string] => {
  const [w, limit] = id.split(":");
  return [Number(w) as Width, limit];
};

// ---- Running one

const wrap = (x: bigint, bits: number): bigint => BigInt.asUintN(bits, x);

const OPS: Record<string, (a: bigint, b: bigint) => bigint> = {
  "&": (a, b) => a & b,
  "%": (a, b) => a % b,
  "/": (a, b) => a / b,
  ">>": (a, b) => a >> b,
  "<<": (a, b) => a << b,
  "-": (a, b) => a - b,
};

/** Runs the recorded instructions on one packet value: the index it reads, or null if it leaves first. */
export function run(code: string[], value: bigint, bits = 64): bigint | null {
  const at = code.findIndex((c) => /^r1 = \*\(u/.test(c));
  const reg: Record<string, bigint> = { r1: wrap(value, bits) };
  for (let pc = at + 1; pc < code.length; pc++) {
    const c = code[pc];
    let m: RegExpMatchArray | null;
    if (c === "r5 += r1") return BigInt.asIntN(bits, reg.r1);
    if (c === "r5 = r10" || c === "r5 += -16") continue;
    if ((m = c.match(/^(r\d) = (r\d)$/))) reg[m[1]] = reg[m[2]];
    else if ((m = c.match(/^if (r\d) (s?>) (0x[0-9a-f]+) goto pc\+\d+$/))) {
      const a = m[2] === "s>" ? BigInt.asIntN(bits, reg[m[1]]) : reg[m[1]];
      if (a > BigInt(m[3])) return null;
    } else if ((m = c.match(/^(r\d) (\S+)= (r\d|\d+)$/))) {
      const b = m[3].startsWith("r") ? reg[m[3]] : BigInt(m[3]);
      const a = reg[m[1]];
      const op = OPS[m[2]];
      if (!op) throw new Error(`unknown operation in ${c}`);
      reg[m[1]] = wrap(op(a, b), bits);
    } else throw new Error(`unknown instruction ${c}`);
  }
  throw new Error("no lookup in the program");
}

/** Values worth trying: all bytes, and for eight bytes the neighbours of every power of two. */
export function candidates(width: Width): bigint[] {
  const all = Array.from({ length: 256 }, (_, v) => BigInt(v));
  if (width === 1) return all;
  const far: bigint[] = [256n, (1n << 64n) - 1n]; // the first that a byte can't hold, and -1 to a signed test
  for (let b = 8n; b <= 64n; b++) for (let d = -33n; d <= 33n; d++) far.push(wrap((1n << b) + d, 64));
  return [...all, ...far];
}

export interface Miss {
  value: bigint;
  index: bigint;
}

const misses = new Map<string, Miss | null>();

/** The first value for which the program reads outside its table, or null if none does. */
export function miss(id: string): Miss | null {
  if (!misses.has(id)) misses.set(id, search(id));
  return misses.get(id)!;
}

function search(id: string): Miss | null {
  const [width] = split(id);
  for (const value of candidates(width)) {
    const index = run(programs[id].code, value);
    if (index !== null && (index < 0n || index >= BigInt(TABLE))) return { value, index };
  }
  return null;
}

/** The smallest and largest index a safe program reads. */
export function indexes(id: string): [bigint, bigint] {
  const read = candidates(split(id)[0]).map((v) => run(programs[id].code, v)).filter((i) => i !== null);
  return [read.reduce((a, b) => (b < a ? b : a)), read.reduce((a, b) => (b > a ? b : a))];
}

export const isSafe = (id: string): boolean => miss(id) === null;

// ---- Reading the kernel's notes

/** A register's note from the log, as words: "0 to 15", "any number". */
export function words(note: string): string {
  if (/^-?\d+$/.test(note)) return note;
  const get = (k: string): string | undefined => note.match(new RegExp(`(?:^scalar\\(|[,=])${k}=(?:[a-z0-9]+=)*(-?(?:0x)?[0-9a-f]+)`))?.[1];
  const big = (s: string): string => (s.startsWith("0x") ? (/^0xf+$/.test(s) && s.length > 6 ? `2^${(s.length - 2) * 4} - 1` : String(Number(s))) : s);
  const lo = get("umin") ?? get("smin");
  const hi = get("umax") ?? get("smax");
  if (lo === undefined && hi === undefined) return "any number";
  if (lo === undefined) return `at most ${big(hi!)}, maybe negative`;
  return `${big(lo)} to ${big(hi!)}`;
}

/** The program to look at next: the telling ones first, then the rest of the sheet. */
const TOUR = ["1:mod10", "8:shr4", "1:gt16", "8:sgt15", "1:test_double", "8:test_double", "1:sub_self", "8:div16"];
export const next = (done: Set<string>): string | undefined => [...TOUR, ...keys].find((id) => !done.has(id));

export interface Line {
  code: string;
  /** What a note says after this instruction; two when the kernels differ. */
  notes: string[];
  slot?: "width" | "limit";
  dim?: boolean;
}

/** The program's lines with the notes that matter beside them. */
export function listing(id: string): Line[] {
  const [width, limit] = split(id);
  const p = programs[id];
  const load = p.code.findIndex((c) => /^r1 = \*\(u/.test(c));
  const use = p.code.findIndex((c) => c === "r5 += r1");
  const head = ["r2: packet", "r3: end of packet", "", "", "table: 16 bytes", "", `r4: packet + ${width}`, `packet: ${width === 1 ? "1 byte is" : "8 bytes are"} there`];
  const by = KERNELS.map((k) => words(p[k].r1));
  const both = (f: (w: string, i: number) => string): string[] => (by[0] === by[1] ? [f(by[0], 0)] : by.map((w, i) => `${f(w, i)} (${KERNELS[i]})`));
  const r6 = limit === "test_double" ? { "r6 = r1": "r6: same as r1", "r6 <<= 1": width === 1 ? "r6: 0 to 510" : "r6: any even number", if: "r6: 0 to 30" } : null;
  // 6.18 and 7.4 refuse some programs at the addition and others at the read.
  const stops = (at: number): string[] => {
    const here = KERNELS.filter((k) => !p[k].loads && at === (p[k].says!.startsWith("math") ? use : use + 1));
    return here.length === 2 ? ["both kernels stop here"] : here.map((k) => `${k} stops here`);
  };
  const lines: Line[] = p.code.map((c, i) => {
    const code = c.replace(/goto pc\+\d+/, "goto exit").replace(/0x([0-9a-f]+)/, (h) => String(Number(h)));
    if (i < load) return { code, notes: head[i] ? [head[i]] : [], dim: true };
    if (i === load) return { code, notes: [`r1: ${width === 1 ? "0 to 255" : "any number"}`], slot: "width" };
    if (i < use - 2) {
      const last = i === use - 3;
      if (r6) return { code, notes: c.startsWith("if") ? [r6.if, `r1: ${by[0]}`] : [r6[c as "r6 = r1"]], slot: "limit" };
      return { code, notes: last ? both((w) => `r1: ${w}`) : ["r6: same as r1"], slot: "limit" };
    }
    if (i === use - 1) return { code, notes: ["r5: start of table"] };
    if (i === use) return { code, notes: stops(i).length ? stops(i) : [`r5: table + (${by[0]})`] };
    return { code, notes: stops(i) };
  });
  if (limit === "none") lines.splice(load + 1, 0, { code: "(no limit)", notes: [], slot: "limit" });
  return lines;
}

export interface Tally {
  ruled: number;
  right: number;
  refusedSafe: { [K in Kernel]: number };
}

/** guesses holds what the reader said ("safe" or not), or null where the answer was only shown. */
export function tally(guesses: Map<string, boolean | null>): Tally {
  const t: Tally = { ruled: 0, right: 0, refusedSafe: { "6.18": 0, "7.4": 0 } };
  for (const [id, said] of guesses) {
    const safe = isSafe(id);
    if (said !== null) {
      t.ruled++;
      if (said === safe) t.right++;
    }
    for (const k of KERNELS) if (safe && !programs[id][k].loads) t.refusedSafe[k]++;
  }
  return t;
}
