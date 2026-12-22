// The torn page figure's model: a simplified PostgreSQL heap page, the WAL
// records one transaction writes to it after a checkpoint, PostgreSQL's page
// checksum, and crash recovery with and without full-page writes. A tear is a
// 16-bit mask: bit i set means 512-byte sector i of the page write reached
// disk with the new contents. Pure functions, so the build, the browser and
// the tests compute the same results.
//
// Page layout follows PostgreSQL 16 (bufpage.h, itemid.h, htup_details.h):
// a 24-byte header (pd_lsn, pd_checksum, pd_flags, pd_lower, pd_upper,
// pd_special, pd_pagesize_version, pd_prune_xid), 4-byte line pointers
// (lp_off:15, lp_flags:2, lp_len:15) and tuples with a 23-byte header padded
// to 24. Redo is simplified to the steps that read the page: pruning marks
// dead items LP_DEAD and compacts the remaining tuples toward the end of the
// page (PageRepairFragmentation), and an update stamps the old tuple's xmax
// and adds the new version below pd_upper.

export const BLCKSZ = 8192;
export const SECTOR = 512;
export const SECTORS = BLCKSZ / SECTOR;
export const ALL = (1 << SECTORS) - 1;

const HEADER = 24;
const LP_NORMAL = 1;
const LP_DEAD = 3;
const TUPLE_HEADER = 24;
const ROW_DATA = 8 + 240; // int4 id, int4 balance, 240 bytes of text
export const TUPLE_LEN = TUPLE_HEADER + ROW_DATA;
const maxalign = (n: number) => (n + 7) & ~7;

// ---- PostgreSQL's page checksum (src/include/storage/checksum_impl.h).

const N_SUMS = 32;
const FNV_PRIME = 16777619;
const BASE = [
  0x5b1f36e9, 0xb8525960, 0x02ab50aa, 0x1de66d2a, 0x79ff467a, 0x9bb9f8a3, 0x217e7cd2, 0x83e13d2c,
  0xf8d4474f, 0xe39eb970, 0x42c6ae16, 0x993216fa, 0x7b093b5d, 0x98daff3c, 0xf718902a, 0x0b1c9cdb,
  0xe58f764b, 0x187636bc, 0x5d7b3bb1, 0xe73de7de, 0x92bec979, 0xcca6c0b2, 0x304a0979, 0x85aa43d4,
  0x783125bb, 0x6ca8eaa2, 0xe407eac6, 0x4b5cfc3e, 0x9fbf8c76, 0x15ca20be, 0xf2ca9fd3, 0x959bd756,
];

const comp = (sum: number, value: number): number => {
  const tmp = (sum ^ value) >>> 0;
  return ((Math.imul(tmp, FNV_PRIME) >>> 0) ^ (tmp >>> 17)) >>> 0;
};

/** pg_checksum_page(page, blkno): the 16-bit checksum, computed with pd_checksum taken as zero. */
export function pageChecksum(page: Uint8Array, blkno = 0): number {
  const view = new DataView(page.buffer, page.byteOffset, BLCKSZ);
  const sums = BASE.slice();
  const rows = BLCKSZ / (4 * N_SUMS);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < N_SUMS; j++) {
      const off = (i * N_SUMS + j) * 4;
      let word = view.getUint32(off, true);
      if (off === 8) word &= 0xffff0000; // pd_checksum (bytes 8-9) counts as zero
      sums[j] = comp(sums[j], word);
    }
  }
  for (let i = 0; i < 2; i++) for (let j = 0; j < N_SUMS; j++) sums[j] = comp(sums[j], 0);
  let result = 0;
  for (let j = 0; j < N_SUMS; j++) result = (result ^ sums[j]) >>> 0;
  result = (result ^ blkno) >>> 0;
  return (result % 65535) + 1;
}

// ---- Page accessors.

const u16 = (p: Uint8Array, o: number) => p[o] | (p[o + 1] << 8);
const u32 = (p: Uint8Array, o: number) => (p[o] | (p[o + 1] << 8) | (p[o + 2] << 16) | (p[o + 3] << 24)) >>> 0;
const put16 = (p: Uint8Array, o: number, v: number) => {
  p[o] = v & 0xff;
  p[o + 1] = (v >>> 8) & 0xff;
};
const put32 = (p: Uint8Array, o: number, v: number) => {
  for (let i = 0; i < 4; i++) p[o + i] = (v >>> (8 * i)) & 0xff;
};

