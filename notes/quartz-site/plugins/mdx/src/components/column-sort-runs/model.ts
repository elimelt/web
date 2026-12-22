// The column sort-order figure's model. It generates TPC-H lineitem at scale
// factor 0.01 from the specification's column distributions, with the same
// random stream and draw order as join-experiments/tpch_gen.py, sorts the
// rows by the reader's column order, and measures each column's runs and its
// size under run-length encoding and under run-length-encoded bitmaps.

import { mulberry32 } from "../../shared/random";

export const SEED = 20261222;
const N_CUSTOMER = 1500;
const N_SUPPLIER = 100;
const N_PART = 2000;
const N_ORDERS = 15000;
const ORDER_LAST = 2405; // 1998-08-02, days since 1992-01-01
const CURRENTDATE = 1263; // 1995-06-17
const INSTRUCTIONS = ["DELIVER IN PERSON", "COLLECT COD", "NONE", "TAKE BACK RETURN"];
const MODES = ["REG AIR", "AIR", "RAIL", "SHIP", "TRUCK", "MAIL", "FOB"];

export const COLUMNS = ["l_orderkey", "l_shipdate", "l_quantity", "l_shipmode", "l_shipinstruct", "l_returnflag", "l_linestatus"] as const;
export type Column = (typeof COLUMNS)[number];

export interface Table {
  rows: number;
  /** Per column, each row's dictionary code: the rank of its value in sorted order. */
  codes: Record<Column, Uint16Array>;
  /** Per column, the distinct values in sorted order. */
  values: Record<Column, (string | number)[]>;
}

/** Generates the lineitem columns the figure uses, as tpch_gen.py does. */
export function generate(seed = SEED): Table {
  const r = mulberry32(seed);
  const rint = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  for (let i = 0; i < N_CUSTOMER + N_SUPPLIER; i++) rint(0, 24); // customer and supplier nations
  const raw: Record<Column, (string | number)[]> = {
    l_orderkey: [], l_shipdate: [], l_quantity: [], l_shipmode: [], l_shipinstruct: [], l_returnflag: [], l_linestatus: [],
  };
  for (let i = 0; i < N_ORDERS; i++) {
    const okey = Math.floor(i / 8) * 32 + (i % 8) + 1;
    let cust = rint(1, N_CUSTOMER);
    while (cust % 3 === 0) cust = rint(1, N_CUSTOMER);
    const odate = rint(0, ORDER_LAST);
    const lines = rint(1, 7);
    for (let line = 1; line <= lines; line++) {
      rint(1, N_PART); // part key
      rint(0, 3); // supplier choice
      const qty = rint(1, 50);
      rint(0, 10); // discount
      rint(0, 8); // tax
      const ship = odate + rint(1, 121);
      rint(30, 90); // commit date
      const receipt = ship + rint(1, 30);
      const flag = receipt <= CURRENTDATE ? (rint(0, 1) === 0 ? "R" : "A") : "N";
      raw.l_orderkey.push(okey);
      raw.l_shipdate.push(ship);
      raw.l_quantity.push(qty);
      raw.l_returnflag.push(flag);
      raw.l_linestatus.push(ship > CURRENTDATE ? "O" : "F");
      raw.l_shipinstruct.push(INSTRUCTIONS[rint(0, 3)]);
      raw.l_shipmode.push(MODES[rint(0, 6)]);
    }
  }
  const rows = raw.l_orderkey.length;
  const codes = {} as Record<Column, Uint16Array>;
  const values = {} as Record<Column, (string | number)[]>;
  for (const c of COLUMNS) {
    const col = raw[c];
    const distinct = [...new Set(col)].sort((a, b) => (typeof a === "number" ? (a as number) - (b as number) : a < b ? -1 : a > b ? 1 : 0));
    const rank = new Map(distinct.map((v, i) => [v, i]));
    codes[c] = Uint16Array.from(col, (v) => rank.get(v)!);
    values[c] = distinct;
  }
  return { rows, codes, values };
}

