// A small shell on a disconnected client. Each command becomes the operations
// Coda's cache manager would log, and a session remembers which later command
// cancelled each record.

import { appendOp, emptyCml, type Cml, type Op, type OpName } from "./cml.ts";

export interface Name {
  dir: number;
  name: string;
  fid: number;
}

/** The cached files. 0 is the top folder. */
export const CACHED: Name[] = [
  { dir: 0, name: "notes.txt", fid: 1 },
  { dir: 0, name: "todo.txt", fid: 2 },
  { dir: 0, name: "old.txt", fid: 3 },
];
/** On the server, listed in the cached folder, but its contents were never fetched. */
export const NOT_CACHED = "budget.txt";
const FIRST_NEW = 10;

export const TRIP = ["write notes.txt", "write draft.txt", "mv draft.txt plan.txt", "mkdir tmp", "write tmp/scratch", "write notes.txt", "rm tmp/scratch", "rmdir tmp", "rm old.txt"];
export const COMMANDS = ["write", "cat", "mv", "ln", "rm", "mkdir", "rmdir", "chmod"];
export const LONGEST = 24;

export interface Rec {
  seq: number;
  op: OpName;
  what: string;
  fid: number;
  /** Position of the command that cancelled it. */
  goneAt?: number;
}

export interface Line {
  text: string;
  recs: Rec[];
  /** A deletion of something made on this trip, which is never written down. */
  unlogged?: { op: "remove" | "rmdir"; what: string };
  /** Why the shell refused the command. */
  error?: string;
  /** What to say of a command that logs nothing. */
  note?: string;
}

export interface Session {
  lines: Line[];
  cml: Cml;
  names: Name[];
  /** Records without cancelling. */
  full: number;
}

class Refused extends Error {}
const no = (why: string): never => {
  throw new Refused(why);
};

class Disk {
  names: Name[] = CACHED.map((n) => ({ ...n }));
  folders = new Set([0]);
  next = FIRST_NEW;
  links = (fid: number) => this.names.filter((n) => n.fid === fid).length;
  at = (dir: number, name: string) => this.names.find((n) => n.dir === dir && n.name === name);
  path(fid: number): string {
    const n = this.names.find((x) => x.fid === fid);
    return n ? (n.dir ? `${this.path(n.dir)}/` : "") + n.name : "";
  }
  label = (dir: number, name: string) => (dir ? `${this.path(dir)}/` : "") + name;
  /** The folder a path ends in, its last name, and what has that name now. */
  find(path: string): { dir: number; name: string; now?: Name } {
    const parts = path.split("/").filter((p) => p && p !== ".");
    if (!parts.length || parts.includes("..")) no("paths start at the top folder");
    const name = parts.pop()!;
    let dir = 0;
    for (const p of parts) {
      const f = this.at(dir, p);
      if (!f || !this.folders.has(f.fid)) no(`no folder ${p}`);
      dir = f!.fid;
    }
    if (dir === 0 && name === NOT_CACHED) no(`${NOT_CACHED} was not cached before the laptop disconnected`);
    if (!/^[\w.~-]{1,20}$/.test(name)) no("names have at most 20 letters, digits, . _ ~ -");
    return { dir, name, now: this.at(dir, name) };
  }
  file(path: string): Name {
    const { now } = this.find(path);
    if (!now) no(`no such file: ${path}`);
    if (this.folders.has(now!.fid)) no(`${path} is a folder`);
    return now!;
  }
  drop(n: Name): void {
    this.names = this.names.filter((x) => x !== n);
  }
}

