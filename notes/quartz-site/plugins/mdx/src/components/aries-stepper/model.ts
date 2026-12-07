// ARIES restart recovery (Mohan et al., TODS 1992) over a small page store.
//
// Two halves, both free of the DOM:
//
// 1. Normal processing (Engine). Transactions update records (slots) on pages
//    held in a buffer pool. Every change is logged first, with a prevLSN chain
//    per transaction; a page carries the LSN of its latest change (pageLSN);
//    a page may be written to disk at any time once the log is flushed up to
//    its pageLSN (steal, under the WAL rule); commit forces the log (no-force
//    for pages). Rollback writes compensation log records (CLRs). A fuzzy
//    checkpoint writes begin_checkpoint, and later end_checkpoint holding the
//    transaction table and dirty page table as they stood at the begin record.
//    A crash keeps the disk pages and the flushed prefix of the log.
//
// 2. Restart recovery (Rcv), one step at a time: Analysis rebuilds the
//    transaction table and dirty page table from the last complete checkpoint
//    forward; Redo repeats history from the smallest recLSN, applying a logged
//    change only if the page is in the dirty page table, the record is not
//    older than the page's recLSN, and the page's pageLSN is older than the
//    record; Undo rolls back the losers in one backward sweep, writing a CLR
//    for every update it undoes and following a CLR's undoNext pointer instead
//    of undoing it. Recovery may itself crash; recovering again from what was
//    durable gives the same database.

export type Tx = string;
export type PageId = string;
export type Slot = string;

export interface Layout {
  pages: Record<PageId, Slot[]>;
  init: Record<Slot, number>;
}

export interface PageImage {
  lsn: number;
  slots: Record<Slot, number>;
}

export type TxStatus = "running" | "committed" | "aborting";

export interface TTEntry {
  tx: Tx;
  status: TxStatus;
  lastLSN: number;
  undoNext: number;
}

export type Rec =
  | { lsn: number; kind: "update"; tx: Tx; prev: number; page: PageId; slot: Slot; delta: number }
  | { lsn: number; kind: "clr"; tx: Tx; prev: number; page: PageId; slot: Slot; delta: number; undoNext: number; comp: number }
  | { lsn: number; kind: "commit" | "abort" | "end"; tx: Tx; prev: number }
  | { lsn: number; kind: "begin_ckpt" }
  | { lsn: number; kind: "end_ckpt"; begin: number; tt: TTEntry[]; dpt: [PageId, number][] };

export type Event =
  | { op: "update"; tx: Tx; slot: Slot; delta: number }
  | { op: "commit"; tx: Tx }
  | { op: "end"; tx: Tx }
  | { op: "abort"; tx: Tx }
  | { op: "undo"; tx: Tx }
  | { op: "flush"; page: PageId }
  | { op: "begin_ckpt" }
  | { op: "end_ckpt" }
  | { op: "force" };

/** What survives a crash: the disk pages, the durable log and the master record. */
export interface CrashImage {
  layout: Layout;
  log: Rec[];
  disk: Record<PageId, PageImage>;
  master: number; // LSN of the begin_checkpoint of the last complete checkpoint, 0 if none
}

const clonePage = (p: PageImage): PageImage => ({ lsn: p.lsn, slots: { ...p.slots } });
const cloneRec = (r: Rec): Rec => (r.kind === "end_ckpt" ? { ...r, tt: r.tt.map((e) => ({ ...e })), dpt: r.dpt.map((d) => [d[0], d[1]] as [PageId, number]) } : { ...r });

export function pageOf(layout: Layout, slot: Slot): PageId {
  for (const [p, slots] of Object.entries(layout.pages)) if (slots.includes(slot)) return p;
  throw new Error(`no page holds ${slot}`);
}

export function initialDisk(layout: Layout): Record<PageId, PageImage> {
  const disk: Record<PageId, PageImage> = {};
  for (const [p, slots] of Object.entries(layout.pages)) {
    disk[p] = { lsn: 0, slots: Object.fromEntries(slots.map((s) => [s, layout.init[s]])) };
  }
  return disk;
}