export const pageLsn = (p: Uint8Array): number => u32(p, 4); // xlogid is 0 throughout
const setLsn = (p: Uint8Array, lsn: number) => {
  put32(p, 0, 0);
  put32(p, 4, lsn);
};
export const storedChecksum = (p: Uint8Array): number => u16(p, 8);
export const lower = (p: Uint8Array): number => u16(p, 12);
export const upper = (p: Uint8Array): number => u16(p, 14);
const maxOff = (p: Uint8Array) => (lower(p) - HEADER) / 4;

export interface ItemId {
  off: number;
  flags: number;
  len: number;
}
export function itemId(p: Uint8Array, offnum: number): ItemId {
  const w = u32(p, HEADER + 4 * (offnum - 1));
  return { off: w & 0x7fff, flags: (w >>> 15) & 3, len: (w >>> 17) & 0x7fff };
}
function setItemId(p: Uint8Array, offnum: number, id: ItemId) {
  put32(p, HEADER + 4 * (offnum - 1), ((id.off & 0x7fff) | ((id.flags & 3) << 15) | ((id.len & 0x7fff) << 17)) >>> 0);
}

/** Adds a tuple at offnum, below pd_upper, as PageAddItem does. */
function addItem(p: Uint8Array, offnum: number, tuple: Uint8Array) {
  const up = upper(p) - maxalign(tuple.length);
  p.set(tuple, up);
  setItemId(p, offnum, { off: up, flags: LP_NORMAL, len: tuple.length });
  put16(p, 12, Math.max(lower(p), HEADER + 4 * offnum));
  put16(p, 14, up);
}

export interface Row {
  id: number;
  balance: number;
  xmin: number;
  xmax: number;
}

function tupleBytes(row: Row, flags: number, offnum: number): Uint8Array {
  const t = new Uint8Array(TUPLE_LEN);
  put32(t, 0, row.xmin);
  put32(t, 4, row.xmax);
  put16(t, 16, offnum); // t_ctid = (0, offnum)
  put16(t, 18, 2); // natts
  put16(t, 20, flags);
  t[22] = TUPLE_HEADER; // t_hoff
  put32(t, 24, row.id);
  put32(t, 28, row.balance);
  const text = `account ${String(row.id).padStart(2, "0")} v${row.xmin} `;
  for (let i = 0; i < ROW_DATA - 8; i++) t[32 + i] = text.charCodeAt(i % text.length);
  return t;
}

// ---- The scenario.

export const ROWS = 29;
export const DELETED = [2, 6, 9, 13, 17, 20, 23, 26, 28];
export const XID = 1000;
export const FROM = 5;
export const TO = 12;
export const AMOUNT = 10;
export const CHECKPOINT_LSN = 0x3000028;

export type Rec =
  | { kind: "PRUNE"; lsn: number; len: number; dead: number[] }
  | { kind: "HOT_UPDATE"; lsn: number; len: number; oldOff: number; newOff: number; xid: number; tuple: Uint8Array }
  | { kind: "COMMIT"; lsn: number; len: number; xid: number };

/** The page as the checkpoint left it on disk, with a valid checksum. */
export function oldPage(): Uint8Array {
  const p = new Uint8Array(BLCKSZ);
  put16(p, 12, HEADER);
  put16(p, 14, BLCKSZ);
  put16(p, 16, BLCKSZ);
  put16(p, 18, BLCKSZ | 4);
  for (let id = 1; id <= ROWS; id++) {
    const dead = DELETED.includes(id);
    addItem(p, id, tupleBytes({ id, balance: 100 * id, xmin: 500 + id, xmax: dead ? 900 + id : 0 }, dead ? 0x0500 : 0x0900, id));
  }
  setLsn(p, CHECKPOINT_LSN - 0x2a0);
  put16(p, 8, pageChecksum(p));
  return p;
}

