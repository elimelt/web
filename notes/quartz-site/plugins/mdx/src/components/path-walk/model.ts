// Pathname resolution over a directory tree recorded on a Linux 6.18 guest.
//
// The tree (inode numbers, link counts, modes, symlink targets and the mount
// on /mnt) comes from build_tree.py beside the note, which also asked the
// kernel to resolve ten named paths and 1,395 random ones, as root and as
// uid 65534, inside a chroot of the tree. walk() follows the order of
// link_path_walk() in fs/namei.c: before each component, search (execute)
// permission on the current directory; "." stays; ".." stops at the process
// root and climbs out of a mounted root to the directory it covers; a name is
// looked up and, if something is mounted on it, replaced by the mounted root;
// a symbolic link pushes its target in front of the remaining components,
// from the root if the target is absolute, and counts towards the limit of 40
// links per lookup (MAXSYMLINKS); every component except the last must be a
// directory. The final component is followed if it is a link, as open()
// without O_NOFOLLOW does, and a trailing slash requires a directory.

import { ENTRIES, KERNEL } from "./snapshot";

export const MAXSYMLINKS = 40;

export type Kind = "d" | "f" | "l";

export interface Node {
  /** The name the kernel reports for this dentry (readlink of /proc/self/fd). */
  path: string;
  name: string;
  ino: number;
  dev: "A" | "B";
  kind: Kind;
  mode: number;
  nlink: number;
  target?: string;
  parent: Node | null;
  children: Map<string, Node>;
  /** On the mountpoint: the root of the file system mounted on it. */
  mounted?: Node;
  /** On a mounted root: the directory it covers. */
  covers?: Node;
}

export interface Tree {
  root: Node;
  /** Every dentry in listing order, the covered mountpoint and the mounted root both included. */
  rows: Node[];
}

export function buildTree(): Tree {
  const byPath = new Map<string, Node>();
  const sorted = [...ENTRIES].sort((x, y) => (x[0] === "/" ? -1 : y[0] === "/" ? 1 : x[0] < y[0] ? -1 : 1));
  for (const [path, ino, dev, kind, mode, nlink, target, covered] of sorted) {
    const name = path === "/" ? "/" : path.slice(path.lastIndexOf("/") + 1);
    const parentPath = path === "/" ? null : path.slice(0, path.lastIndexOf("/")) || "/";
    const parent = parentPath === null ? null : byPath.get(parentPath)!;
    const node: Node = { path, name, ino, dev, kind, mode, nlink, target: target || undefined, parent, children: new Map() };
    if (covered) {
      // The snapshot's /mnt is the mounted root; the directory it hides on
      // the parent file system has the same name and its own inode.
      const under: Node = { path, name, ino: covered, dev: parent!.dev, kind: "d", mode, nlink: 2, parent, children: new Map(), mounted: node };
      node.covers = under;
      node.parent = null;
      parent!.children.set(name, under);
    } else if (parent) {
      parent.children.set(name, node);
    }
    byPath.set(path, node);
  }
  return { root: byPath.get("/")!, rows: order(byPath.get("/")!) };
}

/** Depth-first listing in byte order of names; a mountpoint is followed by the mounted root and its contents. */
function order(root: Node): Node[] {
  const out: Node[] = [];
  const visit = (n: Node) => {
    out.push(n);
    if (n.mounted) visit(n.mounted);
    else for (const k of [...n.children.keys()].sort()) visit(n.children.get(k)!);
  };
  visit(root);
  return out;
}

export type User = "root" | "nobody";
export type Errno = "ENOENT" | "ENOTDIR" | "ELOOP" | "EACCES";

export type StepKind = "start" | "perm" | "dot" | "dotdot" | "lookup" | "mount" | "link" | "done";

export interface Step {
  kind: StepKind;
  /** The component being handled, if any. */
  comp?: string;
  /** The current directory (or final node) after the step. */
  at: Node;
  /** The node the step looked up or followed, when it differs from at. */
  hit?: Node;
  /** Remaining components after the step, joined with "/", with the original trailing slash if any. */
  rest: string;
  links: number;
  error?: Errno;
  /** For ".." steps: the mountpoint passed on the way up, if any. */
  via?: Node;
}

export interface Walk {
  path: string;
  user: User;
  steps: Step[];
  result: { node: Node } | { error: Errno };
}

const isDir = (n: Node) => n.kind === "d";

/** Search permission on a directory: root always; uid 65534 owns nothing here, so the "other" execute bit decides. */
export function maySearch(dir: Node, user: User): boolean {
  return user === "root" || (dir.mode & 0o001) !== 0;
}

const split = (s: string) => s.split("/").filter((c) => c.length > 0);