// ---------------------------------------------------------------------------
// Normal processing

export interface Engine {
  layout: Layout;
  log: Rec[];
  flushed: number; // log is durable through this LSN
  disk: Record<PageId, PageImage>;
  buf: Record<PageId, PageImage & { recLSN: number }>; // dirty pages only
  tt: Record<Tx, TTEntry>;
  locks: Record<Slot, Tx>;
  master: number;
  ckpt: { begin: number; tt: TTEntry[]; dpt: [PageId, number][] } | null;
}

export function engine(layout: Layout): Engine {
  return { layout, log: [], flushed: 0, disk: initialDisk(layout), buf: {}, tt: {}, locks: {}, master: 0, ckpt: null };
}

function append(e: Engine, r: Omit<Rec, "lsn">): Rec {
  const rec = { ...r, lsn: e.log.length + 1 } as Rec;
  e.log.push(rec);
  return rec;
}

function fetch(e: Engine, page: PageId): PageImage & { recLSN: number } {
  if (!e.buf[page]) e.buf[page] = { ...clonePage(e.disk[page]), recLSN: 0 };
  return e.buf[page];
}

function modify(e: Engine, page: PageId, slot: Slot, delta: number, lsn: number) {
  const b = fetch(e, page);
  b.slots[slot] += delta;
  b.lsn = lsn;
  if (!b.recLSN) b.recLSN = lsn;
}

/** Can this event run now? (Strict two-phase locking on slots, transaction states.) */
export function allowed(e: Engine, ev: Event): boolean {
  const t = "tx" in ev ? e.tt[ev.tx] : undefined;
  switch (ev.op) {
    case "update": {
      if (t && t.status !== "running") return false;
      const holder = e.locks[ev.slot];
      return holder === undefined || holder === ev.tx;
    }
    case "commit":
    case "abort":
      return !!t && t.status === "running";
    case "end":
      return !!t && t.status === "committed";
    case "undo":
      return !!t && t.status === "aborting";
    case "flush":
      return !!e.buf[ev.page];
    case "begin_ckpt":
      return e.ckpt === null;
    case "end_ckpt":
      return e.ckpt !== null;
    case "force":
      return true;
  }
}

