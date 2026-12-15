// The kernel's capability check across user namespaces, as Linux 6.18 does it,
// for the namespace tree that nscap.c builds:
//
//   init -> U1 (created by UID 1000, uid_map "0 1000 1") -> U2 (created by U1's root, "0 0 1")
//   init -> W  (created by root, uid_map "0 100000 65536")
//
// capable() follows security/commoncap.c cap_capable_helper: start at the
// target namespace and walk toward init. At each namespace:
//   1. it is the caller's namespace: the answer is whether the capability is in
//      the caller's effective set;
//   2. its level is not deeper than the caller's: the caller's namespace cannot
//      be an ancestor, EPERM;
//   3. its parent is the caller's namespace and its owner is the caller's euid:
//      granted (the creator of a namespace holds every capability in it);
//   4. otherwise move to the parent.
// setns(CLONE_NEWUSER) follows kernel/user_namespace.c userns_install: EINVAL
// if the target is the caller's own namespace, then ns_capable(target,
// CAP_SYS_ADMIN). Opening a file follows fs/namei.c generic_permission for a
// regular file: the mode bits, then CAP_DAC_READ_SEARCH (for a read) and
// CAP_DAC_OVERRIDE, each through kernel/capability.c capable_wrt_inode_uidgid:
// the capability in the caller's own namespace, and only if the inode's uid
// and gid are both mapped in that namespace (privileged_wrt_inode_uidgid).

import { RECORDED } from "./data";

export type NsName = "init" | "U1" | "U2" | "W";
export type Cap = "CAP_SYS_ADMIN" | "CAP_DAC_READ_SEARCH" | "CAP_DAC_OVERRIDE";

export interface Ns {
  name: NsName;
  level: number;
  parent: NsName | null;
  /** The kuid that created the namespace (ns->owner). */
  owner: number;
  /** The uid_map as written, relative to the parent namespace. */
  map: string;
  /** The same map in kernel ids: [first id inside, first kuid, count]. One extent each here. */
  kmap: [number, number, number];
  /** How nscap.c made it. */
  made: string;
}

/** The tree nscap.c builds. gid_map equals uid_map in every namespace. */
export const NS: Record<NsName, Ns> = {
  init: { name: "init", level: 0, parent: null, owner: 0, map: "0 0 4294967295", kmap: [0, 0, 4294967295], made: "the initial user namespace" },
  U1: { name: "U1", level: 1, parent: "init", owner: 1000, map: "0 1000 1", kmap: [0, 1000, 1], made: "created by UID 1000 in init" },
  // "0 0 1" maps U2's uid 0 to U1's uid 0, which is kuid 1000.
  U2: { name: "U2", level: 2, parent: "U1", owner: 1000, map: "0 0 1", kmap: [0, 1000, 1], made: "created by root of U1 (kuid 1000) in U1" },
  W: { name: "W", level: 1, parent: "init", owner: 0, map: "0 100000 65536", kmap: [0, 100000, 65536], made: "created by root in init" },
};

export const NS_ORDER: NsName[] = ["init", "U1", "U2", "W"];

export interface Caller {
  key: string;
  /** The subject's name in nscap.jsonl. */
  label: string;
  ns: NsName;
  /** Effective, filesystem uid and gid, as kernel ids. */
  euid: number;
  egid: number;
  /** The effective capability set. */
  caps: "all" | "all but CAP_SYS_ADMIN" | "none";
  /** How nscap.c sets the subject up. */
  how: string;
  /** setns calls the setup makes, which must succeed (checked by the tests). */
  joins: [from: string, target: NsName][];
}

