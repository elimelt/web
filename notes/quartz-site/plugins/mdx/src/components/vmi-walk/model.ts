// Virtual machine introspection, recomputed from recorded bytes.
//
// The algorithm is vexp/vmi/vmi.py's: find the kernel banner in guest-physical
// memory, undo KASLR, translate init_task through the guest's own page tables
// and follow init_task.tasks around the circular list of processes. The only
// inputs are CR3 and CR4.LA57 from the paused vCPU, two System.map symbols,
// four task_struct offsets from BTF, and the guest's physical memory. Here the
// memory is the sparse map of every qword vmi.py read (data.ts), so a read
// outside it means the recomputation went somewhere the real run did not, and
// it throws instead of inventing a value.
//
// Paging follows the Intel SDM, Vol. 3A, 4.5: with CR4.LA57 = 1 a walk has
// five levels (PML5, PML4, PDPT, PD, PT), each indexed by 9 bits of the
// address starting at bit 48; bit 0 of an entry is Present, and bit 7 (PS) in
// a PDPT or PD entry ends the walk at a 1 GiB or 2 MiB page.

import { FIXTURE } from "./data";

export interface Fixture {
  cr3: string;
  cr4_la57: boolean;
  sym: { linux_banner: string; init_task: string };
  off: { tasks: number; pid: number; real_parent: number; comm: number };
  banner_candidates: readonly string[];
  kaslr_shift: string;
  mem: Readonly<Record<string, string>>;
  expect: readonly (readonly [number, string])[];
}

/** Bits 51:12 of an entry or CR3: a physical address. */
export const PHYS = 0x000ffffffffff000n;
export const MiB2 = 1n << 21n;
const LOW21 = MiB2 - 1n;
export const LEVELS = [
  ["PML5", 48n],
  ["PML4", 39n],
  ["PDPT", 30n],
  ["PD", 21n],
  ["PT", 12n],
] as const;

export const hex = (v: bigint): string => "0x" + v.toString(16);
export const big = (s: string): bigint => BigInt(s);

/** Reads 64-bit words of recorded guest memory and counts the reads. */
export class Memory {
  private words = new Map<bigint, bigint>();
  reads = 0;
  constructor(fx: Fixture) {
    for (const [pa, q] of Object.entries(fx.mem)) this.words.set(BigInt(pa), BigInt(q));
  }
  get size(): number {
    return this.words.size;
  }
  /** Whether the original run read the word at pa. */
  has(pa: bigint): boolean {
    return this.words.has(pa);
  }
  q(pa: bigint): bigint {
    const v = this.words.get(pa);
    if (v === undefined) throw new Error(`no recorded qword at ${hex(pa)}`);
    this.reads += 1;
    return v;
  }
}

export interface Level {
  name: string;
  table: bigint;
  index: number;
  entryPa: bigint;
  entry: bigint;
  present: boolean;
  /** PS = 1 in a PDPT or PD entry: this entry maps the page itself. */
  large: boolean;
}

export interface Translation {
  va: bigint;
  levels: Level[];
  /** null when an entry on the way has P = 0. */
  pa: bigint | null;
  pageSize?: bigint;
}

/** The table base CR3 names: clear the PCID bits (11:0) and PTI's user-half bit (12). */
export const tableBase = (cr3: bigint): bigint => cr3 & PHYS & ~0x1000n;

export function translate(mem: Memory, cr3: bigint, la57: boolean, va: bigint): Translation {
  const levels: Level[] = [];
  let table = tableBase(cr3);
  for (const [name, shift] of la57 ? LEVELS : LEVELS.slice(1)) {
    const index = Number((va >> shift) & 0x1ffn);
    const entryPa = table + BigInt(index) * 8n;
    const entry = mem.q(entryPa);
    const present = (entry & 1n) === 1n;
    const large = present && (name === "PDPT" || name === "PD") && (entry & 0x80n) !== 0n;
    levels.push({ name, table, index, entryPa, entry, present, large });
    if (!present) return { va, levels, pa: null };
    if (large) {
      const size = 1n << shift;
      return { va, levels, pa: (entry & PHYS & ~(size - 1n)) | (va & (size - 1n)), pageSize: size };
    }
    table = entry & PHYS;
  }
  return { va, levels, pa: table | (va & 0xfffn), pageSize: 4096n };
}

