// What execve does to a process's user IDs and capability sets in Linux 6.18,
// computed step by step as the kernel does it:
//
//   fs/exec.c bprm_fill_uid: a set-user-ID file sets the new euid to its
//     owner, unless no_new_privs is set (then the bit is ignored).
//   security/commoncap.c cap_bprm_creds_from_file:
//     get_file_caps / bprm_caps_from_vfs_caps: pP' = (fP & bounding) | (pI & fI);
//       if fE is set and some fP bit did not make it into pP', execve fails
//       with EPERM.
//     handle_privileged_root (unless SECBIT_NOROOT): if the file has
//       capabilities and the new euid is 0 while the real uid is not
//       (set-user-ID root plus file capabilities), skip; else if the new euid
//       or the real uid is 0, pP' = bounding | pI; if the new euid is 0, fE
//       is treated as set.
//     no_new_privs: if the euid changed or pP' gained bits, pP' is
//       intersected with the old permitted set and euid is reset to the real
//       uid (the unsafe-exec downgrade; ptrace and shared fs are not modeled).
//     suid = fsuid = euid.
//     pA' = 0 if the file has capabilities or the euid changed, else pA.
//     pP' |= pA'; pE' = fE ? pP' : pA'.
//   pI' = pI and the bounding set are unchanged.
//
// Masks are BigInt over the 41 capabilities 0..40 (CAP_LAST_CAP is
// CAP_CHECKPOINT_RESTORE). Group IDs are not modeled: they never change here.

import { ROWS } from "./data";

export const NCAPS = 41;
export const VALID = (1n << BigInt(NCAPS)) - 1n;
export const bit = (c: number): bigint => 1n << BigInt(c);

export const CAP_NAMES = [
  "CHOWN", "DAC_OVERRIDE", "DAC_READ_SEARCH", "FOWNER", "FSETID", "KILL", "SETGID", "SETUID", "SETPCAP",
  "LINUX_IMMUTABLE", "NET_BIND_SERVICE", "NET_BROADCAST", "NET_ADMIN", "NET_RAW", "IPC_LOCK", "IPC_OWNER",
  "SYS_MODULE", "SYS_RAWIO", "SYS_CHROOT", "SYS_PTRACE", "SYS_PACCT", "SYS_ADMIN", "SYS_BOOT", "SYS_NICE",
  "SYS_RESOURCE", "SYS_TIME", "SYS_TTY_CONFIG", "MKNOD", "LEASE", "AUDIT_WRITE", "AUDIT_CONTROL", "SETFCAP",
  "MAC_OVERRIDE", "MAC_ADMIN", "SYSLOG", "WAKE_ALARM", "BLOCK_SUSPEND", "AUDIT_READ", "PERFMON", "BPF",
  "CHECKPOINT_RESTORE",
].map((n) => `CAP_${n}`);

/** The six capabilities the grid shows one column each for. */
export const SHOWN = [1, 7, 12, 13, 21, 24];
export const OTHERS = [...Array(NCAPS).keys()].filter((c) => !SHOWN.includes(c));
export const OTHERS_MASK = OTHERS.reduce((m, c) => m | bit(c), 0n);

/** The test machine's bounding set: every capability but CAP_SYS_RESOURCE. */
export const MACHINE_BSET = 0x1fffeffffffn;

export interface Before {
  ruid: number;
  euid: number;
  inh: bigint;
  perm: bigint;
  eff: bigint;
  bset: bigint;
  amb: bigint;
  nnp: boolean;
  noroot: boolean;
}

export interface FileCaps {
  /** Owner of a set-user-ID file, or null when the set-user-ID bit is clear. */
  suid: number | null;
  fP: bigint;
  fI: bigint;
  fE: boolean;
}

export interface After {
  inh: bigint;
  perm: bigint;
  eff: bigint;
  bset: bigint;
  amb: bigint;
  ruid: number;
  euid: number;
  suid: number;
}

export type Tone = "info" | "gain" | "loss" | "error";

export interface Rule {
  tone: Tone;
  text: string;
}

export interface Result {
  /** null on success, "EPERM" when execve fails. */
  error: "EPERM" | null;
  after: After | null;
  /** fP bits that did not reach the new permitted set. */
  missing: bigint;
  rules: Rule[];
}