export const CALLERS: Caller[] = [
  { key: "root", label: "root in init", ns: "init", euid: 0, egid: 0, caps: "all", how: "The test program itself, root in the initial namespace.", joins: [] },
  { key: "root-nosysadmin", label: "root in init without CAP_SYS_ADMIN", ns: "init", euid: 0, egid: 0, caps: "all but CAP_SYS_ADMIN", how: "Root, with CAP_SYS_ADMIN dropped from the effective set by capset().", joins: [] },
  { key: "u1000", label: "UID 1000 in init", ns: "init", euid: 1000, egid: 1000, caps: "none", how: "Root after setresuid(1000): changing every uid away from 0 clears the capability sets.", joins: [] },
  { key: "u1001", label: "UID 1001 in init", ns: "init", euid: 1001, egid: 1001, caps: "none", how: "Root after setresuid(1001); it neither created nor owns any namespace.", joins: [] },
  { key: "u1root", label: "root in U1", ns: "U1", euid: 1000, egid: 1000, caps: "all", how: "UID 1000 joins U1 with setns(), which gives a full capability set in U1, then setresuid(0): uid 0 in U1 is kuid 1000.", joins: [["u1000", "U1"]] },
  { key: "u1root-nosysadmin", label: "root in U1 without CAP_SYS_ADMIN", ns: "U1", euid: 1000, egid: 1000, caps: "all but CAP_SYS_ADMIN", how: "Root in U1, with CAP_SYS_ADMIN dropped from the effective set.", joins: [["u1000", "U1"]] },
  { key: "u2root", label: "root in U2", ns: "U2", euid: 1000, egid: 1000, caps: "all", how: "Root in U1 joins U2 with setns(). uid 0 in U2 is still kuid 1000.", joins: [["u1000", "U1"], ["u1root", "U2"]] },
  { key: "wroot", label: "root in W", ns: "W", euid: 100000, egid: 0, caps: "all", how: "Root joins W with setns(), then setresuid(0): uid 0 in W is kuid 100000. The gid stays kgid 0.", joins: [["root", "W"]] },
];

export type OpKey = "setns-U1" | "setns-U2" | "setns-W" | "read-2000" | "read-100005";

export interface Op {
  key: OpKey;
  label: string;
  kind: "setns" | "read";
  target: NsName | null;
  /** For a read: the file's owner kuid (and kgid, the same number). */
  owner: number;
}

export const OPS: Op[] = [
  { key: "setns-U1", label: "setns into U1", kind: "setns", target: "U1", owner: 0 },
  { key: "setns-U2", label: "setns into U2", kind: "setns", target: "U2", owner: 0 },
  { key: "setns-W", label: "setns into W", kind: "setns", target: "W", owner: 0 },
  { key: "read-2000", label: "read a 0600 file of kuid 2000", kind: "read", target: null, owner: 2000 },
  { key: "read-100005", label: "read a 0600 file of kuid 100005", kind: "read", target: null, owner: 100005 },
];

/** The file mode nscap.c gives both files. */
export const FILE_MODE = 0o600;

export type Tone = "pass" | "fail" | "move" | "info";

export interface Step {
  /** The namespace this step looks at, if any. */
  ns: NsName | null;
  /** A short name for the rule. */
  rule: string;
  text: string;
  tone: Tone;
}

export type ErrName = "granted" | "EPERM" | "EACCES" | "EINVAL";
export const ERRNO: Record<ErrName, number> = { granted: 0, EPERM: 1, EACCES: 13, EINVAL: 22 };

export interface Outcome {
  caller: Caller;
  op: Op;
  result: ErrName;
  errno: number;
  steps: Step[];
}

export function caller(key: string): Caller {
  return CALLERS.find((c) => c.key === key) ?? CALLERS[0];
}

export function op(key: string): Op {
  return OPS.find((o) => o.key === key) ?? OPS[0];
}

export function hasCap(c: Caller, cap: Cap): boolean {
  if (c.caps === "all") return true;
  if (c.caps === "none") return false;
  return cap !== "CAP_SYS_ADMIN";
}

/** from_kuid(): the id inside ns that maps to kuid, or null when it is not mapped. */
export function inside(ns: NsName, kuid: number): number | null {
  const [first, lower, count] = NS[ns].kmap;
  return kuid >= lower && kuid - lower < count ? first + (kuid - lower) : null;
}

export const kuidText = (k: number) => `kuid ${k}`;

