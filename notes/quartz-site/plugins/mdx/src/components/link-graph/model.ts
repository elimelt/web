// A model of a Unix namespace of directory entries and inodes, free of the
// DOM: two volumes (the root file system, and a second one mounted on /mnt),
// link counts, open counts, and path resolution through symbolic links and
// mount points. Each command of the figure's prompt maps to the system calls
// a shell would make:
//
//   ln A B       link(2), which does not follow a final symlink in A
//   ln -s T B    symlink(2)
//   rm P         unlink(2)
//   mv A B       rename(2) (coreutils mv would copy across volumes instead)
//   mkdir P      mkdir(2)
//   echo T > P   open(O_WRONLY|O_CREAT|O_TRUNC), write, close
//   cat P        open(O_RDONLY), read, close
//   open P       open(O_RDONLY), keeping the descriptor
//   read N       pread(2) on descriptor N
//   close N      close(2)
//
// Error codes and their order follow Linux on tmpfs; the test replays
// command sequences recorded on two real tmpfs mounts (record.py beside the
// file systems note) and compares results, inode numbers (up to renaming),
// link counts and contents after every command.

export type Kind = "file" | "dir" | "symlink";

export interface Inode {
  key: string;
  vol: number;
  ino: number;
  kind: Kind;
  nlink: number;
  opens: number;
  data: string;
  target: string;
  entries: Map<string, string>;
  /** For a directory, its parent directory's key (a volume root: its own key). */
  parent: string;
}

export interface Result {
  ok: boolean;
  /** "ok", "fd N", "data:TEXT", or an errno name such as "ENOENT". */
  code: string;
  /** A line of terminal output, if any. */
  out: string;
  /** Inodes freed by this command. */
  freed: string[];
}

export const ERRORS: Record<string, string> = {
  ENOENT: "No such file or directory",
  EEXIST: "File exists",
  EXDEV: "Invalid cross-device link",
  EPERM: "Operation not permitted",
  EISDIR: "Is a directory",
  ENOTDIR: "Not a directory",
  ENOTEMPTY: "Directory not empty",
  EBUSY: "Device or resource busy",
  EINVAL: "Invalid argument",
  ELOOP: "Too many levels of symbolic links",
  EBADF: "Bad file descriptor",
};

class Err extends Error {
  constructor(public code: string) {
    super(code);
  }
}

interface Lookup {
  /** The directory that holds (or would hold) the last component. */
  parent: string;
  name: string;
  /** The entry's inode before crossing a mount (the covered directory), or null. */
  raw: string | null;
  /** The inode the path names, after crossing a mount, or null. */
  key: string | null;
}

export const MAX_SYMLINKS = 40;

export class FS {
  inodes = new Map<string, Inode>();
  private next = [2, 2];
  /** Covered directory key -> root key of the volume mounted on it. */
  mounts = new Map<string, string>();
  fds = new Map<number, string>();
  root: string;

  constructor() {
    this.root = this.alloc(0, "dir", "").key;
    const covered = this.mkdirIn(this.root, "mnt");
    const mroot = this.alloc(1, "dir", "");
    this.mounts.set(covered, mroot.key);
  }

  private alloc(vol: number, kind: Kind, parent: string): Inode {
    const ino = this.next[vol]++;
    const key = `${vol}:${ino}`;
    const node: Inode = { key, vol, ino, kind, nlink: kind === "dir" ? 2 : 1, opens: 0, data: "", target: "", entries: new Map(), parent: parent || key };
    this.inodes.set(key, node);
    return node;
  }

  private mkdirIn(dir: string, name: string): string {
    const d = this.alloc(this.n(dir).vol, "dir", dir);
    this.n(dir).entries.set(name, d.key);
    this.n(dir).nlink++;
    return d.key;
  }

  n(key: string): Inode {
    return this.inodes.get(key)!;
  }

  private mounted(key: string): string {
    return this.mounts.get(key) ?? key;
  }

  /** The covered directory a volume root is mounted on, if any. */
  private coveredBy(root: string): string | null {
    for (const [c, r] of this.mounts) if (r === root) return c;
    return null;
  }

  private up(key: string): string {
    let k = key;
    // From a mounted root, ".." leaves through the mount point.
    for (let c = this.coveredBy(k); c; c = this.coveredBy(k)) k = c;
    return this.n(k).parent;
  }