const recLen = (r: { kind: string; tuple?: Uint8Array; dead?: number[] }) =>
  r.kind === "PRUNE" ? 24 + 2 * (r.dead?.length ?? 0) + 8 : r.kind === "HOT_UPDATE" ? 24 + 14 + (r.tuple!.length - 23) : 34;

/** The transaction's WAL records after the checkpoint, before any full-page image is attached. */
export function records(): Rec[] {
  const base = oldPage();
  const rowAt = (off: number) => {
    const id = itemId(base, off);
    return { id: u32(base, id.off + 24), balance: u32(base, id.off + 28) };
  };
  const a = rowAt(FROM);
  const b = rowAt(TO);
  const out: Rec[] = [];
  let lsn = CHECKPOINT_LSN;
  const push = (r: Omit<Rec, "lsn" | "len"> & { kind: Rec["kind"] }) => {
    const len = recLen(r as never);
    out.push({ ...(r as object), lsn, len } as Rec);
    lsn += maxalign(len);
  };
  push({ kind: "PRUNE", dead: [...DELETED] } as never);
  push({ kind: "HOT_UPDATE", oldOff: FROM, newOff: ROWS + 1, xid: XID, tuple: tupleBytes({ id: a.id, balance: a.balance - AMOUNT, xmin: XID, xmax: 0 }, 0x2800, ROWS + 1) } as never);
  push({ kind: "HOT_UPDATE", oldOff: TO, newOff: ROWS + 2, xid: XID, tuple: tupleBytes({ id: b.id, balance: b.balance + AMOUNT, xmin: XID, xmax: 0 }, 0x2800, ROWS + 2) } as never);
  push({ kind: "COMMIT", xid: XID } as never);
  return out;
}

/** Applies one record to the page in place (the same code does the change and redoes it). */
export function apply(p: Uint8Array, r: Rec): void {
  if (r.kind === "COMMIT") return;
  if (r.kind === "PRUNE") {
    for (const off of r.dead) setItemId(p, off, { off: 0, flags: LP_DEAD, len: 0 });
    // PageRepairFragmentation: move the live tuples, highest offset first, to the end of the page.
    const live: { offnum: number; id: ItemId }[] = [];
    for (let o = 1; o <= maxOff(p); o++) {
      const id = itemId(p, o);
      if (id.flags === LP_NORMAL) live.push({ offnum: o, id });
    }
    live.sort((x, y) => y.id.off - x.id.off);
    let up = u16(p, 16);
    const copy = p.slice();
    for (const { offnum, id } of live) {
      up -= maxalign(id.len);
      p.set(copy.subarray(id.off, id.off + id.len), up);
      setItemId(p, offnum, { ...id, off: up });
    }
    put16(p, 14, up);
  } else {
    const old = itemId(p, r.oldOff);
    put32(p, old.off + 4, r.xid);
    put16(p, old.off + 12, 0); // t_ctid = (0, newOff)
    put16(p, old.off + 14, 0);
    put16(p, old.off + 16, r.newOff);
    put16(p, old.off + 18, u16(p, old.off + 18) | 0x4000); // HEAP_HOT_UPDATED
    addItem(p, r.newOff, r.tuple);
  }
  setLsn(p, r.lsn);
}

/** The committed page: every record applied to the checkpoint's page, checksum set as when it is written. */
export function newPage(): Uint8Array {
  const p = oldPage();
  for (const r of records()) apply(p, r);
  put16(p, 8, pageChecksum(p));
  return p;
}

/** The image the PRUNE record carries with full_page_writes on: the page after the change, minus the hole. */
export function fullPageImage(): { page: Uint8Array; bytes: number } {
  const p = oldPage();
  apply(p, records()[0]);
  const bytes = BLCKSZ - (upper(p) - lower(p));
  const img = p.slice();
  img.fill(0, lower(p), upper(p));
  return { page: img, bytes };
}

export function torn(oldP: Uint8Array, newP: Uint8Array, mask: number): Uint8Array {
  const p = oldP.slice();
  for (let s = 0; s < SECTORS; s++) if (mask & (1 << s)) p.set(newP.subarray(s * SECTOR, (s + 1) * SECTOR), s * SECTOR);
  return p;
}