/** Runs one command on the disk and returns the operations to log. Throws Refused. */
function run(disk: Disk, text: string): { ops: { op: Op; what: string }[]; note?: string } {
  const [cmd, ...args] = text.trim().split(/\s+/);
  const want = cmd === "mv" || cmd === "ln" ? 2 : 1;
  if (!COMMANDS.includes(cmd)) no(`the commands are ${COMMANDS.join(", ")}`);
  if (cmd === "chmod" && args.length === 2) args.shift();
  if (args.length !== want) no(want === 2 ? `${cmd} takes two names` : `${cmd} takes one name`);
  switch (cmd) {
    case "cat":
      disk.file(args[0]);
      return { ops: [], note: "reading is not logged" };
    case "write": {
      const { dir, name, now } = disk.find(args[0]);
      const what = disk.label(dir, name);
      if (now) {
        disk.file(args[0]);
        return { ops: [{ op: { op: "store", fid: now.fid }, what }] };
      }
      const fid = disk.next++;
      disk.names.push({ dir, name, fid });
      return { ops: [{ op: { op: "create", pfid: dir, name, fid }, what }, { op: { op: "store", fid }, what }] };
    }
    case "chmod": {
      const n = disk.file(args[0]);
      return { ops: [{ op: { op: "chmod", fid: n.fid }, what: disk.label(n.dir, n.name) }] };
    }
    case "mkdir": {
      const { dir, name, now } = disk.find(args[0]);
      if (now) no(`${args[0]} exists`);
      const fid = disk.next++;
      disk.names.push({ dir, name, fid });
      disk.folders.add(fid);
      return { ops: [{ op: { op: "mkdir", pfid: dir, name, fid }, what: disk.label(dir, name) }] };
    }
    case "rmdir": {
      const { dir, name, now } = disk.find(args[0]);
      if (!now) no(`no folder ${args[0]}`);
      if (!disk.folders.has(now!.fid)) no(`${args[0]} is a file`);
      if (disk.names.some((n) => n.dir === now!.fid)) no(`${args[0]} is not empty`);
      const what = disk.label(dir, name);
      disk.drop(now!);
      return { ops: [{ op: { op: "rmdir", pfid: dir, name, fid: now!.fid }, what }] };
    }
    case "rm": {
      const n = disk.file(args[0]);
      const op: Op = { op: "remove", pfid: n.dir, name: n.name, fid: n.fid, nlink: disk.links(n.fid) };
      const what = disk.label(n.dir, n.name);
      disk.drop(n);
      return { ops: [{ op, what }] };
    }
    case "ln": {
      const n = disk.file(args[0]);
      const { dir, name, now } = disk.find(args[1]);
      if (now) no(`${args[1]} exists`);
      if (dir !== n.dir) no("Coda links only within a folder");
      disk.names.push({ dir, name, fid: n.fid });
      return { ops: [{ op: { op: "link", pfid: dir, name, fid: n.fid }, what: disk.label(dir, name) }] };
    }
    default: {
      const from = disk.find(args[0]);
      if (!from.now) no(`no such file: ${args[0]}`);
      const n = from.now!;
      let to = disk.find(args[1]);
      if (to.now && to.now.fid !== n.fid && disk.folders.has(to.now.fid)) to = { dir: to.now.fid, name: n.name, now: disk.at(to.now.fid, n.name) };
      for (let d = to.dir; d; d = disk.names.find((x) => x.fid === d)!.dir) if (d === n.fid) no("a folder can’t be moved into itself");
      if (to.now?.fid === n.fid) no("both names are the same file");
      if (to.now && (disk.folders.has(to.now.fid) || disk.folders.has(n.fid))) no(`${args[1]} exists`);
      const op: Op = { op: "rename", spfid: n.dir, sname: n.name, tpfid: to.dir, tname: to.name, fid: n.fid };
      if (to.now) Object.assign(op, { tfid: to.now.fid, tdir: false, tnlink: disk.links(to.now.fid) });
      const what = `${disk.label(n.dir, n.name)} → ${disk.label(to.dir, to.name)}`;
      if (to.now) disk.drop(to.now);
      Object.assign(n, { dir: to.dir, name: to.name });
      return { ops: [{ op, what }] };
    }
  }
}

export function play(texts: string[]): Session {
  const disk = new Disk();
  let cml = emptyCml();
  let full = 0;
  const all = new Map<number, Rec>();
  const lines = texts.map((text, i): Line => {
    let did;
    try {
      did = run(disk, text);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      return { text, recs: [], error: e.message };
    }
    const line: Line = { text, recs: [], note: did.note };
    for (const { op, what } of did.ops) {
      full += op.op === "rename" && op.tfid !== undefined ? 2 : 1;
      const r = appendOp(cml, op);
      cml = r.cml;
      for (const a of r.appended) {
        const rec: Rec = { seq: a.seq, op: a.op, fid: a.fid, what: a.op === op.op ? what : what.split(" → ")[1] };
        all.set(a.seq, rec);
        line.recs.push(rec);
      }
      for (const c of r.cancelled) all.get(c.seq)!.goneAt = i;
      if (r.absorbed) line.unlogged = { op: op.op === "rmdir" ? "rmdir" : "remove", what: what.split(" → ").at(-1)! };
    }
    return line;
  });
  return { lines, cml, names: disk.names, full };
}

export const left = (s: Session): Rec[] => s.lines.flatMap((l) => l.recs.filter((r) => r.goneAt === undefined));