const SET_NAMES = ["inh", "perm", "eff", "bset", "amb"] as const;
export type SetName = (typeof SET_NAMES)[number];

export const capList = (m: bigint): number[] => [...Array(NCAPS).keys()].filter((c) => (m & bit(c)) !== 0n);
const uidName = (u: number) => (u === 0 ? "0 (root)" : u === 65534 ? "65534 (nobody)" : String(u));

/** Names for a mask in a sentence: the names when few, else a count. */
export function capWords(m: bigint): string {
  const cs = capList(m);
  if (!cs.length) return "nothing";
  if (cs.length === NCAPS) return `all ${NCAPS} capabilities`;
  if (cs.length <= 3) return cs.map((c) => CAP_NAMES[c]).join(", ");
  return `${cs.length} capabilities`;
}

/** The kernel's invariants on a live process: pE and pA within pP, pA within pI. */
export function valid(b: Before): boolean {
  return !(b.eff & ~b.perm) && !(b.amb & ~(b.perm & b.inh));
}

export function execve(b: Before, f: FileCaps): Result {
  const rules: Rule[] = [];
  const fP = f.fP & VALID;
  const fI = f.fI & VALID;
  const say = (tone: Tone, text: string) => rules.push({ tone, text });

  // fs/exec.c bprm_fill_uid
  let euid = b.euid;
  if (f.suid !== null) {
    if (b.nnp) say("info", "set-user-ID bit ignored: no_new_privs is set");
    else {
      euid = f.suid;
      if (euid !== b.euid) say("info", `set-user-ID: euid becomes ${uidName(euid)}, the file's owner`);
      else say("info", `set-user-ID: euid stays ${uidName(euid)}, the file's owner`);
    }
  }

  // get_file_caps -> bprm_caps_from_vfs_caps
  let perm = 0n;
  let effective = false;
  let hasFcap = false;
  let missing = 0n;
  if (fP || fI || f.fE) {
    hasFcap = true;
    effective = f.fE;
    perm = (b.bset & fP) | (b.inh & fI);
    missing = fP & ~perm;
    say("info", `file capabilities: permitted = (fP & bounding) | (pI & fI) = ${capWords(perm)}`);
    if (missing) {
      const names = capWords(missing);
      const verb = capList(missing).length === 1 ? "is" : "are";
      if (effective) {
        say("error", `execve fails with EPERM: ${names} ${verb} in fP but not in the bounding set (fE is set)`);
        return { error: "EPERM", after: null, missing, rules };
      }
      say("loss", `${names} in fP ${verb} dropped: not in the bounding set (no error because fE is clear)`);
    }
  } else {
    say("info", "no file capabilities: permitted starts empty");
  }

  // handle_privileged_root
  let rootEffective = false;
  if (b.noroot) {
    if (b.ruid === 0 || euid === 0) say("info", "root rule off: SECBIT_NOROOT is set");
  } else if (hasFcap && b.ruid !== 0 && euid === 0) {
    say("info", "root rule skipped: set-user-ID root and file capabilities, run by a non-root user");
  } else {
    if (euid === 0 || b.ruid === 0) {
      perm = b.bset | b.inh;
      say("gain", `root rule (${euid === 0 ? "euid" : "real uid"} 0): fP = fI = all, so permitted = bounding | pI`);
    }
    if (euid === 0 && !effective) {
      effective = true;
      rootEffective = true;
      say("gain", "root rule: euid 0, so fE is treated as set");
    }
  }

  // The unsafe-exec downgrade, here only for no_new_privs.
  const idChanged = euid !== b.euid;
  const gained = (perm & ~b.perm) !== 0n;
  if ((idChanged || gained) && b.nnp) {
    perm &= b.perm;
    const reset = euid !== b.ruid;
    euid = b.ruid;
    say("loss", `no_new_privs: permitted limited to old permitted${reset ? `, euid reset to real uid ${b.ruid}` : ""}`);
  }

  // Ambient.
  let amb = b.amb;
  if (hasFcap || idChanged) {
    if (amb) say("loss", `ambient cleared: ${hasFcap ? "file has capabilities" : "euid changed"}`);
    amb = 0n;
  } else if (amb) {
    say("gain", `ambient kept: ${capWords(amb)} added to permitted and effective`);
  }
  perm |= amb;
  const eff = effective ? perm : amb;
  say("info", effective ? `effective = permitted (${rootEffective ? "root rule" : "fE set"})` : "effective = ambient (fE clear)");
  const lost = b.perm & ~perm;
  if (lost) say("loss", `permitted loses ${capWords(lost)}: no rule carries ${capList(lost).length === 1 ? "it" : "them"} across execve`);

  return { error: null, after: { inh: b.inh, perm, eff, bset: b.bset, amb, ruid: b.ruid, euid, suid: euid }, missing, rules };
}