/** Applies one event in place and returns the LSN it wrote (0 if none). */
export function step(e: Engine, ev: Event): number {
  if (!allowed(e, ev)) throw new Error(`event not allowed: ${JSON.stringify(ev)}`);
  switch (ev.op) {
    case "update": {
      const page = pageOf(e.layout, ev.slot);
      const t = e.tt[ev.tx] ?? (e.tt[ev.tx] = { tx: ev.tx, status: "running", lastLSN: 0, undoNext: 0 });
      const r = append(e, { kind: "update", tx: ev.tx, prev: t.lastLSN, page, slot: ev.slot, delta: ev.delta });
      modify(e, page, ev.slot, ev.delta, r.lsn);
      t.lastLSN = r.lsn;
      t.undoNext = r.lsn;
      e.locks[ev.slot] = ev.tx;
      return r.lsn;
    }
    case "commit": {
      const t = e.tt[ev.tx];
      const r = append(e, { kind: "commit", tx: ev.tx, prev: t.lastLSN });
      t.lastLSN = r.lsn;
      t.status = "committed";
      e.flushed = r.lsn; // commit forces the log
      release(e, ev.tx);
      return r.lsn;
    }
    case "end": {
      const t = e.tt[ev.tx];
      const r = append(e, { kind: "end", tx: ev.tx, prev: t.lastLSN });
      delete e.tt[ev.tx];
      return r.lsn;
    }
    case "abort": {
      const t = e.tt[ev.tx];
      const r = append(e, { kind: "abort", tx: ev.tx, prev: t.lastLSN });
      t.lastLSN = r.lsn;
      t.status = "aborting";
      return r.lsn;
    }
    case "undo": {
      const t = e.tt[ev.tx];
      if (t.undoNext === 0) {
        const r = append(e, { kind: "end", tx: ev.tx, prev: t.lastLSN });
        delete e.tt[ev.tx];
        release(e, ev.tx);
        return r.lsn;
      }
      const u = e.log[t.undoNext - 1];
      if (u.kind !== "update") throw new Error("undoNext must point at an update");
      const r = append(e, { kind: "clr", tx: ev.tx, prev: t.lastLSN, page: u.page, slot: u.slot, delta: -u.delta, undoNext: u.prev, comp: u.lsn });
      modify(e, u.page, u.slot, -u.delta, r.lsn);
      t.lastLSN = r.lsn;
      t.undoNext = u.prev;
      return r.lsn;
    }
    case "flush": {
      const b = e.buf[ev.page];
      if (e.flushed < b.lsn) e.flushed = b.lsn; // the WAL rule: log first
      e.disk[ev.page] = clonePage(b);
      delete e.buf[ev.page];
      return 0;
    }
    case "begin_ckpt": {
      const r = append(e, { kind: "begin_ckpt" });
      e.ckpt = {
        begin: r.lsn,
        tt: Object.values(e.tt).map((x) => ({ ...x })),
        dpt: Object.entries(e.buf).map(([p, b]) => [p, b.recLSN] as [PageId, number]),
      };
      return r.lsn;
    }
    case "end_ckpt": {
      const c = e.ckpt!;
      const r = append(e, { kind: "end_ckpt", begin: c.begin, tt: c.tt, dpt: c.dpt });
      e.flushed = r.lsn;
      e.master = c.begin; // the master record is updated once end_checkpoint is durable
      e.ckpt = null;
      return r.lsn;
    }
    case "force":
      e.flushed = e.log.length;
      return 0;
  }
}

function release(e: Engine, tx: Tx) {
  for (const [s, holder] of Object.entries(e.locks)) if (holder === tx) delete e.locks[s];
}

/** Writes the given dirty pages (WAL rule applied), then crashes: the buffer pool and the unflushed log tail are lost. */
export function crash(e: Engine, writePages: PageId[] = []): CrashImage {
  for (const p of writePages) if (e.buf[p]) step(e, { op: "flush", page: p });
  const disk: Record<PageId, PageImage> = {};
  for (const [p, img] of Object.entries(e.disk)) disk[p] = clonePage(img);
  return { layout: e.layout, log: e.log.slice(0, e.flushed).map(cloneRec), disk, master: e.master };
}

// ---------------------------------------------------------------------------
// Restart recovery

export type Phase = "analysis" | "redo" | "undo" | "done";

export interface Mark {
  lsn?: number; // the log record this step read
  wrote?: number[]; // LSNs this step appended
  page?: PageId;
  slot?: Slot;
  outcome?: "applied" | "skipped" | "undone" | "jump" | "table" | "start";
}

export interface Rcv {
  layout: Layout;
  phase: Phase;
  log: Rec[];
  crashEnd: number; // last LSN that survived the crash
  disk: Record<PageId, PageImage>;
  buf: Record<PageId, PageImage>;
  master: number;
  tt: Record<Tx, TTEntry>;
  dpt: Record<PageId, number>;
  cursor: number;
  scanEnd: number;
  redoLSN: number;
  toUndo: number[];
  note: string;
  mark: Mark;
  steps: number;
}

const cloneRcv = (s: Rcv): Rcv => ({
  ...s,
  log: s.log, // records are immutable once written; appends copy the array
  disk: Object.fromEntries(Object.entries(s.disk).map(([p, i]) => [p, clonePage(i)])),
  buf: Object.fromEntries(Object.entries(s.buf).map(([p, i]) => [p, clonePage(i)])),
  tt: Object.fromEntries(Object.entries(s.tt).map(([t, x]) => [t, { ...x }])),
  dpt: { ...s.dpt },
  toUndo: [...s.toUndo],
  mark: {},
});

