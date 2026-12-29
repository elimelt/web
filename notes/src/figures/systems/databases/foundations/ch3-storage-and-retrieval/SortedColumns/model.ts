// Seven columns of TPC-H's lineitem table at scale factor 0.01, drawn from the
// specification's distributions with the same random stream as
// join-experiments/tpch_gen.py. The rows are sorted by the reader's order of
// columns, and each column is stored as runs or as plain codes, whichever is
// smaller. A code takes as many bits as its column needs.

import { mulberry32 } from "../PageMap/model.ts";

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
/** Bits of one dictionary code. */
export const codeBits = (distinct: number): number => Math.max(1, Math.ceil(Math.log2(distinct)));

export interface ColumnStats {
  column: Column;
  distinct: number;
  runs: number;
  /** One dictionary code per row. */
  raw: number;
  /** One code and one varint run length per run. */
  rle: number;
  /** The smaller of the two. */
  bytes: number;
}

export function columnStats(t: Table, column: Column, perm: Uint32Array): ColumnStats {
  const codes = t.codes[column];
  const distinct = t.values[column].length;
  const bits = codeBits(distinct);
  let lengths = 0;
  let runs = 0;
  let start = 0;
  for (let i = 1; i <= t.rows; i++) {
    if (i < t.rows && codes[perm[i]] === codes[perm[start]]) continue;
    lengths += varint(i - start);
    runs++;
    start = i;
  }
  const raw = Math.ceil((t.rows * bits) / 8);
  const rle = Math.ceil((runs * bits) / 8) + lengths;
  return { column, distinct, runs, raw, rle, bytes: Math.min(raw, rle) };
}

/** Puts a column first and keeps the order of the others: what one more stable sort does. */
export const sortBy = (order: readonly Column[], c: Column): Column[] => [c, ...order.filter((x) => x !== c)];

const day = (y: number, m: number): number => (Date.UTC(y, m - 1, 1) - Date.UTC(1992, 0, 1)) / 864e5;
/** The query's rows: shipped in September 1994. */
export const FROM = day(1994, 9);
export const TO = day(1994, 10);

export interface Found {
  rows: number;
  /** Which of the table's blocks, equal slices of its rows, hold any. */
  blocks: boolean[];
  /** How many do. */
  read: number;
}

export function find(t: Table, perm: Uint32Array, count: number): Found {
  const dates = t.values.l_shipdate as number[];
  const codes = t.codes.l_shipdate;
  const blocks: boolean[] = Array(count).fill(false);
  let rows = 0;
  for (let i = 0; i < t.rows; i++) {
    const d = dates[codes[perm[i]]];
    if (d < FROM || d >= TO) continue;
    rows++;
    blocks[Math.floor((i * count) / t.rows)] = true;
  }
  return { rows, blocks, read: blocks.filter(Boolean).length };
}

export interface Outcome {
  perm: Uint32Array;
  columns: ColumnStats[];
  bytes: number;
  found: Found;
}

export function arrange(t: Table, order: readonly Column[], blocks: number): Outcome {
  const perm = sortOrder(t, order);
  const columns = COLUMNS.map((c) => columnStats(t, c, perm));
  return { perm, columns, bytes: columns.reduce((a, c) => a + c.bytes, 0), found: find(t, perm, blocks) };
}