  resolve(path: string, follow: boolean): Lookup {
    if (path === "") throw new Err("ENOENT");
    let comps = path.split("/").filter((c) => c !== "");
    let cur = this.root;
    let links = 0;
    if (!comps.length) return { parent: cur, name: ".", raw: cur, key: cur };
    // A trailing slash makes the last component follow symlinks.
    if (path.endsWith("/")) follow = true;
    while (comps.length) {
      const name = comps.shift()!;
      const last = comps.length === 0;
      if (this.n(cur).kind !== "dir") throw new Err("ENOTDIR");
      if (name === "." || name === "..") {
        if (name === "..") cur = this.up(cur);
        if (last) return { parent: cur, name, raw: cur, key: cur };
        continue;
      }
      const raw = this.n(cur).entries.get(name) ?? null;
      if (raw === null) {
        if (last) return { parent: cur, name, raw: null, key: null };
        throw new Err("ENOENT");
      }
      const child = this.mounted(raw);
      const node = this.n(child);
      if (node.kind === "symlink" && (!last || follow)) {
        if (++links > MAX_SYMLINKS) throw new Err("ELOOP");
        if (node.target === "") throw new Err("ENOENT");
        const rest = node.target.split("/").filter((c) => c !== "");
        if (node.target.startsWith("/")) cur = this.root;
        if (!rest.length && !comps.length) return { parent: cur, name: ".", raw: cur, key: cur };
        comps = [...rest, ...comps];
        continue;
      }
      if (last) return { parent: cur, name, raw, key: child };
      cur = child;
    }
    throw new Err("ENOENT");
  }

  private release(key: string, freed: string[]) {
    const node = this.inodes.get(key);
    if (node && node.nlink <= 0 && node.opens <= 0) {
      this.inodes.delete(key);
      freed.push(key);
    }
  }

  private dropLink(dir: string, name: string, freed: string[]) {
    const key = this.n(dir).entries.get(name)!;
    const node = this.n(key);
    this.n(dir).entries.delete(name);
    node.nlink--;
    if (node.kind === "dir") {
      node.nlink--;
      this.n(dir).nlink--;
    }
    this.release(key, freed);
  }

  /** d_ancestor: the child of `a` on the path from `a` down to `b`, or null. */
  private childOnPath(a: string, b: string): string | null {
    let k = b;
    while (this.n(k).parent !== k) {
      const p = this.n(k).parent;
      if (p === a) return k;
      k = p;
    }
    return null;
  }

  private create(parent: string, name: string, kind: Kind): Inode {
    const node = this.alloc(this.n(parent).vol, kind, parent);
    this.n(parent).entries.set(name, node.key);
    if (kind === "dir") this.n(parent).nlink++;
    return node;
  }

  link(a: string, b: string): void {
    const o = this.resolve(a, false);
    if (o.key === null) throw new Err("ENOENT");
    const t = this.resolve(b, false);
    if (t.key !== null) throw new Err("EEXIST");
    if (this.n(o.key).vol !== this.n(t.parent).vol) throw new Err("EXDEV");
    if (this.n(o.key).kind === "dir") throw new Err("EPERM");
    this.n(t.parent).entries.set(t.name, o.key);
    this.n(o.key).nlink++;
  }

  symlink(target: string, b: string): void {
    const t = this.resolve(b, false);
    if (t.key !== null) throw new Err("EEXIST");
    if (target === "") throw new Err("ENOENT");
    this.create(t.parent, t.name, "symlink").target = target;
  }

  unlink(p: string, freed: string[]): void {
    const r = this.resolve(p, false);
    if (r.name === "." || r.name === "..") throw new Err("EISDIR");
    if (r.key === null) throw new Err("ENOENT");
    if (this.n(r.raw!).kind === "dir") throw new Err("EISDIR");
    this.dropLink(r.parent, r.name, freed);
  }

  rename(a: string, b: string, freed: string[]): void {
    const o = this.resolve(a, false);
    const t = this.resolve(b, false);
    if (this.n(o.parent).vol !== this.n(t.parent).vol) throw new Err("EXDEV");
    if (o.name === "." || o.name === ".." || t.name === "." || t.name === "..") throw new Err("EBUSY");
    if (o.raw === null) throw new Err("ENOENT");
    const src = o.raw;
    const dst = t.raw;
    if (o.parent !== t.parent) {
      const trap = this.childOnPath(o.parent, t.parent) ?? this.childOnPath(t.parent, o.parent);
      if (trap !== null && this.childOnPath(o.parent, t.parent) === trap && src === trap) throw new Err("EINVAL");
      if (trap !== null && this.childOnPath(t.parent, o.parent) === trap && dst === trap) throw new Err("ENOTEMPTY");
    }
    if (src === dst) return;
    const isDir = this.n(src).kind === "dir";
    if (dst !== null) {
      if (isDir && this.n(dst).kind !== "dir") throw new Err("ENOTDIR");
      if (!isDir && this.n(dst).kind === "dir") throw new Err("EISDIR");
    }
    if (this.mounts.has(src) || (dst !== null && this.mounts.has(dst))) throw new Err("EBUSY");
    if (dst !== null && this.n(dst).kind === "dir" && this.n(dst).entries.size) throw new Err("ENOTEMPTY");
    if (dst !== null) this.dropLink(t.parent, t.name, freed);
    this.n(o.parent).entries.delete(o.name);
    this.n(t.parent).entries.set(t.name, src);
    if (isDir && o.parent !== t.parent) {
      this.n(o.parent).nlink--;
      this.n(t.parent).nlink++;
      this.n(src).parent = t.parent;
    } else if (isDir && dst !== null) {
      // Replacing a directory in the same parent: dropLink removed one subdirectory already.
      this.n(t.parent).nlink++;
      this.n(o.parent).nlink--;
    }
  }