/** Bytes that hold page contents: header, line pointers and tuple space, not the hole between them or the checksum. */
export function contentMask(p: Uint8Array): Uint8Array {
  const m = new Uint8Array(BLCKSZ).fill(1);
  m[8] = m[9] = 0;
  const lo = Math.min(lower(p), BLCKSZ);
  const hi = Math.min(Math.max(upper(p), lo), BLCKSZ);
  m.fill(0, lo, hi);
  return m;
}

/** Sectors in which a differs from the reference page, over the reference's content bytes. */
export function diffSectors(a: Uint8Array, ref: Uint8Array): number {
  const m = contentMask(ref);
  let out = 0;
  for (let s = 0; s < SECTORS; s++) {
    for (let i = s * SECTOR; i < (s + 1) * SECTOR; i++) {
      if (m[i] && a[i] !== ref[i]) {
        out |= 1 << s;
        break;
      }
    }
  }
  return out;
}

/** Rows (account id, balance) visible as live tuples on a page, read as recovery left it. */
export function liveRows(p: Uint8Array): { offnum: number; id: number; balance: number; xmin: number; xmax: number }[] {
  const rows = [];
  const n = Math.min(maxOff(p), 64);
  for (let o = 1; o <= n; o++) {
    const id = itemId(p, o);
    if (id.flags !== LP_NORMAL || id.off + 32 > BLCKSZ) continue;
    const xmax = u32(p, id.off + 4);
    rows.push({ offnum: o, id: u32(p, id.off + 24), balance: u32(p, id.off + 28), xmin: u32(p, id.off), xmax });
  }
  return rows;
}

export type Mode = "pg" | "sqlite";

export interface Step {
  text: string;
  tone: "ok" | "bad" | "skip" | "info";
}

export interface Outcome {
  mode: Mode;
  mask: number;
  /** "old", "new" or "mixed": what the torn page on disk equals. */
  disk: "old" | "new" | "mixed";
  checksumStored: number;
  checksumComputed: number;
  checksumOk: boolean;
  /** Recovery stopped at a checksum failure (PostgreSQL, data_checksums on, no image). */
  stopped: boolean;
  steps: Step[];
  /** The page recovery produced, or with checksums off for a stopped recovery, the page redo would leave. */
  result: Uint8Array;
  /** The page recovery should produce: the last committed version. */
  expected: Uint8Array;
  diff: number;
  matches: boolean;
}

export interface Context {
  old: Uint8Array;
  new: Uint8Array;
  recs: Rec[];
  fpi: { page: Uint8Array; bytes: number };
  /** Sectors whose content differs between the old and new page. */
  changed: number;
}

export function context(): Context {
  const old = oldPage();
  const nw = newPage();
  let changed = 0;
  for (let s = 0; s < SECTORS; s++) {
    for (let i = s * SECTOR; i < (s + 1) * SECTOR; i++) {
      if (old[i] !== nw[i]) {
        changed |= 1 << s;
        break;
      }
    }
  }
  return { old, new: nw, recs: records(), fpi: fullPageImage(), changed };
}

export const hexLsn = (lsn: number): string => `0/${lsn.toString(16).toUpperCase().padStart(8, "0")}`;