export function describe(r: Rec): string {
  switch (r.kind) {
    case "update":
      return `${r.tx} ${r.page}: ${r.slot} ${signed(r.delta)}`;
    case "clr":
      return `${r.tx} CLR ${r.page}: ${r.slot} ${signed(r.delta)}, undoNext ${r.undoNext || "none"}`;
    case "commit":
    case "abort":
    case "end":
      return `${r.tx} ${r.kind}`;
    case "begin_ckpt":
      return "begin_checkpoint";
    case "end_ckpt":
      return "end_checkpoint";
  }
}

export function startRecovery(img: CrashImage): Rcv {
  const s: Rcv = {
    layout: img.layout,
    phase: "analysis",
    log: img.log.map(cloneRec),
    crashEnd: img.log.length,
    disk: Object.fromEntries(Object.entries(img.disk).map(([p, i]) => [p, clonePage(i)])),
    buf: {},
    master: img.master,
    tt: {},
    dpt: {},
    cursor: 1,
    scanEnd: img.log.length,
    redoLSN: 0,
    toUndo: [],
    note: "",
    mark: { outcome: "start" },
    steps: 0,
  };
  if (img.master > 0) {
    const end = s.log.find((r) => r.kind === "end_ckpt" && r.begin === img.master);
    if (!end || end.kind !== "end_ckpt") throw new Error("master record points at an incomplete checkpoint");
    for (const e of end.tt) s.tt[e.tx] = { ...e };
    for (const [p, l] of end.dpt) s.dpt[p] = l;
    s.cursor = img.master + 1;
    s.note = `Analysis starts from the checkpoint whose begin record is LSN ${img.master}: its end_checkpoint record (LSN ${end.lsn}) supplies the transaction table and dirty page table as of LSN ${img.master}.`;
    s.mark = { lsn: end.lsn, outcome: "start" };
  } else {
    s.note = "No complete checkpoint: Analysis starts at the beginning of the log with empty tables.";
  }
  if (s.log.length === 0) {
    s.phase = "done";
    s.note = "The log is empty; there is nothing to recover.";
  }
  return s;
}

function fetchR(s: Rcv, page: PageId): PageImage {
  if (!s.buf[page]) s.buf[page] = clonePage(s.disk[page]);
  return s.buf[page];
}

function appendR(s: Rcv, r: Omit<Rec, "lsn">): Rec {
  const rec = { ...r, lsn: s.log.length + 1 } as Rec;
  s.log = [...s.log, rec];
  return rec;
}

export const losers = (s: Rcv): TTEntry[] => Object.values(s.tt).filter((t) => t.status !== "committed");

/** One step of restart recovery. Returns a new state; the input is not changed. */
export function next(prev: Rcv): Rcv {
  if (prev.phase === "done") return prev;
  const s = cloneRcv(prev);
  s.steps += 1;
  if (s.phase === "analysis") analysisStep(s);
  else if (s.phase === "redo") redoStep(s);
  else undoStep(s);
  return s;
}