/** cap_capable_helper(): the walk from target toward init, one step per namespace looked at. */
export function capable(c: Caller, target: NsName, cap: Cap): { granted: boolean; steps: Step[] } {
  const steps: Step[] = [];
  const credNs = NS[c.ns];
  let ns = NS[target];
  for (;;) {
    if (ns.name === credNs.name) {
      const has = hasCap(c, cap);
      steps.push({
        ns: ns.name,
        rule: "caller's namespace",
        text: `${ns.name} is the caller's own namespace, so the answer is the effective set: ${cap} is ${has ? "in it, granted" : "not in it, EPERM"}.`,
        tone: has ? "pass" : "fail",
      });
      return { granted: has, steps };
    }
    if (ns.level <= credNs.level) {
      steps.push({
        ns: ns.name,
        rule: "level check",
        text: `${ns.name} is at level ${ns.level}, no deeper than the caller's ${credNs.name} at level ${credNs.level}, so ${credNs.name} is not an ancestor of the target: EPERM.`,
        tone: "fail",
      });
      return { granted: false, steps };
    }
    const parent = NS[ns.parent!];
    if (parent.name === credNs.name && ns.owner === c.euid) {
      steps.push({
        ns: ns.name,
        rule: "owner rule",
        text: `${ns.name}'s parent is ${parent.name}, the caller's namespace, and ${ns.name}'s owner ${kuidText(ns.owner)} is the caller's euid: the owner holds every capability in it, granted.`,
        tone: "pass",
      });
      return { granted: true, steps };
    }
    const why =
      parent.name === credNs.name
        ? `${ns.name}'s parent is ${parent.name}, the caller's namespace, but its owner ${kuidText(ns.owner)} is not the caller's euid ${kuidText(c.euid)}`
        : `${ns.name}'s parent ${parent.name} is not the caller's namespace ${credNs.name}`;
    steps.push({ ns: ns.name, rule: "move to parent", text: `${why}: move up to ${parent.name}.`, tone: "move" });
    ns = parent;
  }
}

/** setns(fd, CLONE_NEWUSER): userns_install(). */
function setns(c: Caller, target: NsName): { result: ErrName; steps: Step[] } {
  if (target === c.ns) {
    return {
      result: "EINVAL",
      steps: [{ ns: target, rule: "same namespace", text: `userns_install: ${target} is already the caller's namespace. Rejoining it would hand out a fresh full capability set, so setns refuses: EINVAL.`, tone: "fail" }],
    };
  }
  const steps: Step[] = [{ ns: target, rule: "userns_install", text: `userns_install: ${target} is not the caller's namespace; joining needs CAP_SYS_ADMIN in ${target} (ns_capable).`, tone: "info" }];
  const walk = capable(c, target, "CAP_SYS_ADMIN");
  steps.push(...walk.steps);
  steps.push(
    walk.granted
      ? { ns: target, rule: "result", text: `setns succeeds: the caller now runs in ${target} with a full capability set there.`, tone: "pass" }
      : { ns: null, rule: "result", text: "setns fails with EPERM.", tone: "fail" },
  );
  return { result: walk.granted ? "granted" : "EPERM", steps };
}

const rwx = (bits: number) => `${bits & 4 ? "r" : "-"}${bits & 2 ? "w" : "-"}${bits & 1 ? "x" : "-"}`;