export interface Candidate {
  pa: bigint;
  low21: bigint;
  matches: boolean;
}

export interface ShiftRun {
  /** "absent": an entry had P = 0 (named level); "other": mapped, but not to the banner. */
  kind: "absent" | "other" | "hit";
  level?: string;
  first: number;
  last: number;
}

export interface Hop {
  /** The tasks.next value that led here; undefined for init_task, which is read directly. */
  next?: bigint;
  task: bigint;
  taskPa: bigint;
  pid: number;
  comm: string;
}

export interface Run {
  cr3: bigint;
  la57: boolean;
  linuxBanner: bigint;
  initTaskLink: bigint;
  off: Fixture["off"];
  words: number;
  candidates: Candidate[];
  bannerPa: bigint;
  tries: number;
  shift: bigint;
  shiftRuns: ShiftRun[];
  shiftReads: number;
  initTask: bigint;
  init: Translation;
  head: bigint;
  hops: Hop[];
  /** The last tasks.next read, which equals head when the list closes. */
  closing: bigint;
  listReads: number;
  totalReads: number;
}

/** Bytes of a comm[16] field from two little-endian qwords, cut at the first NUL. */
export function commFrom(lo: bigint, hi: bigint): string {
  const bytes: number[] = [];
  for (const w of [lo, hi]) for (let i = 0n; i < 8n; i++) bytes.push(Number((w >> (8n * i)) & 0xffn));
  const end = bytes.indexOf(0);
  return String.fromCharCode(...bytes.slice(0, end < 0 ? 16 : end));
}

/** Runs the whole introspection over the recorded memory. */
export function run(fx: Fixture = FIXTURE as unknown as Fixture): Run {
  const mem = new Memory(fx);
  const cr3 = big(fx.cr3);
  const la57 = fx.cr4_la57;
  const linuxBanner = big(fx.sym.linux_banner);
  const initTaskLink = big(fx.sym.init_task);
  const off = fx.off;
  const tr = (va: bigint) => translate(mem, cr3, la57, va);
  const rq = (va: bigint): bigint => {
    const t = tr(va);
    if (t.pa === null) throw new Error(`${hex(va)} is not mapped`);
    return mem.q(t.pa);
  };

  // 1. KASLR moves the kernel by a multiple of 2 MiB, so the real banner keeps
  // linux_banner's low 21 bits; copies in the page cache or user memory do not.
  const candidates = fx.banner_candidates.map((s) => {
    const pa = big(s);
    return { pa, low21: pa & LOW21, matches: (pa & LOW21) === (linuxBanner & LOW21) };
  });
  const real = candidates.filter((c) => c.matches);
  if (real.length !== 1) throw new Error(`${real.length} banner candidates match`);
  const bannerPa = real[0].pa;

  // 2. Try virtual shifts k = 0, 2 MiB, 4 MiB, ... until linux_banner + k maps to the banner.
  const shiftRuns: ShiftRun[] = [];
  let tries = 0;
  let shift = -1n;
  const before = mem.reads;
  for (let k = 0n; k < 1n << 30n; k += MiB2) {
    tries += 1;
    const t = tr(linuxBanner + k);
    let kind: ShiftRun["kind"] = "other";
    let level: string | undefined;
    if (t.pa === null) {
      kind = "absent";
      level = t.levels[t.levels.length - 1].name;
    } else if (t.pa === bannerPa) kind = "hit";
    const last = shiftRuns[shiftRuns.length - 1];
    if (last && last.kind === kind && last.level === level) last.last = tries;
    else shiftRuns.push({ kind, level, first: tries, last: tries });
    if (kind === "hit") {
      shift = k;
      break;
    }
  }
  if (shift < 0n) throw new Error("no shift maps linux_banner to the banner");
  const shiftReads = mem.reads - before;

  // 3. init_task's run-time address, and its walk through the guest's tables.
  const initTask = initTaskLink + shift;
  const init = tr(initTask);
  if (init.pa === null) throw new Error("init_task is not mapped");

  // 4. Follow tasks.next around the list; container_of: task = next - offsetof(tasks).
  const listStart = mem.reads;
  const head = initTask + BigInt(off.tasks);
  const read = (task: bigint, next?: bigint): Hop => {
    const pa = tr(task).pa!;
    const pid = Number(rq(task + BigInt(off.pid)) & 0xffffffffn);
    const comm = commFrom(rq(task + BigInt(off.comm)), rq(task + BigInt(off.comm + 8)));
    return { next, task, taskPa: pa, pid, comm };
  };
  const hops: Hop[] = [read(initTask)];
  let cur = rq(head);
  while (cur !== head) {
    hops.push(read(cur - BigInt(off.tasks), cur));
    cur = rq(cur);
    if (hops.length > 10000) throw new Error("task list does not close");
  }
  return {
    cr3,
    la57,
    linuxBanner,
    initTaskLink,
    off,
    words: mem.size,
    candidates,
    bannerPa,
    tries,
    shift,
    shiftRuns,
    shiftReads,
    initTask,
    init,
    head,
    hops,
    closing: cur,
    listReads: mem.reads - listStart,
    totalReads: mem.reads,
  };
}

