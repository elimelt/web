// A small Bigtable of the site's own links, built the way Chang et al. (2006)
// describe: rows sorted by name, cut into tablets, each tablet a memtable and a
// few immutable sorted files, each file cut into blocks with an index of first
// keys. Block, memtable and tablet sizes are scaled down. No DOM.

import packed from "./cells.json" with { type: "json" };

export interface Cell {
  row: string;
  note: string;
  words: string;
  day: string;
  /** Place of the note in the order the notes were written in. */
  at: number;
  bytes: number;
}

export interface Block {
  cells: Cell[];
  bytes: number;
}

export interface Filter {
  bits: Uint8Array;
  size: number;
}

export interface SSTable {
  name: string;
  blocks: Block[];
  rows: number;
  bytes: number;
  filter: Filter;
}

export interface Tablet {
  /** Every row name up to and including this one, from the tablet before; null for the last. */
  end: string | null;
  rows: string[];
  files: SSTable[];
  memory: Cell[];
  bytes: number;
}

export const BLOCK = 1024;
export const TABLETS = 8;
/** A tablet's memtable is written out as a file when it holds this much. */
export const MEMTABLE = 9 * 1024;
export const FILTER_BITS = 10;
const PROBES = 7;

const utf8 = new TextEncoder();
/** Row, column and words, 8 bytes of time, and three 2-byte lengths. */
const sizeOf = (row: string, note: string, words: string): number => utf8.encode(`${row}anchor:${note}${words}`).length + 14;

/** All cells, sorted by row name and then column. */
export const CELLS: Cell[] = (() => {
  let row = "";
  return packed.cells.split("\n").map((line) => {
    const [shared, rest, n, words] = line.split("\t");
    row = row.slice(0, Number(shared)) + rest;
    const [day, note] = packed.notes[Number(n)].split(" ");
    return { row, note, words, day, at: Number(n), bytes: sizeOf(row, note, words) };
  });
})();

export const ROWS: string[] = CELLS.map((c) => c.row).filter((r, i, all) => r !== all[i - 1]);

/** First index whose item is not below key. */
export function lowerBound(items: readonly string[], key: string): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** An address as a row name: the host turned around, then the path. "" if there is no host in it. */
export function rowName(address: string): string {
  const s = address.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/#.*$/, "");
  const m = /^([^/?]*)(.*)$/.exec(s)!;
  const host = m[1].toLowerCase().split(".").filter(Boolean).reverse().join(".");
  if (!host) return "";
  return host + (m[2].startsWith("/") ? m[2] : `/${m[2]}`);
}

/** The address a row name stands for. */
export function address(row: string): string {
  const cut = row.indexOf("/");
  return row.slice(0, cut).split(".").reverse().join(".") + row.slice(cut);
}