function analysisStep(s: Rcv) {
  if (s.cursor > s.scanEnd) {
    // End of the log: committed transactions get their end records; the rest are losers.
    const wrote: number[] = [];
    for (const t of Object.values(s.tt).sort((a, b) => a.lastLSN - b.lastLSN)) {
      if (t.status === "committed") {
        wrote.push(appendR(s, { kind: "end", tx: t.tx, prev: t.lastLSN }).lsn);
        delete s.tt[t.tx];
      }
    }
    const ls = losers(s).map((t) => t.tx).sort();
    const recs = Object.values(s.dpt);
    s.redoLSN = recs.length ? Math.min(...recs) : 0;
    s.mark = { wrote, outcome: "table" };
    s.note =
      `End of the log. ${wrote.length ? `Wrote end records for the ${plural(wrote.length, "committed transaction")} still in the table (LSN ${wrote.join(", ")}). ` : ""}` +
      `Losers: ${ls.length ? ls.join(", ") : "none"}. ` +
      (s.redoLSN ? `Redo starts at the smallest recLSN in the dirty page table, LSN ${s.redoLSN}.` : "The dirty page table is empty, so there is nothing to redo.");
    if (s.redoLSN) {
      s.phase = "redo";
      s.cursor = s.redoLSN;
      s.scanEnd = s.log.length;
    } else enterUndo(s);
    return;
  }
  const r = s.log[s.cursor - 1];
  s.cursor += 1;
  s.mark = { lsn: r.lsn, outcome: "table" };
  if (r.kind === "begin_ckpt" || r.kind === "end_ckpt") {
    s.note = `LSN ${r.lsn} is a checkpoint record; its tables were read at the start.`;
    return;
  }
  const t = s.tt[r.tx] ?? (s.tt[r.tx] = { tx: r.tx, status: "running", lastLSN: 0, undoNext: 0 });
  t.lastLSN = r.lsn;
  const parts: string[] = [];
  if (r.kind === "update") t.undoNext = r.lsn;
  if (r.kind === "clr") t.undoNext = r.undoNext;
  if (r.kind === "commit") t.status = "committed";
  if (r.kind === "abort") t.status = "aborting";
  if (r.kind === "end") {
    delete s.tt[r.tx];
    parts.push(`${r.tx} has finished and leaves the transaction table.`);
  } else parts.push(`${r.tx}: lastLSN ${r.lsn}${r.kind === "commit" ? ", committed" : r.kind === "abort" ? ", rolling back" : ""}.`);
  if (r.kind === "update" || r.kind === "clr") {
    s.mark.page = r.page;
    if (s.dpt[r.page] === undefined) {
      s.dpt[r.page] = r.lsn;
      parts.push(`${r.page} enters the dirty page table with recLSN ${r.lsn}.`);
    } else parts.push(`${r.page} is already in the dirty page table.`);
  }
  s.note = `LSN ${r.lsn} (${describe(r)}). ${parts.join(" ")}`;
}

function redoStep(s: Rcv) {
  while (s.cursor <= s.scanEnd) {
    const r = s.log[s.cursor - 1];
    s.cursor += 1;
    if (r.kind !== "update" && r.kind !== "clr") continue;
    s.mark = { lsn: r.lsn, page: r.page, slot: r.slot, outcome: "skipped" };
    const rec = s.dpt[r.page];
    if (rec === undefined) {
      s.note = `LSN ${r.lsn}: ${r.page} is not in the dirty page table, so the change is already on disk. Skipped without reading the page.`;
    } else if (r.lsn < rec) {
      s.note = `LSN ${r.lsn}: older than ${r.page}'s recLSN ${rec}, so the change reached disk before the page was dirtied again. Skipped without reading the page.`;
    } else {
      const p = fetchR(s, r.page);
      if (p.lsn >= r.lsn) {
        s.note = `LSN ${r.lsn}: ${r.page} on disk has pageLSN ${p.lsn} ≥ ${r.lsn}, so this change is already in the page. Skipped.`;
      } else {
        const old = p.lsn;
        p.slots[r.slot] += r.delta;
        p.lsn = r.lsn;
        s.mark.outcome = "applied";
        s.note = `LSN ${r.lsn}: ${r.page} has pageLSN ${old} < ${r.lsn}, so the ${r.kind === "clr" ? "CLR" : "update"} is reapplied: ${r.slot} ${signed(r.delta)} gives ${p.slots[r.slot]}, pageLSN ${r.lsn}.${s.tt[r.tx] && s.tt[r.tx].status !== "committed" ? ` (${r.tx} is a loser; Redo repeats its changes too.)` : ""}`;
      }
    }
    if (s.cursor > s.scanEnd) s.note += " Redo is complete; the pages now hold the state as of the crash.";
    if (s.cursor > s.scanEnd) {
      s.phase = "undo";
      s.toUndo = losers(s).map((t) => t.lastLSN);
      if (!s.toUndo.length) {
        s.phase = "done";
        s.note += " There are no losers, so recovery is finished.";
      }
    }
    return;
  }
  enterUndo(s);
  s.note = "Redo is complete.";
}

