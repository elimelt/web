// The checks openat(AT_FDCWD, "/tmp/ap/d/f", O_RDONLY or O_WRONLY) passes
// through in Linux 6.18, in the order the kernel makes them, for the setups
// ap.c recorded (overview-experiments beside the note):
//
//   1. seccomp at syscall entry (kernel/seccomp.c): the 4-instruction cBPF
//      filter from ap.c runs over seccomp_data.nr.
//   2. the path walk (fs/namei.c link_path_walk -> may_lookup): MAY_EXEC on
//      /, tmp, ap and d through inode_permission -> generic_permission.
//   3. the last component's lookup: ENOENT when d has no entry f.
//   4. may_open -> inode_permission(MAY_READ or MAY_WRITE).
//   5. security_file_open -> Landlock's hook_file_open: the file must be
//      beneath a rule of every layer that handles the requested right.
//
// generic_permission follows fs/namei.c: acl_permission_check (the fast
// "everyone has it" case, then owner, group if its bits differ from other,
// else other), then for a directory CAP_DAC_READ_SEARCH (no write) or
// CAP_DAC_OVERRIDE, for a file CAP_DAC_READ_SEARCH (read only) or
// CAP_DAC_OVERRIDE (read or write; exec only if some x bit is set). The
// capability checks are capable_wrt_inode_uidgid in the initial user
// namespace, where every inode's owner is mapped. No inode has an ACL.

import { RECORDED } from "./data";

export type Caller = "user" | "dac" | "root";
export type DirMode = "0755" | "0700";
export type FileMode = "0644" | "0600" | "missing";
export type Access = "read" | "write";

export interface Setup {
  seccomp: boolean;
  caller: Caller;
  dir: DirMode;
  file: FileMode;
  landlock: boolean;
  access: Access;
}

export const CALLERS: Caller[] = ["user", "dac", "root"];
export const DIRS: DirMode[] = ["0755", "0700"];
export const FILES: FileMode[] = ["0644", "0600", "missing"];
export const ACCESSES: Access[] = ["read", "write"];

export const MAY_EXEC = 1;
export const MAY_WRITE = 2;
export const MAY_READ = 4;

export const CAP_DAC_OVERRIDE = 1;
export const CAP_DAC_READ_SEARCH = 2;
const CAP_NAMES: Record<number, string> = { 1: "CAP_DAC_OVERRIDE", 2: "CAP_DAC_READ_SEARCH" };

export interface Cred {
  fsuid: number;
  fsgid: number;
  /** Effective capabilities as a bit mask over capability numbers 0..40. */
  caps: bigint;
}

const bit = (c: number) => 1n << BigInt(c);
const ALL_CAPS = (1n << 41n) - 1n;

/** The caller's credentials after ap.c's setup (setresuid to 1000 and capset, or untouched root). */
export function cred(caller: Caller): Cred {
  if (caller === "root") return { fsuid: 0, fsgid: 0, caps: ALL_CAPS };
  return { fsuid: 1000, fsgid: 1000, caps: caller === "dac" ? bit(CAP_DAC_READ_SEARCH) : 0n };
}

export interface Inode {
  path: string;
  name: string;
  uid: number;
  gid: number;
  /** Permission bits, including the sticky bit for /tmp. */
  mode: number;
  dir: boolean;
}

/** The inodes on the way to /tmp/ap/d/f, all owned by root:root, as ap.c makes them (umask 022). */
export function tree(s: Setup): { walk: Inode[]; file: Inode | null } {
  const d = (path: string, name: string, mode: number): Inode => ({ path, name, uid: 0, gid: 0, mode, dir: true });
  const walk = [d("/", "/", 0o755), d("/tmp", "tmp", 0o1777), d("/tmp/ap", "ap", 0o755), d("/tmp/ap/d", "d", s.dir === "0700" ? 0o700 : 0o755)];
  const file = s.file === "missing" ? null : { path: "/tmp/ap/d/f", name: "f", uid: 0, gid: 0, mode: s.file === "0600" ? 0o600 : 0o644, dir: false };
  return { walk, file };
}

/** "rwxr-xr-x" style string, with t for the sticky bit. */
export function modeString(mode: number, dir: boolean): string {
  const r = (v: number) => (v & 4 ? "r" : "-") + (v & 2 ? "w" : "-") + (v & 1 ? "x" : "-");
  let s = r(mode >> 6) + r(mode >> 3) + r(mode);
  if (mode & 0o1000) s = s.slice(0, 8) + (mode & 1 ? "t" : "T");
  return (dir ? "d" : "-") + s;
}