/** open(O_RDONLY) of the 0600 file: generic_permission() for a regular file and MAY_READ. */
function read(c: Caller, owner: number): { result: ErrName; steps: Step[] } {
  const steps: Step[] = [];
  const mode = FILE_MODE;
  let bits: number;
  let who: string;
  if (c.euid === owner) {
    bits = (mode >> 6) & 7;
    who = "the caller's fsuid is the owner, so the owner bits apply";
  } else if (c.egid === owner) {
    bits = (mode >> 3) & 7;
    who = "the caller's gid is the file's group, so the group bits apply";
  } else {
    bits = mode & 7;
    who = `the caller's fsuid ${kuidText(c.euid)} is not the owner and its kgid ${c.egid} is not the file's group, so the other bits apply`;
  }
  const modeOk = (bits & 4) !== 0;
  steps.push({
    ns: null,
    rule: "mode bits",
    text: `Mode ${mode.toString(8).padStart(4, "0")}, owner ${kuidText(owner)}: ${who}. They are ${rwx(bits)}: ${modeOk ? "read allowed" : "no read"}.`,
    tone: modeOk ? "pass" : "fail",
  });
  if (modeOk) {
    steps.push({ ns: null, rule: "result", text: "open succeeds.", tone: "pass" });
    return { result: "granted", steps };
  }
  for (const cap of ["CAP_DAC_READ_SEARCH", "CAP_DAC_OVERRIDE"] as Cap[]) {
    // capable_wrt_inode_uidgid asks ns_capable(current_user_ns(), cap): the
    // walk starts and ends at the caller's own namespace.
    const walk = capable(c, c.ns, cap);
    const lead = cap === "CAP_DAC_READ_SEARCH" ? "A read may use CAP_DAC_READ_SEARCH" : "Next, CAP_DAC_OVERRIDE";
    steps.push({
      ns: c.ns,
      rule: cap,
      text: `${lead}, checked in the caller's own namespace ${c.ns}: ${walk.granted ? "it is in the effective set" : "it is not in the effective set, so it does not help"}.`,
      tone: walk.granted ? "pass" : "fail",
    });
    if (!walk.granted) continue;
    const inUid = inside(c.ns, owner);
    const mapped = inUid !== null;
    const map = NS[c.ns].map;
    steps.push({
      ns: c.ns,
      rule: "uid mapping",
      text: mapped
        ? `privileged_wrt_inode_uidgid: ${kuidText(owner)} and kgid ${owner} are mapped in ${c.ns} (as ${inUid}${c.ns === "init" ? "" : `, uid_map ${map}`}), so ${cap} applies to this file: read allowed.`
        : `privileged_wrt_inode_uidgid: ${kuidText(owner)} is not mapped in ${c.ns} (uid_map ${map}), so ${cap} does not apply to this file.`,
      tone: mapped ? "pass" : "fail",
    });
    if (mapped) {
      steps.push({ ns: null, rule: "result", text: "open succeeds.", tone: "pass" });
      return { result: "granted", steps };
    }
  }
  steps.push({ ns: null, rule: "result", text: "open fails with EACCES.", tone: "fail" });
  return { result: "EACCES", steps };
}

export function run(callerKey: string, opKey: string): Outcome {
  const c = caller(callerKey);
  const o = op(opKey);
  const r = o.kind === "setns" ? setns(c, o.target!) : read(c, o.owner);
  return { caller: c, op: o, result: r.result, errno: ERRNO[r.result], steps: r.steps };
}

/** The errno Linux 6.18 returned for this caller and operation, if nscap.c recorded it. */
export function recorded(callerKey: string, opKey: string): number | undefined {
  const c = caller(callerKey);
  const o = op(opKey);
  const test = o.kind;
  const target = o.kind === "setns" ? o.target! : String(o.owner);
  return RECORDED.find((r) => r[0] === test && r[1] === c.label && r[2] === target)?.[3];
}

export const ERRNAME: Record<number, string> = { 0: "success", 1: "EPERM", 13: "EACCES", 22: "EINVAL" };

export interface Preset {
  key: string;
  caller: string;
  op: OpKey;
}

export const PRESETS: Preset[] = [
  { key: "owner", caller: "u1000", op: "setns-U2" },
  { key: "nocap", caller: "root-nosysadmin", op: "setns-W" },
  { key: "rejoin", caller: "u1root", op: "setns-U1" },
  { key: "sibling", caller: "wroot", op: "setns-U2" },
  { key: "unmapped", caller: "u1root", op: "read-2000" },
  { key: "mapped", caller: "wroot", op: "read-100005" },
];

export function presetKey(v: unknown): string {
  return PRESETS.some((p) => p.key === v) ? (v as string) : PRESETS[0].key;
}