  mkdir(p: string): void {
    const r = this.resolve(p, false);
    if (r.key !== null) throw new Err("EEXIST");
    this.create(r.parent, r.name, "dir");
  }

  private openKey(p: string, create: boolean): string {
    const r = this.resolve(p, true);
    if (r.key !== null) return r.key;
    if (!create) throw new Err("ENOENT");
    return this.create(r.parent, r.name, "file").key;
  }

  write(p: string, text: string): void {
    const r = this.resolve(p, true);
    if (r.key !== null && this.n(r.key).kind === "dir") throw new Err("EISDIR");
    const key = this.openKey(p, true);
    this.n(key).data = text;
  }

  open(p: string): number {
    const key = this.openKey(p, false);
    let fd = 3;
    while (this.fds.has(fd)) fd++;
    this.fds.set(fd, key);
    this.n(key).opens++;
    return fd;
  }

  close(fd: number, freed: string[]): void {
    const key = this.fds.get(fd);
    if (key === undefined) throw new Err("EBADF");
    this.fds.delete(fd);
    this.n(key).opens--;
    this.release(key, freed);
  }

  cat(p: string): string {
    const key = this.openKey(p, false);
    if (this.n(key).kind === "dir") throw new Err("EISDIR");
    return this.n(key).data;
  }

  read(fd: number): string {
    const key = this.fds.get(fd);
    if (key === undefined) throw new Err("EBADF");
    if (this.n(key).kind === "dir") throw new Err("EISDIR");
    return this.n(key).data;
  }

  /** Runs one command line. */
  run(line: string): Result {
    const words = line.trim().split(/\s+/).filter(Boolean);
    const freed: string[] = [];
    const done = (code: string, out = ""): Result => ({ ok: !/^E[A-Z]+$/.test(code), code, out, freed });
    const cmd = words[0] ?? "";
    try {
      if (cmd === "ln" && words[1] === "-s" && words.length === 4) {
        this.symlink(words[2], words[3]);
        return done("ok");
      }
      if (cmd === "ln" && words.length === 3) {
        this.link(words[1], words[2]);
        return done("ok");
      }
      if (cmd === "rm" && words.length === 2) {
        this.unlink(words[1], freed);
        return done("ok");
      }
      if (cmd === "mv" && words.length === 3) {
        this.rename(words[1], words[2], freed);
        return done("ok");
      }
      if (cmd === "mkdir" && words.length === 2) {
        this.mkdir(words[1]);
        return done("ok");
      }
      if (cmd === "echo" && words.length >= 3 && words[words.length - 2] === ">") {
        this.write(words[words.length - 1], words.slice(1, -2).join(" ") + "\n");
        return done("ok");
      }
      if (cmd === "cat" && words.length === 2) {
        const d = this.cat(words[1]);
        return done(`data:${d}`, d.replace(/\n$/, ""));
      }
      if (cmd === "open" && words.length === 2) {
        const fd = this.open(words[1]);
        return done(`fd ${fd}`, `fd ${fd}`);
      }
      if ((cmd === "close" || cmd === "read") && words.length === 2 && /^\d+$/.test(words[1])) {
        if (cmd === "close") {
          this.close(Number(words[1]), freed);
          return done("ok");
        }
        const d = this.read(Number(words[1]));
        return done(`data:${d}`, d.replace(/\n$/, ""));
      }
    } catch (e) {
      if (e instanceof Err) return done(e.code, `${cmd}: ${ERRORS[e.code] ?? e.code} (${e.code})`);
      throw e;
    }
    return { ok: false, code: "usage", out: `usage: ln [-s] A B, rm P, mv A B, mkdir P, echo TEXT > P, cat P, open P, read FD, close FD`, freed };
  }

  /** Every name reachable from the root without following symlinks, with what it names. */
  names(): Array<{ path: string; depth: number; name: string; dir: string; raw: string; key: string }> {
    const out: Array<{ path: string; depth: number; name: string; dir: string; raw: string; key: string }> = [];
    const walk = (dir: string, prefix: string, depth: number) => {
      const entries = [...this.n(dir).entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      for (const [name, raw] of entries) {
        const key = this.mounted(raw);
        const path = `${prefix}/${name}`;
        out.push({ path, depth, name, dir, raw, key });
        if (this.n(key).kind === "dir") walk(key, path, depth + 1);
      }
    };
    walk(this.root, "", 0);
    return out;
  }

  /** Where a symlink inode's target resolves, or null if it dangles (or loops). */
  symlinkResolves(key: string): string | null {
    try {
      return this.resolve(this.n(key).target, true).key;
    } catch {
      return null;
    }
  }

  /** Live inodes, by volume then number, without directories covered by a mount. */
  table(): Inode[] {
    const covered = new Set(this.mounts.keys());
    return [...this.inodes.values()].filter((n) => !covered.has(n.key)).sort((a, b) => a.vol - b.vol || a.ino - b.ino);
  }
}

/** The figure's starting namespace: /notes.txt, and /mnt/report.txt on the second volume. */
export function initialFS(): FS {
  const fs = new FS();
  fs.run("echo hello > /notes.txt");
  fs.run("echo draft > /mnt/report.txt");
  return fs;
}