/** Recovery of the torn page. */
export function recover(ctx: Context, mask: number, mode: Mode, fpw: boolean): Outcome {
  const disk = torn(ctx.old, ctx.new, mask);
  const kind = (mask & ctx.changed) === 0 ? "old" : (mask & ctx.changed) === ctx.changed ? "new" : "mixed";
  const stored = storedChecksum(disk);
  const computed = pageChecksum(disk);
  const ok = stored === computed;
  const steps: Step[] = [];
  const hex = (n: number) => `0x${n.toString(16).padStart(4, "0")}`;

  if (mode === "sqlite") {
    // Rollback journal: the original page was journaled and synced before the
    // database file was written, and the journal is deleted only after that
    // write is synced, so a torn database write always finds a hot journal.
    steps.push({ text: "A hot journal is present, so the transaction had not committed.", tone: "info" });
    steps.push({ text: "The journaled original page is written back over the torn page.", tone: "ok" });
    const result = ctx.old.slice();
    const diff = diffSectors(result, ctx.old);
    return { mode, mask, disk: kind, checksumStored: stored, checksumComputed: computed, checksumOk: ok, stopped: false, steps, result, expected: ctx.old, diff, matches: diff === 0 };
  }

  let page: Uint8Array;
  let stopped = false;
  let first = 0;
  if (fpw) {
    page = ctx.fpi.page.slice();
    steps.push({ text: `${ctx.recs[0].kind} at ${hexLsn(ctx.recs[0].lsn)} carries a full-page image: restored, and the torn page is never read.`, tone: "ok" });
    first = 1;
  } else {
    page = disk.slice();
    if (ok) {
      steps.push({ text: `Block 0 read: stored checksum ${hex(stored)}, computed ${hex(computed)}, valid.`, tone: "ok" });
    } else {
      stopped = true;
      steps.push({ text: `Block 0 read: stored checksum ${hex(stored)}, computed ${hex(computed)}. Recovery stops with "invalid page in block 0".`, tone: "bad" });
    }
  }
  const redo: Step[] = [];
  for (let i = first; i < ctx.recs.length; i++) {
    const r = ctx.recs[i];
    if (r.kind === "COMMIT") continue;
    const pl = pageLsn(page);
    if (pl >= r.lsn) {
      redo.push({ text: `${r.kind} at ${hexLsn(r.lsn)}: page LSN ${hexLsn(pl)} is not older, skipped.`, tone: "skip" });
    } else {
      apply(page, r);
      redo.push({ text: `${r.kind} at ${hexLsn(r.lsn)}: page LSN ${hexLsn(pl)} is older, applied.`, tone: "info" });
    }
  }
  if (stopped) {
    steps.push({ text: "With data_checksums off, the PostgreSQL 16 default, redo would continue:", tone: "info" });
  }
  steps.push(...redo);
  const diff = diffSectors(page, ctx.new);
  return { mode, mask, disk: kind, checksumStored: stored, checksumComputed: computed, checksumOk: ok, stopped, steps, result: page, expected: ctx.new, diff, matches: diff === 0 };
}

/** A short description of what a sector of the committed page holds. */
export function sectorLabel(ctx: Context, s: number): string {
  if (s === 0) return "header";
  const p = ctx.new;
  const lo = s * SECTOR;
  const hi = lo + SECTOR;
  const items: { off: number; acct: number }[] = [];
  for (let o = 1; o <= maxOff(p); o++) {
    const id = itemId(p, o);
    if (id.flags !== LP_NORMAL) continue;
    if (id.off < hi && id.off + id.len > lo) items.push({ off: id.off, acct: u32(p, id.off + 24) });
  }
  const ids = items.sort((a, b) => a.off - b.off).map((i) => i.acct);
  return ids.length ? ids.join(" ") : "free";
}

/** Tuples of the expected page that the recovered page does not hold byte for byte: [offnum, account]. */
export function wrongTuples(result: Uint8Array, expected: Uint8Array): { offnum: number; acct: number }[] {
  const out: { offnum: number; acct: number }[] = [];
  for (let o = 1; o <= maxOff(expected); o++) {
    const e = itemId(expected, o);
    if (e.flags !== LP_NORMAL) continue;
    const acct = u32(expected, e.off + 24);
    if (HEADER + 4 * o > lower(result)) {
      out.push({ offnum: o, acct });
      continue;
    }
    const g = itemId(result, o);
    let same = g.flags === e.flags && g.len === e.len && g.off === e.off;
    for (let i = 0; same && i < e.len; i++) same = result[g.off + i] === expected[e.off + i];
    if (!same) out.push({ offnum: o, acct });
  }
  return out;
}

export const tupleCount = (p: Uint8Array): number => {
  let n = 0;
  for (let o = 1; o <= maxOff(p); o++) if (itemId(p, o).flags === LP_NORMAL) n++;
  return n;
};

/** Sectors of a page that lie wholly in its hole (free space). */
export function freeSectors(p: Uint8Array): number {
  let out = 0;
  for (let s = 0; s < SECTORS; s++) if (s * SECTOR >= lower(p) && (s + 1) * SECTOR <= upper(p)) out |= 1 << s;
  return out;
}