/** FNV-1a from a chosen start; two of them give every probe of the filter. */
function hash(s: string, h: number): number {
  for (const b of utf8.encode(s)) h = Math.imul(h ^ b, 0x01000193);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

const probes = (row: string, size: number): number[] => {
  const a = hash(row, 0x811c9dc5);
  const b = (hash(row, 0x5bd1e995) | 1) >>> 0;
  return Array.from({ length: PROBES }, (_, i) => (a + i * b) % size);
};

export function makeFilter(rows: readonly string[], perRow = FILTER_BITS): Filter {
  const size = Math.max(64, rows.length * perRow);
  const bits = new Uint8Array(Math.ceil(size / 8));
  for (const r of rows) for (const p of probes(r, size)) bits[p >> 3] |= 1 << (p & 7);
  return { bits, size };
}

export const mayHold = (f: Filter, row: string): boolean => probes(row, f.size).every((p) => f.bits[p >> 3] & (1 << (p & 7)));

const order = (a: Cell, b: Cell): number => (a.row < b.row ? -1 : a.row > b.row ? 1 : a.note < b.note ? -1 : a.note > b.note ? 1 : 0);

export function writeFile(name: string, cells: readonly Cell[]): SSTable {
  const blocks: Block[] = [];
  for (const c of [...cells].sort(order)) {
    const last = blocks.at(-1);
    if (last && last.bytes + c.bytes <= BLOCK) {
      last.cells.push(c);
      last.bytes += c.bytes;
    } else blocks.push({ cells: [c], bytes: c.bytes });
  }
  const rows = [...new Set(cells.map((c) => c.row))];
  return { name, blocks, rows: rows.length, bytes: blocks.reduce((n, b) => n + b.bytes, 0), filter: makeFilter(rows) };
}

/** The table as it stands after the notes' links were written, oldest note first. */
export function build(cells: readonly Cell[] = CELLS): Tablet[] {
  const total = cells.reduce((n, c) => n + c.bytes, 0);
  const tablets: Tablet[] = [];
  let here: Cell[] = [];
  let seen = 0;
  let file = 0;
  const close = (end: string | null) => {
    const files: SSTable[] = [];
    let memory: Cell[] = [];
    let held = 0;
    for (const c of [...here].sort((a, b) => a.at - b.at || order(a, b))) {
      memory.push(c);
      held += c.bytes;
      if (held >= MEMTABLE) {
        files.push(writeFile(`f${String(++file).padStart(2, "0")}`, memory));
        memory = [];
        held = 0;
      }
    }
    tablets.push({ end, rows: [...new Set(here.map((c) => c.row))], files, memory: memory.sort(order), bytes: here.reduce((n, c) => n + c.bytes, 0) });
    here = [];
  };
  cells.forEach((c, i) => {
    here.push(c);
    seen += c.bytes;
    // A tablet ends at the end of a row, once it has its share of the bytes.
    if (cells[i + 1] && cells[i + 1].row !== c.row && seen >= (total * (tablets.length + 1)) / TABLETS) close(c.row);
  });
  close(null);
  return tablets;
}

export const findTablet = (tablets: readonly Tablet[], row: string): number => tablets.findIndex((t) => t.end === null || row <= t.end);

/** The one block of a file that can hold the first cell of a row, by its index of last rows; -1 if the row lies past the end. */
export function findBlock(f: SSTable, row: string): number {
  let lo = 0;
  let hi = f.blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (f.blocks[mid].cells.at(-1)!.row < row) lo = mid + 1;
    else hi = mid;
  }
  return lo < f.blocks.length ? lo : -1;
}

export interface FileRead {
  file: number;
  /** "skipped": the filter says the row isn't here. "past": outside the file's range, known from the index. */
  why: "read" | "skipped" | "past";
  blocks: number[];
  cells: Cell[];
}

export interface Read {
  row: string;
  tablet: number;
  memory: Cell[];
  files: FileRead[];
  cells: Cell[];
  blocks: number;
  bytes: number;
  wanted: number;
}

/** Reads one row from the memtable and every file of its tablet. */
export function read(tablets: readonly Tablet[], row: string, filters: boolean): Read {
  const t = findTablet(tablets, row);
  const tablet = tablets[t];
  const memory = tablet.memory.filter((c) => c.row === row);
  const files = tablet.files.map((f, file): FileRead => {
    if (filters && !mayHold(f.filter, row)) return { file, why: "skipped", blocks: [], cells: [] };
    let b = findBlock(f, row);
    if (b < 0) return { file, why: "past", blocks: [], cells: [] };
    const blocks: number[] = [];
    const cells: Cell[] = [];
    // A row's cells may run on into the next blocks.
    for (; b < f.blocks.length; b++) {
      blocks.push(b);
      cells.push(...f.blocks[b].cells.filter((c) => c.row === row));
      if (f.blocks[b].cells.at(-1)!.row !== row) break;
      if (f.blocks[b + 1]?.cells[0].row !== row) break;
    }
    return { file, why: "read", blocks, cells };
  });
  const disk = files.flatMap((f) => f.cells);
  return {
    row,
    tablet: t,
    memory,
    files,
    cells: [...memory, ...disk].sort(order),
    blocks: files.reduce((n, f) => n + f.blocks.length, 0),
    bytes: files.reduce((n, f) => n + f.blocks.reduce((m, b) => m + tablet.files[f.file].blocks[b].bytes, 0), 0),
    wanted: disk.reduce((n, c) => n + c.bytes, 0),
  };
}
