// One recorded attention row (256 scores, 256 values of 64 numbers), cut into
// pieces that are attended separately and put back together. The same two
// functions as merge.py, which the page prints.

export interface RowData {
  keys: number;
  dh: number;
  logits: number[];
  v_f16_b64: string;
  /** The output over all keys, from NumPy in float64. */
  ref: number[];
}

export interface Row {
  keys: number;
  dh: number;
  scores: number[];
  /** Row-major, keys by dh. */
  values: Float64Array;
  ref: number[];
}

export interface Part {
  out: number[];
  /** Logarithm of the sum of e^score over the piece's keys. */
  log: number;
}

function half(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  return e ? sign * (1 + f / 1024) * 2 ** (e - 15) : sign * f * 2 ** -24;
}

export function load(d: RowData): Row {
  const bytes = atob(d.v_f16_b64);
  const values = new Float64Array(d.keys * d.dh);
  for (let i = 0; i < values.length; i++) values[i] = half(bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8));
  return { keys: d.keys, dh: d.dh, scores: d.logits, values, ref: d.ref };
}

export function attend(row: Row, keys: number[]): Part {
  const top = Math.max(...keys.map((k) => row.scores[k]));
  const out = new Array<number>(row.dh).fill(0);
  let total = 0;
  for (const k of keys) {
    const w = Math.exp(row.scores[k] - top);
    total += w;
    for (let c = 0; c < row.dh; c++) out[c] += w * row.values[k * row.dh + c];
  }
  return { out: out.map((x) => x / total), log: top + Math.log(total) };
}

export function merge(a: Part, b: Part): Part {
  const top = Math.max(a.log, b.log);
  const log = top + Math.log(Math.exp(a.log - top) + Math.exp(b.log - top));
  const [wa, wb] = [Math.exp(a.log - log), Math.exp(b.log - log)];
  return { out: a.out.map((x, i) => wa * x + wb * b.out[i]), log };
}

export const plainMean = (parts: Part[]): number[] => parts[0].out.map((_, i) => parts.reduce((s, p) => s + p.out[i], 0) / parts.length);

/** Length of the difference as a share of the right output's length. */
export function off(out: number[], ref: number[]): number {
  return Math.hypot(...out.map((x, i) => x - ref[i])) / Math.hypot(...ref);
}

/** Which keys each piece holds: runs between the cuts, or every nth key. */
export function pieces(n: number, cuts: number[], dealt = false): number[][] {
  const all = Array.from({ length: n }, (_, i) => i);
  if (dealt) return Array.from({ length: cuts.length + 1 }, (_, p) => all.filter((k) => k % (cuts.length + 1) === p));
  return [...cuts, n].map((end, i) => all.slice(i ? cuts[i - 1] : 0, end));
}

export interface Outcome {
  /** Share of the whole weight each piece holds. */
  share: number[];
  merged: number[];
  plain: number[];
  mergedOff: number;
  plainOff: number;
}

export function run(row: Row, cuts: number[], dealt = false): Outcome {
  const parts = pieces(row.keys, cuts, dealt).map((keys) => attend(row, keys));
  const whole = parts.reduce(merge);
  const plain = plainMean(parts);
  return { share: parts.map((p) => Math.exp(p.log - whole.log)), merged: whole.out, plain, mergedOff: off(whole.out, row.ref), plainOff: off(plain, row.ref) };
}

/** Moves cut i as near to `to` as its neighbours allow. */
export function moveCut(cuts: number[], i: number, to: number, n: number): number[] {
  const lo = (cuts[i - 1] ?? 0) + 1;
  const hi = (cuts[i + 1] ?? n) - 1;
  return cuts.with(i, Math.max(lo, Math.min(hi, Math.round(to))));
}

/** Halves the longest piece. */
export function addCut(cuts: number[], n: number): number[] {
  const ends = [0, ...cuts, n];
  let at = 0;
  for (let i = 1; i < ends.length - 1; i++) if (ends[i + 1] - ends[i] > ends[at + 1] - ends[at]) at = i;
  return [...cuts, Math.round((ends[at] + ends[at + 1]) / 2)].sort((a, b) => a - b);
}