function enterUndo(s: Rcv) {
  s.toUndo = losers(s).map((t) => t.lastLSN);
  s.phase = s.toUndo.length ? "undo" : "done";
}

function undoStep(s: Rcv) {
  if (!s.toUndo.length) {
    s.phase = "done";
    s.note = "Undo is complete.";
    return;
  }
  const L = Math.max(...s.toUndo);
  s.toUndo = s.toUndo.filter((x) => x !== L);
  const r = s.log[L - 1];
  if (r.kind === "begin_ckpt" || r.kind === "end_ckpt") throw new Error("undo reached a checkpoint record");
  const t = s.tt[r.tx];
  const wrote: number[] = [];
  const finish = (nextLSN: number, what: string) => {
    if (nextLSN) {
      s.toUndo.push(nextLSN);
      t.undoNext = nextLSN;
      s.note = `${what} Next for ${r.tx}: LSN ${nextLSN}.`;
    } else {
      const e = appendR(s, { kind: "end", tx: r.tx, prev: t.lastLSN });
      wrote.push(e.lsn);
      delete s.tt[r.tx];
      s.note = `${what} ${r.tx} is fully rolled back: end record LSN ${e.lsn}.`;
    }
  };
  if (r.kind === "clr") {
    s.mark = { lsn: r.lsn, page: r.page, slot: r.slot, outcome: "jump" };
    finish(r.undoNext, `LSN ${r.lsn} is a CLR, which is never undone: follow its undoNext.`);
  } else if (r.kind === "update") {
    const c = appendR(s, { kind: "clr", tx: r.tx, prev: t.lastLSN, page: r.page, slot: r.slot, delta: -r.delta, undoNext: r.prev, comp: r.lsn });
    wrote.push(c.lsn);
    const p = fetchR(s, r.page);
    p.slots[r.slot] -= r.delta;
    p.lsn = c.lsn;
    if (s.dpt[r.page] === undefined) s.dpt[r.page] = c.lsn;
    t.lastLSN = c.lsn;
    s.mark = { lsn: r.lsn, page: r.page, slot: r.slot, outcome: "undone" };
    finish(r.prev, `Undo LSN ${r.lsn}: ${r.slot} ${signed(-r.delta)} gives ${p.slots[r.slot]}, logged as CLR LSN ${c.lsn} (undoNext ${r.prev || "none"}).`);
  } else {
    s.mark = { lsn: r.lsn, outcome: "jump" };
    finish(r.prev, `LSN ${r.lsn} (${r.tx} ${r.kind}) changes no page.`);
  }
  s.mark.wrote = wrote;
  if (!s.toUndo.length) {
    s.phase = "done";
    s.note += " Every loser is rolled back; recovery is finished.";
  }
}

export const signed = (d: number): string => (d >= 0 ? `+${d}` : `−${-d}`);

export function plural(n: number, w: string): string {
  return `${n} ${w}${n === 1 ? "" : "s"}`;
}

/** Runs recovery to the end. */
export function recoverAll(s: Rcv, limit = 10000): Rcv {
  let i = 0;
  while (s.phase !== "done") {
    s = next(s);
    if (++i > limit) throw new Error("recovery did not terminate");
  }
  return s;
}

/** The database as the buffer pool and disk show it: buffer copies take precedence. */
export function contents(s: { layout: Layout; disk: Record<PageId, PageImage>; buf: Record<PageId, PageImage> }): Record<Slot, number> {
  const out: Record<Slot, number> = {};
  for (const p of Object.keys(s.layout.pages)) Object.assign(out, (s.buf[p] ?? s.disk[p]).slots);
  return out;
}