export function walk(tree: Tree, path: string, user: User): Walk {
  const steps: Step[] = [];
  const done = (r: Walk["result"]): Walk => ({ path, user, steps, result: r });
  let cur = tree.root;
  let links = 0;
  if (path.length === 0) {
    steps.push({ kind: "start", at: cur, rest: "", links, error: "ENOENT" });
    return done({ error: "ENOENT" });
  }
  const mustDir = path.endsWith("/");
  let queue = split(path);
  // The remaining path keeps the trailing slash: it belongs to the original
  // last component, which stays at the end of the queue.
  const restOf = (q: string[]) => q.join("/") + (mustDir && q.length > 0 ? "/" : "");
  steps.push({ kind: "start", at: cur, rest: restOf(queue), links });
  // A failed permission check or lookup leaves its component unresolved, so it stays in the remaining path.
  const fail = (s: Omit<Step, "error" | "rest" | "links">, e: Errno): Walk => {
    const rest = s.kind === "link" ? queue : [s.comp!, ...queue];
    steps.push({ ...s, rest: restOf(rest), links, error: e });
    return done({ error: e });
  };
  while (queue.length > 0) {
    const comp = queue.shift()!;
    const last = queue.length === 0;
    if (!maySearch(cur, user)) return fail({ kind: "perm", comp, at: cur }, "EACCES");
    if (comp === ".") {
      steps.push({ kind: "dot", comp, at: cur, rest: restOf(queue), links });
    } else if (comp === "..") {
      let via: Node | undefined;
      if (cur !== tree.root) {
        if (cur.covers) {
          via = cur.covers;
          cur = cur.covers;
        }
        cur = cur.parent ?? cur;
      }
      steps.push({ kind: "dotdot", comp, at: cur, via, rest: restOf(queue), links });
    } else {
      const child = cur.children.get(comp);
      if (!child) return fail({ kind: "lookup", comp, at: cur }, "ENOENT");
      if (child.mounted) {
        steps.push({ kind: "lookup", comp, at: cur, hit: child, rest: restOf(queue), links });
        steps.push({ kind: "mount", comp, at: child.mounted, hit: child.mounted, rest: restOf(queue), links });
        cur = child.mounted;
      } else if (child.kind === "l") {
        steps.push({ kind: "lookup", comp, at: cur, hit: child, rest: restOf(queue), links });
        if (links >= MAXSYMLINKS) return fail({ kind: "link", comp, at: cur, hit: child }, "ELOOP");
        links += 1;
        const t = child.target ?? "";
        if (t.length === 0) return fail({ kind: "link", comp, at: cur, hit: child }, "ENOENT");
        queue = split(t).concat(queue);
        if (t.startsWith("/")) cur = tree.root;
        steps.push({ kind: "link", comp, at: cur, hit: child, rest: restOf(queue), links });
        continue;
      } else {
        cur = child;
        steps.push({ kind: "lookup", comp, at: cur, hit: child, rest: restOf(queue), links });
      }
    }
    if (!last && !isDir(cur)) {
      const s = steps[steps.length - 1];
      s.error = "ENOTDIR";
      return done({ error: "ENOTDIR" });
    }
  }
  if (mustDir && !isDir(cur)) {
    steps[steps.length - 1].error = "ENOTDIR";
    return done({ error: "ENOTDIR" });
  }
  steps.push({ kind: "done", at: cur, rest: "", links });
  return done({ node: cur });
}

/** The kernel's answer in the snapshot's form: [path, ino] or an errno name. */
export function outcome(w: Walk): [string, number] | string {
  return "node" in w.result ? [w.result.node.path, w.result.node.ino] : w.result.error;
}

export interface Preset {
  key: string;
  path: string;
  label: string;
  user: User;
}

export const PRESETS: Preset[] = [
  { key: "dotdot", path: "/a/b/../c/g.txt", label: "dot-dot and a hard link", user: "root" },
  { key: "physical", path: "/x/../c/g.txt", label: "dot-dot after a symlink", user: "root" },
  { key: "absolute", path: "/a/abs/g.txt", label: "absolute symlink", user: "root" },
  { key: "mount", path: "/mnt/back/b/f.txt", label: "into a mount and out", user: "root" },
  { key: "loop", path: "/loop1", label: "symlink loop", user: "root" },
  { key: "dangling", path: "/a/gone", label: "dangling symlink", user: "root" },
  { key: "notdir", path: "/a/b/f.txt/", label: "trailing slash on a file", user: "root" },
  { key: "perm", path: "/nosearch/n.txt", label: "read but no search bit", user: "nobody" },
  { key: "blind", path: "/noread/r.txt", label: "search but no read bit", user: "nobody" },
];

export function presetKey(v: unknown): string {
  return PRESETS.some((p) => p.key === v) ? (v as string) : PRESETS[0].key;
}

/** The kernel's recorded answer for a path, if the snapshot has one. */
export function kernelResult(path: string, user: User): [string, number] | string | undefined {
  const row = KERNEL.find((r) => r[0] === path);
  return row ? row[user === "root" ? 1 : 2] : undefined;
}

export function modeString(n: Node): string {
  const t = n.kind === "d" ? "d" : n.kind === "l" ? "l" : "-";
  let s = "";
  for (let shift = 6; shift >= 0; shift -= 3) {
    const b = (n.mode >> shift) & 7;
    s += (b & 4 ? "r" : "-") + (b & 2 ? "w" : "-") + (b & 1 ? "x" : "-");
  }
  return t + s;
}
