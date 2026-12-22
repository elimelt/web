// The kernel's uid_map rules, free of the DOM.
//
// validate() follows map_write() and new_idmap_permitted() in
// kernel/user_namespace.c (Linux 6.18): each line is parsed in order, a line
// whose start is (u32)-1, whose length is 0 or whose range wraps past 2^32,
// or whose inside or outside range overlaps an earlier line is EINVAL; then a
// writer without CAP_SETUID in the parent may install only one line of
// length 1 that maps its own euid, and anything else is EPERM. A failed write
// leaves the map empty.
//
// access() is what a process inside the namespace gets for each file: stat's
// st_uid (the overflow ID 65534 for an owner with no mapping), open(O_WRONLY)
// under generic_permission() with CAP_DAC_OVERRIDE through
// capable_wrt_inode_uidgid(), and chown(path, 0, -1) under chown_ok(). The
// process is uid 0 inside when 0 is mapped; otherwise it is the creating
// process, which keeps every capability in the namespace until it calls
// execve. gid_map is assumed to carry the same lines and each file's group to
// equal its owner, so a capability applies exactly when the owner is mapped.

export const U32 = 2 ** 32;
export const OVERFLOW = 65534;
export const MAX_EXTENTS = 340;
export const CREATOR = 1000;

export interface Line {
  inside: number;
  outside: number;
  count: number;
}

/** A line as the reader typed it, three fields of text. */
export type RawLine = [string, string, string];

export type Writer = "self" | "root";

export interface FileSpec {
  name: string;
  /** The owner's kuid; the file's group is the same number. */
  owner: number;
  mode: number;
}

// Must match FILES in namespaces-and-containers-experiments/uidmap_record.py.
export const FILES: FileSpec[] = [
  { name: "/home/u/notes", owner: 1000, mode: 0o600 },
  { name: "/root/key", owner: 0, mode: 0o600 },
  { name: "rootfs/etc/passwd", owner: 100000, mode: 0o644 },
  { name: "rootfs/srv/db", owner: 101000, mode: 0o600 },
  { name: "/home/v/private", owner: 2000, mode: 0o600 },
  { name: "/tmp/shared", owner: 2000, mode: 0o666 },
];

/**
 * One field as simple_strtoul reads it and map_write stores it in a u32:
 * decimal digits, reduced modulo 2^32. Anything else is a parse error.
 */
export function parseField(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,15}$/.test(t)) return null;
  return Number(t) % U32;
}

export type Problem =
  | { kind: "parse"; line: number }
  | { kind: "start"; line: number; side: "inside" | "outside" }
  | { kind: "wrap"; line: number; side: "inside" | "outside" }
  | { kind: "zero"; line: number }
  | { kind: "overlap"; line: number; with: number; side: "inside" | "outside" }
  | { kind: "toomany"; line: number }
  | { kind: "empty" }
  | { kind: "unprivileged"; reason: "lines" | "count" | "id" };

export type Verdict = { ok: true; map: Line[] } | { ok: false; errno: "EINVAL" | "EPERM"; problem: Problem; parsed: (Line | null)[] };

const last = (start: number, count: number) => start + count - 1;
const meets = (a: number, al: number, b: number, bl: number) => a <= bl && al >= b;

/** Runs map_write's checks on the typed lines, in the kernel's order. */
export function validate(raw: RawLine[], writer: Writer, creator = CREATOR): Verdict {
  const parsed: (Line | null)[] = raw.map(([a, b, c]) => {
    const inside = parseField(a);
    const outside = parseField(b);
    const count = parseField(c);
    return inside === null || outside === null || count === null ? null : { inside, outside, count };
  });
  const fail = (errno: "EINVAL" | "EPERM", problem: Problem): Verdict => ({ ok: false, errno, problem, parsed });
  const map: Line[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const e = parsed[i];
    if (!e) return fail("EINVAL", { kind: "parse", line: i });
    if (e.inside === U32 - 1) return fail("EINVAL", { kind: "start", line: i, side: "inside" });
    if (e.outside === U32 - 1) return fail("EINVAL", { kind: "start", line: i, side: "outside" });
    if (e.count === 0) return fail("EINVAL", { kind: "zero", line: i });
    if ((e.inside + e.count) % U32 <= e.inside) return fail("EINVAL", { kind: "wrap", line: i, side: "inside" });
    if ((e.outside + e.count) % U32 <= e.outside) return fail("EINVAL", { kind: "wrap", line: i, side: "outside" });
    for (let j = 0; j < map.length; j++) {
      const p = map[j];
      if (meets(p.inside, last(p.inside, p.count), e.inside, last(e.inside, e.count)))
        return fail("EINVAL", { kind: "overlap", line: i, with: j, side: "inside" });
      if (meets(p.outside, last(p.outside, p.count), e.outside, last(e.outside, e.count)))
        return fail("EINVAL", { kind: "overlap", line: i, with: j, side: "outside" });
    }
    if (map.length + 1 === MAX_EXTENTS && i < parsed.length - 1) return fail("EINVAL", { kind: "toomany", line: i + 1 });
    map.push(e);
  }
  if (!map.length) return fail("EINVAL", { kind: "empty" });
  if (writer === "self") {
    // new_idmap_permitted: the one case allowed without CAP_SETUID.
    if (map.length !== 1) return fail("EPERM", { kind: "unprivileged", reason: "lines" });
    if (map[0].count !== 1) return fail("EPERM", { kind: "unprivileged", reason: "count" });
    if (map[0].outside !== creator) return fail("EPERM", { kind: "unprivileged", reason: "id" });
  }
  return { ok: true, map };
}

