// x86-64 four-level page walk over a page table rebuilt from a real process.
//
// The leaves (frame numbers, page sizes, permissions) come from pt_snapshot.c,
// which read a process's /proc/self/pagemap and /proc/kpageflags on a Linux
// 6.18 guest. User space cannot read the frames that hold the page-table
// pages themselves, so buildTables() numbers them from TABLE_BASE_PFN up, in
// the order a walk of the leaves (sorted by address) first needs them. Entry
// formats follow the Intel SDM, Vol. 3A, section 4.5 (4-level paging), with
// the bits Linux sets (arch/x86/include/asm/pgtable_types.h): a non-leaf entry
// is the next table's address | P | R/W | U/S | A | D (0x67), a user leaf is
// the frame | P | U/S | A, plus R/W, D and XD as the mapping requires.

import { LEAVES, VMAS } from "./snapshot";

export const P = 1n;
export const RW = 1n << 1n;
export const US = 1n << 2n;
export const A = 1n << 5n;
export const D = 1n << 6n;
export const PS = 1n << 7n;
export const XD = 1n << 63n;
/** Bits 51:12 of an entry: a physical address (MAXPHYADDR is 52 on this machine). */
export const ADDR = ((1n << 52n) - 1n) & ~0xfffn;
const MASK64 = (1n << 64n) - 1n;

export const KiB4 = 4096;
export const MiB2 = 2 * 1024 * 1024;
export const GiB1 = 1024 * 1024 * 1024;

/** Frame number of the first page-table page; the figure's own numbering, above this guest's 15 GiB of RAM. */
export const TABLE_BASE_PFN = 0x1000000n;
/**
 * A 1 GiB page the figure adds, because the guest could not reserve one at
 * run time. Its virtual address uses an otherwise empty PML4 slot (253), and
 * its frame number is illustrative.
 */
export const ADDED_1G = { va: 0x7e8000000000, pfn: 0x140000 };

export const LEVEL_NAMES = ["", "PT", "PD", "PDPT", "PML4"] as const;

export interface Leaf {
  va: number;
  pages: number;
  pfn: number;
  size: number;
  kind: string;
  rw: boolean;
  nx: boolean;
  same: boolean;
  added: boolean;
}

export interface Vma {
  start: number;
  end: number;
  perms: string;
  name: string;
}

export function leaves(): Leaf[] {
  const out: Leaf[] = LEAVES.map(([va, pages, pfn, size, kind, rw, nx]) => ({
    va,
    pages,
    pfn,
    size,
    kind,
    rw: rw === 1,
    nx: nx === 1,
    same: kind === "zero",
    added: false,
  }));
  out.push({ va: ADDED_1G.va, pages: 1, pfn: ADDED_1G.pfn, size: GiB1, kind: "anon", rw: true, nx: true, same: false, added: true });
  return out.sort((x, y) => x.va - y.va);
}

export function vmas(): Vma[] {
  const out = VMAS.map(([start, end, perms, name]) => ({ start, end, perms, name }));
  out.push({ start: ADDED_1G.va, end: ADDED_1G.va + GiB1, perms: "rw-p", name: "1 GiB page added by the figure" });
  return out.sort((x, y) => x.start - y.start);
}

export function vmaAt(va: bigint): Vma | undefined {
  if (va >= 1n << 47n) return undefined;
  const n = Number(va);
  return vmas().find((v) => v.start <= n && n < v.end);
}

/** The leaf entry for a page, with the bits Linux sets for a user mapping. */
export function leafEntry(frameAddr: bigint, size: number, rw: boolean, dirty: boolean, nx: boolean): bigint {
  let e = frameAddr | P | US | A;
  if (rw) e |= RW;
  if (dirty) e |= D;
  if (size !== KiB4) e |= PS;
  if (nx) e |= XD;
  return e;
}
export const TABLE_FLAGS = P | RW | US | A | D;

export interface Tables {
  cr3: bigint;
  /** pfn of a page-table page -> index -> entry (absent means 0). */
  mem: Map<bigint, Map<number, bigint>>;
}

export const indexAt = (va: bigint, level: number): number => Number((va >> BigInt(12 + 9 * (level - 1))) & 511n);

const leafLevel = (size: number): number => (size === GiB1 ? 3 : size === MiB2 ? 2 : 1);

export function buildTables(list: Leaf[] = leaves()): Tables {
  let next = TABLE_BASE_PFN;
  const mem = new Map<bigint, Map<number, bigint>>();
  const alloc = () => {
    const pfn = next;
    next += 1n;
    mem.set(pfn, new Map());
    return pfn;
  };
  const cr3 = alloc();
  const put = (va: bigint, level: number, entry: bigint) => {
    let table = cr3;
    for (let l = 4; l > level; l--) {
      const t = mem.get(table)!;
      const i = indexAt(va, l);
      let e = t.get(i);
      if (e === undefined) {
        e = (alloc() << 12n) | TABLE_FLAGS;
        t.set(i, e);
      }
      table = (e & ADDR) >> 12n;
    }
    mem.get(table)!.set(indexAt(va, level), entry);
  };
  for (const leaf of list) {
    const level = leafLevel(leaf.size);
    const dirty = leaf.kind === "anon" && leaf.rw;
    for (let k = 0; k < leaf.pages; k++) {
      const va = BigInt(leaf.va) + BigInt(k) * BigInt(leaf.size);
      const pfn = BigInt(leaf.pfn) + (leaf.same ? 0n : BigInt(k) * BigInt(leaf.size / KiB4));
      put(va, level, leafEntry(pfn << 12n, leaf.size, leaf.rw, dirty, leaf.nx));
    }
  }
  return { cr3, mem };
}