const rwx = (v: number) => (v & 4 ? "r" : "-") + (v & 2 ? "w" : "-") + (v & 1 ? "x" : "-");
const want = (mask: number) => (mask & MAY_READ ? "r" : "") + (mask & MAY_WRITE ? "w" : "") + (mask & MAY_EXEC ? "x" : "");

export interface Check {
  ok: boolean;
  /** The class of mode bits consulted, or "all" for the kernel's fast path. */
  cls: "all" | "owner" | "group" | "other";
  /** The capability that granted access after the mode bits refused, or 0. */
  cap: number;
  /** A short reason, e.g. "other bits r-- lack x; no CAP_DAC_READ_SEARCH". */
  why: string;
}

const capable = (c: Cred, cap: number) => (c.caps & bit(cap)) !== 0n;

/** fs/namei.c acl_permission_check, without ACLs: which class of bits applies and whether they grant mask. */
export function aclPermissionCheck(c: Cred, ino: Inode, mask: number): { ok: boolean; cls: Check["cls"]; bits: number } {
  let mode = ino.mode;
  // Everybody has the requested rights: no owner or group check at all.
  if (!(((mask & 7) * 0o111) & ~mode)) return { ok: true, cls: "all", bits: mode & 7 };
  if (ino.uid === c.fsuid) {
    const m = mask & 7;
    const b = (mode >> 6) & 7;
    return { ok: !(m & ~b), cls: "owner", bits: b };
  }
  mask &= 7;
  let cls: Check["cls"] = "other";
  // Only when group and other bits differ in the requested rights does group membership matter.
  if (mask & (mode ^ (mode >> 3))) {
    if (ino.gid === c.fsgid) {
      mode >>= 3;
      cls = "group";
    }
  }
  return { ok: !(mask & ~mode & 7), cls, bits: mode & 7 };
}

/** fs/namei.c generic_permission for these inodes, with the reason it passed or failed. */
export function genericPermission(c: Cred, ino: Inode, mask: number): Check {
  const a = aclPermissionCheck(c, ino, mask);
  const w = want(mask);
  const bitsText =
    a.cls === "all"
      ? `${modeString(ino.mode, ino.dir).slice(1)} gives ${w} to everyone`
      : `${a.cls} bits ${rwx(a.bits)} ${a.ok ? "include" : "lack"} ${w}`;
  if (a.ok) return { ok: true, cls: a.cls, cap: 0, why: a.cls === "owner" ? `${bitsText} (owner uid ${ino.uid})` : bitsText };
  const grant = (cap: number, how: string): Check => ({ ok: true, cls: a.cls, cap, why: `${bitsText}; ${CAP_NAMES[cap]} ${how}` });
  if (ino.dir) {
    // DACs are overridable for directories.
    if (!(mask & MAY_WRITE) && capable(c, CAP_DAC_READ_SEARCH)) return grant(CAP_DAC_READ_SEARCH, "overrides search");
    if (capable(c, CAP_DAC_OVERRIDE)) return grant(CAP_DAC_OVERRIDE, "overrides");
    return { ok: false, cls: a.cls, cap: 0, why: `${bitsText}; no CAP_DAC_READ_SEARCH or CAP_DAC_OVERRIDE` };
  }
  const m = mask & (MAY_READ | MAY_WRITE | MAY_EXEC);
  if (m === MAY_READ && capable(c, CAP_DAC_READ_SEARCH)) return grant(CAP_DAC_READ_SEARCH, "overrides read");
  if ((!(m & MAY_EXEC) || ino.mode & 0o111) && capable(c, CAP_DAC_OVERRIDE)) return grant(CAP_DAC_OVERRIDE, "overrides");
  const rs = m === MAY_READ ? "no CAP_DAC_READ_SEARCH or CAP_DAC_OVERRIDE" : capable(c, CAP_DAC_READ_SEARCH) ? "CAP_DAC_READ_SEARCH covers reads only; no CAP_DAC_OVERRIDE" : "no CAP_DAC_OVERRIDE";
  return { ok: false, cls: a.cls, cap: 0, why: `${bitsText}; ${rs}` };
}

// ---- seccomp: the filter ap.c installs, run by a small cBPF interpreter ----

export const SECCOMP_RET_ALLOW = 0x7fff0000;
export const SECCOMP_RET_ERRNO = 0x00050000;
export const NR_OPENAT = 257; // x86_64
const EPERM = 1;