/** Inside ID to kuid (map_id_down), or null if the ID has no mapping. */
export function down(map: Line[], id: number): number | null {
  for (const e of map) if (id >= e.inside && id - e.inside < e.count) return e.outside + (id - e.inside);
  return null;
}

/** kuid to inside ID (map_id_up), or null if the kuid has no mapping. */
export function up(map: Line[], kuid: number): number | null {
  for (const e of map) if (kuid >= e.outside && kuid - e.outside < e.count) return e.inside + (kuid - e.outside);
  return null;
}

/** What stat shows inside for an owner. */
export const shown = (map: Line[], kuid: number) => up(map, kuid) ?? OVERFLOW;

export interface Subject {
  /** The process's fsuid as a kuid. */
  kuid: number;
  /** Its uid as getuid() reports it inside. */
  inside: number;
  /** True when it is uid 0 inside; false when 0 has no mapping. */
  root: boolean;
}

export function subject(map: Line[], creator = CREATOR): Subject {
  const r = down(map, 0);
  if (r !== null) return { kuid: r, inside: 0, root: true };
  return { kuid: creator, inside: shown(map, creator), root: false };
}

export type WriteResult = "ok" | "EACCES";
export type ChownResult = "ok" | "EPERM" | "EINVAL";

export interface Access {
  inside: number;
  mapped: boolean;
  write: WriteResult;
  /** Which rule decided the write. */
  writeBy: "owner bits" | "other bits" | "CAP_DAC_OVERRIDE" | "denied";
  chown: ChownResult;
  /** The owner seen from the host after the chown attempt. */
  outsideAfter: number;
}

export function access(map: Line[], file: FileSpec, creator = CREATOR): Access {
  const s = subject(map, creator);
  const mapped = up(map, file.owner) !== null;
  const own = file.owner === s.kuid;
  // generic_permission: the owner class if fsuid owns the file; the group
  // class never applies here (the group equals the owner and setgroups left
  // no supplementary groups); otherwise the other class.
  const bits = own ? (file.mode >> 6) & 2 : file.mode & 2;
  let write: WriteResult = "EACCES";
  let writeBy: Access["writeBy"] = "denied";
  if (bits) {
    write = "ok";
    writeBy = own ? "owner bits" : "other bits";
  } else if (mapped) {
    write = "ok";
    writeBy = "CAP_DAC_OVERRIDE";
  }
  let chown: ChownResult;
  const target = down(map, 0);
  if (target === null) chown = "EINVAL";
  else if (own && target === file.owner) chown = "ok";
  else chown = mapped ? "ok" : "EPERM";
  return { inside: shown(map, file.owner), mapped, write, writeBy, chown, outsideAfter: chown === "ok" ? target! : file.owner };
}

/** A file the process creates: its owner on the host and as seen inside. */
export function created(map: Line[], creator = CREATOR) {
  const s = subject(map, creator);
  return { outside: s.kuid, inside: shown(map, s.kuid) };
}

export interface Preset {
  label: string;
  writer: Writer;
  lines: RawLine[];
}

const raw = (lines: number[][]): RawLine[] => lines.map((l) => l.map(String) as RawLine);

export const presets: Record<string, Preset> = {
  rootless: { label: "rootless: 0 1000 1, 1 100000 65536", writer: "root", lines: raw([[0, 1000, 1], [1, 100000, 65536]]) },
  unprivileged: { label: "unprivileged: 0 1000 1", writer: "self", lines: raw([[0, 1000, 1]]) },
  remap: { label: "remapped root: 0 100000 65536", writer: "root", lines: raw([[0, 100000, 65536]]) },
  hostroot: { label: "host root: 0 0 1", writer: "root", lines: raw([[0, 0, 1]]) },
};