// ---- Probing: one translation under the reader's assumptions ---------------

export interface WalkLevel {
  /** The level the walker believes it is at. */
  name: string;
  table: bigint;
  index: number;
  entryPa: bigint;
  /** null when the original run never read this word, so the replay cannot continue. */
  entry: bigint | null;
  present: boolean;
  large: boolean;
}

export interface Walk {
  va: bigint;
  levels: WalkLevel[];
  /** absent: an entry had P = 0; unrecorded: the walk needs a word the original run never read; mapped: it reached a page. */
  stop: "absent" | "unrecorded" | "mapped";
  pa: bigint | null;
  pageSize?: bigint;
}

/**
 * translate(), but it stops instead of throwing when the next word was not
 * recorded, so a walk under a wrong assumption can be shown up to the point
 * where it leaves the original run's reads.
 */
export function walk(mem: Memory, cr3: bigint, la57: boolean, va: bigint): Walk {
  const levels: WalkLevel[] = [];
  let table = tableBase(cr3);
  for (const [name, shift] of la57 ? LEVELS : LEVELS.slice(1)) {
    const index = Number((va >> shift) & 0x1ffn);
    const entryPa = table + BigInt(index) * 8n;
    if (!mem.has(entryPa)) {
      levels.push({ name, table, index, entryPa, entry: null, present: false, large: false });
      return { va, levels, stop: "unrecorded", pa: null };
    }
    const entry = mem.q(entryPa);
    const present = (entry & 1n) === 1n;
    const large = present && (name === "PDPT" || name === "PD") && (entry & 0x80n) !== 0n;
    levels.push({ name, table, index, entryPa, entry, present, large });
    if (!present) return { va, levels, stop: "absent", pa: null };
    if (large) {
      const size = 1n << shift;
      return { va, levels, stop: "mapped", pa: (entry & PHYS & ~(size - 1n)) | (va & (size - 1n)), pageSize: size };
    }
    table = entry & PHYS;
  }
  return { va, levels, stop: "mapped", pa: table | (va & 0xfffn), pageSize: 4096n };
}

export type Outcome = "absent" | "other" | "hit" | "unrecorded";

export interface Probe {
  /** Try number, 1-based, as in the search: shift = (try - 1) x 2 MiB. */
  attempt: number;
  shift: bigint;
  walk: Walk;
  outcome: Outcome;
}

/** Tries the original search made; later shifts were never read. */
export const triesOf = (r: Run): number => r.tries;

/** The search's test for one candidate shift: does linux_banner + shift translate to the banner's physical address? */
export function probe(r: Run, mem: Memory, la57: boolean, attempt: number): Probe {
  const shift = BigInt(attempt - 1) * MiB2;
  const w = walk(mem, r.cr3, la57, r.linuxBanner + shift);
  const outcome: Outcome = w.stop === "mapped" ? (w.pa === r.bannerPa ? "hit" : "other") : w.stop;
  return { attempt, shift, walk: w, outcome };
}

/**
 * For each table a walk visits, the level it really is: the level at which
 * the correct (recorded, five-level) walk of the same address read it. A walk
 * that assumes the wrong number of levels reads real tables at the wrong level.
 */
export function realLevels(mem: Memory, r: Run, va: bigint): Map<bigint, string> {
  const m = new Map<bigint, string>();
  const w = walk(mem, r.cr3, r.la57, va);
  for (const l of w.levels) m.set(l.table, l.name);
  return m;
}

/** The programs the experiment started in the guest; every other task is a kernel thread or the shell. */
export const WORKLOAD = new Set(["alpha-worker", "beta-worker"]);