export interface Step {
  level: number;
  name: string;
  table: bigint;
  index: number;
  entryAddr: bigint;
  entry: bigint;
  present: boolean;
  /** "next": points to a table; "leaf": maps a page; "fault": P = 0. */
  role: "next" | "leaf" | "fault";
  pageSize?: number;
}

export interface Walk {
  va: bigint;
  canonical: boolean;
  upper: boolean;
  steps: Step[];
  outcome: "page" | "fault" | "gp" | "kernel";
  pageSize?: number;
  frame?: bigint;
  pa?: bigint;
  offsetBits?: number;
  user?: boolean;
  write?: boolean;
  exec?: boolean;
  faultLevel?: number;
  vma?: Vma;
}

export function isCanonical(va: bigint): boolean {
  const top = (va >> 47n) & ((1n << 17n) - 1n);
  return top === 0n || top === (1n << 17n) - 1n;
}

export function walk(t: Tables, vaIn: bigint): Walk {
  const va = vaIn & MASK64;
  const canonical = isCanonical(va);
  const upper = canonical && ((va >> 47n) & 1n) === 1n;
  const w: Walk = { va, canonical, upper, steps: [], outcome: "page", vma: vmaAt(va) };
  if (!canonical) return { ...w, outcome: "gp" };
  if (upper) return { ...w, outcome: "kernel" };
  let table = t.cr3;
  let user = true;
  let write = true;
  let exec = true;
  for (let level = 4; level >= 1; level--) {
    const index = indexAt(va, level);
    const entry = t.mem.get(table)?.get(index) ?? 0n;
    const step: Step = {
      level,
      name: LEVEL_NAMES[level],
      table,
      index,
      entryAddr: (table << 12n) + BigInt(index * 8),
      entry,
      present: (entry & P) !== 0n,
      role: "next",
    };
    w.steps.push(step);
    if (!step.present) {
      step.role = "fault";
      return { ...w, outcome: "fault", faultLevel: level };
    }
    // Permissions combine over every level (SDM 4.6): any U/S = 0 or R/W = 0
    // denies, and XD in any entry forbids instruction fetches.
    user &&= (entry & US) !== 0n;
    write &&= (entry & RW) !== 0n;
    exec &&= (entry & XD) === 0n;
    const isLeaf = level === 1 || (level <= 3 && (entry & PS) !== 0n);
    if (isLeaf) {
      const size = level === 1 ? KiB4 : level === 2 ? MiB2 : GiB1;
      const offsetBits = 12 + 9 * (level - 1);
      const frame = entry & ADDR & ~((1n << BigInt(offsetBits)) - 1n);
      step.role = "leaf";
      step.pageSize = size;
      return {
        ...w,
        outcome: "page",
        pageSize: size,
        frame,
        offsetBits,
        pa: frame | (va & ((1n << BigInt(offsetBits)) - 1n)),
        user,
        write: user && write,
        exec: user && exec,
      };
    }
    table = (entry & ADDR) >> 12n;
  }
  throw new Error("unreachable");
}

export interface Preset {
  key: string;
  label: string;
  va: bigint;
}

/** Example addresses, chosen from the snapshot so each lands on a page of the named kind. */
export function presets(): Preset[] {
  const ls = leaves();
  const vs = vmas();
  const inVma = (name: string, perms?: string) => (l: Leaf) =>
    vs.some((v) => v.name === name && (!perms || v.perms === perms) && v.start <= l.va && l.va < v.end);
  const pick = (f: (l: Leaf) => boolean, nth = 0) => ls.filter(f)[nth];
  const at = (l: Leaf | undefined, off: number): bigint => (l ? BigInt(l.va + Math.min(off, l.pages * l.size - 1)) : 0n);
  const untouched = vs.find((v) => v.name === "anonymous, untouched");
  const stack = ls.filter(inVma("[stack]"));
  return [
    { key: "code", label: "Program code", va: at(pick(inVma("pt_snapshot", "r-xp")), 0x2c0) },
    { key: "heap", label: "Heap", va: at(pick(inVma("[heap]")), 0xa48) },
    { key: "stack", label: "Stack", va: at(stack[stack.length - 1], 0xe18) },
    { key: "libc", label: "libc code (shared)", va: at(pick(inVma("libc.so.6", "r-xp"), 1), 0x5b0) },
    { key: "zero", label: "Zero page (read only)", va: at(pick((l) => l.kind === "zero"), 0x2008) },
    { key: "thp", label: "Huge page (2 MiB)", va: at(pick((l) => l.size === MiB2), 0x12345) },
    { key: "giant", label: "1 GiB page (added)", va: BigInt(ADDED_1G.va + 0x2345678) },
    { key: "untouched", label: "Mapped, untouched", va: BigInt((untouched?.start ?? 0) + 0x3010) },
    { key: "null", label: "NULL", va: 0n },
    { key: "noncanonical", label: "Non-canonical", va: 0x0000800000001000n },
    { key: "kernel", label: "Kernel half", va: 0xffff888000000000n },
  ];
}

export const presetKey = (value: unknown): string => {
  const k = typeof value === "string" ? value : "libc";
  return presets().some((p) => p.key === k) ? k : "libc";
};

/** Parses a hex address such as "0x7f3c_8342_8000" or "7f3c83428000"; returns null if invalid. */
export function parseAddress(text: string): bigint | null {
  const s = text.trim().replace(/[_\s]/g, "").toLowerCase();
  const hex = s.startsWith("0x") ? s.slice(2) : s;
  if (!/^[0-9a-f]{1,16}$/.test(hex)) return null;
  return BigInt("0x" + hex);
}

export const hex = (v: bigint, digits = 0): string => "0x" + v.toString(16).padStart(digits, "0");

export const sizeLabel = (size: number): string => (size === GiB1 ? "1 GiB" : size === MiB2 ? "2 MiB" : "4 KiB");