export interface Insn {
  code: number;
  jt: number;
  jf: number;
  k: number;
}

/** ap.c's filter: load nr; if nr == openat return ERRNO(EPERM), else ALLOW. */
export const FILTER: Insn[] = [
  { code: 0x20, jt: 0, jf: 0, k: 0 }, // BPF_LD | BPF_W | BPF_ABS, offsetof(seccomp_data, nr)
  { code: 0x15, jt: 0, jf: 1, k: NR_OPENAT }, // BPF_JMP | BPF_JEQ | BPF_K
  { code: 0x06, jt: 0, jf: 0, k: SECCOMP_RET_ERRNO | EPERM }, // BPF_RET | BPF_K
  { code: 0x06, jt: 0, jf: 0, k: SECCOMP_RET_ALLOW },
];

/** Runs a cBPF program over seccomp_data with only nr set; returns the action and the pcs executed. */
export function runFilter(prog: Insn[], nr: number): { action: number; pcs: number[] } {
  let acc = 0;
  const pcs: number[] = [];
  for (let pc = 0; pc < prog.length; pc++) {
    const i = prog[pc];
    pcs.push(pc);
    if (i.code === 0x20) {
      if (i.k !== 0) throw new Error("only seccomp_data.nr is modeled");
      acc = nr;
    } else if (i.code === 0x15) {
      pc += acc === i.k ? i.jt : i.jf;
    } else if (i.code === 0x06) {
      return { action: i.k >>> 0, pcs };
    } else throw new Error(`unsupported cBPF op ${i.code}`);
  }
  throw new Error("filter fell off the end");
}

// ---- Landlock: one layer handling READ_FILE | WRITE_FILE ----

export const LL_READ_FILE = 1 << 2;
export const LL_WRITE_FILE = 1 << 1;

export interface Layer {
  handled: number;
  /** Directory or file path -> rights granted beneath it. */
  rules: Record<string, number>;
}

/** ap.c's ruleset: READ_FILE and WRITE_FILE handled, one rule granting both beneath /tmp/ap/other. */
export const LAYER: Layer = { handled: LL_READ_FILE | LL_WRITE_FILE, rules: { "/tmp/ap/other": LL_READ_FILE | LL_WRITE_FILE } };

/**
 * security/landlock/fs.c is_access_to_paths_allowed for one layer: start at
 * the file, clear the requested rights each rule on the way up grants, stop
 * when none is left; rights still set at / are denied.
 */
export function landlockCheck(layer: Layer, filePath: string, request: number): { ok: boolean; visited: string[] } {
  let need = request & layer.handled;
  const visited: string[] = [];
  let p = filePath;
  for (;;) {
    if (!need) return { ok: true, visited };
    visited.push(p);
    need &= ~(layer.rules[p] ?? 0);
    if (!need) return { ok: true, visited };
    if (p === "/") return { ok: false, visited };
    const cut = p.lastIndexOf("/");
    p = cut <= 0 ? "/" : p.slice(0, cut);
  }
}

// ---- the whole openat ----

export type Status = "pass" | "deny" | "skip";
export type Errno = "OK" | "EPERM" | "EACCES" | "ENOENT";
export const ERRNO_NUM: Record<Errno, number> = { OK: 0, EPERM: 1, EACCES: 13, ENOENT: 2 };

export interface Stage {
  key: string;
  /** Where in the kernel, e.g. "may_lookup". */
  where: string;
  /** What is checked, e.g. "MAY_EXEC on /tmp". */
  what: string;
  status: Status;
  detail: string;
}

export interface Outcome {
  errno: Errno;
  stages: Stage[];
}