// ---- recorded cases ----

export interface Case {
  key: string;
  name: string;
  file: string;
  before: Before;
  fcaps: FileCaps;
  /** The kernel's result: errno, or the state report.c printed. */
  after: { errno: number } | After;
}

const h = (s: string) => BigInt(`0x${s}`);

export const CASES: Case[] = ROWS.map((r) => ({
  key: r[0],
  name: r[1],
  before: { ruid: r[2], euid: r[3], inh: h(r[4]), perm: h(r[5]), eff: h(r[6]), bset: h(r[7]), amb: h(r[8]), nnp: r[9] === 1, noroot: r[10] === 1 },
  file: r[11],
  fcaps: { suid: r[12] < 0 ? null : r[12], fP: h(r[13]), fI: h(r[14]), fE: r[15] === 1 },
  after:
    typeof r[16] === "number"
      ? { errno: r[16] }
      : { inh: h(r[16][0]), perm: h(r[16][1]), eff: h(r[16][2]), bset: h(r[16][3]), amb: h(r[16][4]), ruid: r[16][5], euid: r[16][6], suid: r[16][7] },
}));

export function sameInput(b1: Before, f1: FileCaps, b2: Before, f2: FileCaps): boolean {
  return (
    b1.ruid === b2.ruid &&
    b1.euid === b2.euid &&
    SET_NAMES.every((k) => b1[k] === b2[k]) &&
    b1.nnp === b2.nnp &&
    b1.noroot === b2.noroot &&
    f1.suid === f2.suid &&
    f1.fP === f2.fP &&
    f1.fI === f2.fI &&
    f1.fE === f2.fE
  );
}

/** Whether the model's result equals a recorded one. */
export function sameResult(r: Result, k: Case["after"]): boolean {
  if ("errno" in k) return r.error === "EPERM" && k.errno === 1;
  if (!r.after) return false;
  const a = r.after;
  return SET_NAMES.every((s) => a[s] === k[s]) && a.ruid === k.ruid && a.euid === k.euid && a.suid === k.suid;
}

export function findCase(b: Before, f: FileCaps): Case | undefined {
  return CASES.find((c) => sameInput(c.before, c.fcaps, b, f));
}

export function presetKey(v: unknown): string {
  if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= CASES.length) return CASES[v - 1].key;
  const k = typeof v === "string" ? v : "";
  return CASES.some((c) => c.key === k) ? k : "user-suid-root";
}

// ---- editing, keeping the kernel's invariants ----

export type GridRow = SetName | "fP" | "fI";

/** Sets or clears the bits of mask in one row; pE and pA follow pP, pA follows pI. */
export function setBits(b: Before, f: FileCaps, row: GridRow, mask: bigint, on: boolean): { before: Before; file: FileCaps } {
  const nb = { ...b };
  const nf = { ...f };
  const put = (v: bigint) => (on ? v | mask : v & ~mask);
  switch (row) {
    case "fP":
      nf.fP = put(f.fP);
      break;
    case "fI":
      nf.fI = put(f.fI);
      break;
    case "perm":
      nb.perm = put(b.perm);
      if (!on) {
        nb.eff &= ~mask;
        nb.amb &= ~mask;
      }
      break;
    case "inh":
      nb.inh = put(b.inh);
      if (!on) nb.amb &= ~mask;
      break;
    case "eff":
      nb.eff = put(b.eff);
      if (on) nb.perm |= mask;
      break;
    case "amb":
      nb.amb = put(b.amb);
      if (on) {
        nb.perm |= mask;
        nb.inh |= mask;
      }
      break;
    case "bset":
      nb.bset = put(b.bset);
      break;
  }
  return { before: nb, file: nf };
}