/** Row order sorted by the columns in priority order (stable LSD counting sorts). */
export function sortOrder(t: Table, order: readonly Column[]): Uint32Array {
  let perm = Uint32Array.from({ length: t.rows }, (_, i) => i);
  let next = new Uint32Array(t.rows);
  for (let k = order.length - 1; k >= 0; k--) {
    const codes = t.codes[order[k]];
    const counts = new Uint32Array(t.values[order[k]].length + 1);
    for (let i = 0; i < t.rows; i++) counts[codes[perm[i]] + 1]++;
    for (let v = 1; v < counts.length; v++) counts[v] += counts[v - 1];
    for (let i = 0; i < t.rows; i++) next[counts[codes[perm[i]]]++] = perm[i];
    [perm, next] = [next, perm];
  }
  return perm;
}

/** Bytes of an unsigned LEB128 varint. */
export const varint = (n: number): number => (n < 128 ? 1 : n < 16384 ? 2 : n < 2097152 ? 3 : 4);
/** Bytes of one dictionary code. */
export const codeWidth = (distinct: number): number => (distinct <= 256 ? 1 : 2);

export interface ColumnStats {
  column: Column;
  distinct: number;
  runs: number;
  /** Uncompressed dictionary codes. */
  raw: number;
  /** One (code, varint run length) pair per run. */
  rle: number;
  /** One bitmap per distinct value, each as alternating varint run lengths of zeros and ones, trailing zeros omitted. */
  bitmap: number;
  /** Each run as [start row, length, code], for drawing. */
  runList: Uint32Array;
}

export function columnStats(t: Table, column: Column, perm: Uint32Array): ColumnStats {
  const codes = t.codes[column];
  const distinct = t.values[column].length;
  const w = codeWidth(distinct);
  const lastEnd = new Uint32Array(distinct);
  const list: number[] = [];
  let rle = 0;
  let bitmap = 0;
  let start = 0;
  for (let i = 1; i <= t.rows; i++) {
    if (i < t.rows && codes[perm[i]] === codes[perm[start]]) continue;
    const v = codes[perm[start]];
    const len = i - start;
    rle += w + varint(len);
    bitmap += varint(start - lastEnd[v]) + varint(len);
    lastEnd[v] = i;
    list.push(start, len, v);
    start = i;
  }
  return { column, distinct, runs: list.length / 3, raw: t.rows * w, rle, bitmap, runList: Uint32Array.from(list) };
}

export function analyse(t: Table, order: readonly Column[]): ColumnStats[] {
  const perm = sortOrder(t, order);
  return order.map((c) => columnStats(t, c, perm));
}

/** Moves the column at index from to index to. */
export function move<T>(order: readonly T[], from: number, to: number): T[] {
  const out = order.slice();
  const [c] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, c);
  return out;
}

export interface Band {
  y0: number;
  y1: number;
  /** A value's rank, or -1 for a stretch holding several runs. */
  code: number;
  /** For a mixed stretch, log(runs) / log(rows) in it, 0 to 1 in eighths. */
  density: number;
}

/**
 * The column strip, in `height` buckets of rows. A bucket inside one run takes
 * that run's value; a bucket that several runs share is drawn as a mixed
 * stretch. Adjacent buckets that look alike merge into one band.
 */
export function bands(s: ColumnStats, rows: number, height: number): Band[] {
  const out: Band[] = [];
  const list = s.runList;
  let r = 0;
  for (let b = 0; b < height; b++) {
    const lo = Math.floor((b * rows) / height);
    const hi = Math.floor(((b + 1) * rows) / height);
    while (list[r * 3] + list[r * 3 + 1] <= lo) r++;
    let k = r;
    let count = 0;
    while (k * 3 < list.length && list[k * 3] < hi) {
      count++;
      k++;
    }
    const code = count === 1 ? list[r * 3 + 2] : -1;
    const density = count === 1 ? 0 : Math.round((Math.log(count) / Math.log(Math.max(2, hi - lo))) * 8) / 8;
    const prev = out[out.length - 1];
    if (prev && prev.code === code && prev.density === density) prev.y1 = b + 1;
    else out.push({ y0: b, y1: b + 1, code, density });
  }
  return out;
}