/**
 * A crash in the middle of recovery: the log is durable through durableEnd
 * (never less than what survived the first crash), and the listed buffer pages
 * are written first if the WAL rule allows (pageLSN ≤ durableEnd).
 */
export function crashDuringRecovery(s: Rcv, writePages: PageId[], durableEnd = s.log.length): CrashImage {
  const end = Math.max(s.crashEnd, Math.min(durableEnd, s.log.length));
  const disk = Object.fromEntries(Object.entries(s.disk).map(([p, i]) => [p, clonePage(i)]));
  for (const p of writePages) if (s.buf[p] && s.buf[p].lsn <= end) disk[p] = clonePage(s.buf[p]);
  return { layout: s.layout, log: s.log.slice(0, end).map(cloneRec), disk, master: s.master };
}

/** Values a slot would have if only the committed transactions in the log had run (for the figure's verdict). */
export function committedContents(img: CrashImage): Record<Slot, number> {
  const committed = new Set(img.log.filter((r) => r.kind === "commit").map((r) => (r as { tx: Tx }).tx));
  const out = { ...img.layout.init };
  for (const r of img.log) if (r.kind === "update" && committed.has(r.tx)) out[r.slot] += r.delta;
  return out;
}

// ---------------------------------------------------------------------------
// The figure's scenario

export const LAYOUT: Layout = {
  pages: { P1: ["a", "b"], P2: ["c", "d"], P3: ["e", "f"] },
  init: { a: 10, b: 20, c: 30, d: 40, e: 50, f: 60 },
};

export const SCRIPT: Event[] = [
  { op: "update", tx: "T1", slot: "a", delta: 5 },
  { op: "update", tx: "T2", slot: "c", delta: 3 },
  { op: "update", tx: "T1", slot: "e", delta: 7 },
  { op: "flush", page: "P1" },
  { op: "begin_ckpt" },
  { op: "update", tx: "T3", slot: "b", delta: 1 },
  { op: "commit", tx: "T2" },
  { op: "end", tx: "T2" },
  { op: "end_ckpt" },
  { op: "update", tx: "T3", slot: "d", delta: 2 },
  { op: "abort", tx: "T1" },
  { op: "undo", tx: "T1" },
  { op: "update", tx: "T3", slot: "f", delta: 4 },
  { op: "commit", tx: "T3" },
  { op: "update", tx: "T4", slot: "c", delta: 6 },
  { op: "end", tx: "T3" },
  { op: "undo", tx: "T1" },
  { op: "undo", tx: "T1" },
  { op: "update", tx: "T4", slot: "b", delta: 8 },
];

export interface Timeline {
  full: Rec[]; // every record the script writes
  flushesAfter: Record<number, PageId[]>; // background page writes after LSN k
}

/** The whole script run without a crash, for the figure's log listing. */
export function timeline(layout: Layout = LAYOUT, script: Event[] = SCRIPT): Timeline {
  const e = engine(layout);
  const flushesAfter: Record<number, PageId[]> = {};
  for (const ev of script) {
    step(e, ev);
    if (ev.op === "flush") (flushesAfter[e.log.length] ??= []).push(ev.page);
  }
  return { full: e.log, flushesAfter };
}

/**
 * Runs the script until just before the record after LSN crashAfter would be
 * written, forces the log (so the crash point is the end of the durable log),
 * writes the chosen pages and crashes.
 */
export function crashAt(crashAfter: number, writePages: PageId[], layout: Layout = LAYOUT, script: Event[] = SCRIPT): { img: CrashImage; dirty: PageId[] } {
  const e = engine(layout);
  for (const ev of script) {
    const writes = ev.op !== "flush" && ev.op !== "force";
    if (writes && e.log.length >= crashAfter) break;
    step(e, ev);
  }
  step(e, { op: "force" });
  const dirty = Object.keys(e.buf).sort();
  return { img: crash(e, writePages), dirty };
}