export function openat(s: Setup): Outcome {
  const c = cred(s.caller);
  const t = tree(s);
  const mask = s.access === "read" ? MAY_READ : MAY_WRITE;
  const stages: Stage[] = [];
  let errno: Errno | null = null;
  const add = (key: string, where: string, what: string, run: () => { ok: boolean; detail: string; err?: Errno }) => {
    if (errno) {
      stages.push({ key, where, what, status: "skip", detail: "" });
      return;
    }
    const r = run();
    stages.push({ key, where, what, status: r.ok ? "pass" : "deny", detail: r.detail });
    if (!r.ok) errno = r.err!;
  };

  add("seccomp", "syscall entry", "seccomp filter", () => {
    if (!s.seccomp) return { ok: true, detail: "no filter installed" };
    const r = runFilter(FILTER, NR_OPENAT);
    if (r.action === SECCOMP_RET_ALLOW) return { ok: true, detail: `filter returns ALLOW after ${r.pcs.length} instructions` };
    return { ok: false, err: "EPERM", detail: `nr ${NR_OPENAT} is openat: filter returns ERRNO(EPERM) after ${r.pcs.length} instructions` };
  });
  for (const d of t.walk) {
    add(`walk-${d.name}`, "may_lookup", `MAY_EXEC on ${d.path}`, () => {
      const r = genericPermission(c, d, MAY_EXEC);
      return { ok: r.ok, detail: r.why, err: "EACCES" };
    });
  }
  add("lookup", "lookup", "entry f in /tmp/ap/d", () =>
    t.file ? { ok: true, detail: `found f, ${modeString(t.file.mode, false)} root:root` } : { ok: false, err: "ENOENT", detail: "d has no entry f" },
  );
  add("open", "may_open", `${s.access === "read" ? "MAY_READ" : "MAY_WRITE"} on f`, () => {
    const r = genericPermission(c, t.file!, mask);
    return { ok: r.ok, detail: r.why, err: "EACCES" };
  });
  add("landlock", "security_file_open", "Landlock", () => {
    if (!s.landlock) return { ok: true, detail: "no Landlock domain" };
    const right = s.access === "read" ? LL_READ_FILE : LL_WRITE_FILE;
    const name = s.access === "read" ? "READ_FILE" : "WRITE_FILE";
    const r = landlockCheck(LAYER, t.file!.path, right);
    if (r.ok) return { ok: true, detail: `a rule grants ${name}` };
    const names = r.visited.map((p) => (p === "/" ? "/" : p.slice(p.lastIndexOf("/") + 1)));
    return { ok: false, err: "EACCES", detail: `no rule on ${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}; ${name} is only granted beneath /tmp/ap/other` };
  });
  return { errno: errno ?? "OK", stages };
}

// ---- the recorded kernel results ----

const CODE: Record<string, Errno> = { o: "OK", p: "EPERM", a: "EACCES", n: "ENOENT" };

/** Position of a setup in ap.c's loop order, which RECORDED follows. */
export function recordIndex(s: Setup): number {
  let i = s.seccomp ? 1 : 0;
  i = i * 3 + CALLERS.indexOf(s.caller);
  i = i * 2 + DIRS.indexOf(s.dir);
  i = i * 3 + FILES.indexOf(s.file);
  i = i * 2 + (s.landlock ? 1 : 0);
  i = i * 2 + ACCESSES.indexOf(s.access);
  return i;
}

/** What Linux 6.18 returned for this setup. */
export function recorded(s: Setup): Errno {
  return CODE[RECORDED[recordIndex(s)]];
}

/** Every one of the 144 setups, in recording order. */
export function allSetups(): Setup[] {
  const out: Setup[] = [];
  for (const seccomp of [false, true])
    for (const caller of CALLERS)
      for (const dir of DIRS)
        for (const file of FILES)
          for (const landlock of [false, true])
            for (const access of ACCESSES) out.push({ seccomp, caller, dir, file, landlock, access });
  return out;
}

// ---- presets ----

export interface Preset {
  key: string;
  label: string;
  setup: Setup;
}

const base: Setup = { seccomp: false, caller: "user", dir: "0755", file: "0644", landlock: false, access: "read" };

export const PRESETS: Preset[] = [
  { key: "read", label: "uid 1000 reads a 0644 file", setup: { ...base } },
  { key: "write", label: "uid 1000 writes a 0644 file", setup: { ...base, access: "write" } },
  { key: "search", label: "Directory 0700 stops the walk", setup: { ...base, dir: "0700", file: "missing" } },
  { key: "dac-read", label: "CAP_DAC_READ_SEARCH reads a 0600 file", setup: { ...base, caller: "dac", dir: "0700", file: "0600" } },
  { key: "dac-write", label: "CAP_DAC_READ_SEARCH cannot write", setup: { ...base, caller: "dac", dir: "0700", file: "0600", access: "write" } },
  { key: "landlock", label: "Landlock denies root", setup: { ...base, caller: "root", file: "0600", landlock: true } },
  { key: "seccomp", label: "seccomp denies before any lookup", setup: { ...base, caller: "root", seccomp: true, landlock: true } },
];

export function presetKey(v: unknown): string {
  const k = typeof v === "string" ? v : "";
  return PRESETS.some((p) => p.key === k) ? k : PRESETS[0].key;
}
