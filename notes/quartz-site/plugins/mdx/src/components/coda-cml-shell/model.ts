// Coda's client modify log (CML) driven from a small shell, and
// reintegration against a server another client changed, free of the DOM.
//
// appendOp follows the emulation routines of Venus, the Coda cache manager
// (coda-src/venus/vol_cml.cc: LogStore, LogUtimes, LogChown, LogChmod,
// LogRemove, LogRmdir, LogRename and the side effects of cmlent::cancel).
// The tests replay recorded system-call traces through it and compare the
// surviving log with a separate Python port of the same file (cml.py), and
// compare whole shell sessions with shell_ref.py in the note's experiments.
//
// The shell turns commands such as `write doc/notes.txt` into the operations
// Venus logs, against a namespace that starts from a small hoarded tree.
// Reintegration validates each surviving record against the server, as in
// Kistler and Satyanarayanan (1992), section 4.5: a file record conflicts if
// the server's copy changed since it was cached; for directories only a name
// collision, an update to an object the other side removed, or attribute
// changes on both sides do.

export type AttrKind = "store" | "utimes" | "chown" | "chmod";
export type Op =
  | { op: AttrKind; fid: number }
  | { op: "create" | "mkdir" | "symlink" | "link"; pfid: number; name: string; fid: number }
  | { op: "remove"; pfid: number; name: string; fid: number; nlink: number }
  | { op: "rmdir"; pfid: number; name: string; fid: number }
  | {
      op: "rename";
      spfid: number;
      sname: string;
      tpfid: number;
      tname: string;
      fid: number;
      tfid?: number;
      tdir?: boolean;
      tnlink?: number;
    };

export type OpName = Op["op"];

export interface Rec {
  seq: number;
  op: OpName;
  fid: number;
  pfid?: number;
  name?: string;
  spfid?: number;
  tpfid?: number;
  sname?: string;
  tname?: string;
}

/** The fids a record mentions, as cml_iterator matches them. */
export function mentions(r: Rec): number[] {
  switch (r.op) {
    case "store":
    case "utimes":
    case "chown":
    case "chmod":
      return [r.fid];
    case "rename":
      return [r.spfid!, r.tpfid!, r.fid];
    default:
      return [r.pfid!, r.fid];
  }
}

export interface Cml {
  recs: Rec[]; // surviving records, oldest first
  next: number; // sequence number of the next record
  cancelled: number; // logged records later cancelled, so appended - in log = cancelled
  unlogged: number; // removes and rmdirs that cancelled themselves and were never appended
}

export const emptyCml = (): Cml => ({ recs: [], next: 0, cancelled: 0, unlogged: 0 });

export interface AppendResult {
  cml: Cml;
  appended: Rec[]; // records added (a rename over an existing name adds two)
  cancelled: Rec[]; // records removed, including any added by this call
  absorbed: number; // removes/rmdirs that cancelled themselves and were never added
  /** Cancellations made by cmlent::cancel's side rule: with `cause` gone, `later` overrides `earlier`. */
  knock: { cause: Rec; later: Rec; earlier: Rec }[];
}

/** A mutable working copy used while one operation is logged. */
class Work {
  recs: Rec[];
  next: number;
  gone: Rec[] = [];
  added: Rec[] = [];
  knock: { cause: Rec; later: Rec; earlier: Rec }[] = [];
  absorbed = 0;
  constructor(c: Cml) {
    this.recs = c.recs.slice();
    this.next = c.next;
  }
  /** Records mentioning fid, newest first. */
  newest(fid: number): Rec[] {
    const out: Rec[] = [];
    for (let i = this.recs.length - 1; i >= 0; i--) if (mentions(this.recs[i]).includes(fid)) out.push(this.recs[i]);
    return out;
  }
  oldestFirst(fid: number): Rec | undefined {
    return this.recs.find((r) => mentions(r).includes(fid));
  }
  add(r: Omit<Rec, "seq">): void {
    const rec = { ...r, seq: this.next++ } as Rec;
    this.recs.push(rec);
    this.added.push(rec);
  }
  /** cmlent::cancel, including the two cases where it cancels an older record. */
  drop(r: Rec): void {
    const at = this.recs.indexOf(r);
    if (at < 0) return;
    if (r.op === "store" || r.op === "chown") {
      // store: a chmod after it and one before it -> the earlier chmod goes.
      // chown: a store after it and one before it -> the earlier store goes.
      const other: OpName = r.op === "store" ? "chmod" : "store";
      const same = this.recs.filter((x) => x.op === other && x.fid === r.fid);
      const later = same.find((x) => this.recs.indexOf(x) > at);
      const earlier = same.filter((x) => this.recs.indexOf(x) < at).pop();
      if (later && earlier) {
        this.knock.push({ cause: r, later, earlier });
        this.drop(earlier);
      }
    }
    this.recs.splice(this.recs.indexOf(r), 1);
    this.gone.push(r);
  }
  /** Repeatedly scan newest-first and cancel the first record chosen. */
  sweep(fid: number, choose: (r: Rec, seen: Set<OpName>) => boolean): void {
    for (;;) {
      const seen = new Set<OpName>();
      const victim = this.newest(fid).find((r) => {
        const pick = choose(r, seen);
        seen.add(r.op);
        return pick;
      });
      if (!victim) return;
      this.drop(victim);
    }
  }
}

const ATTRS: OpName[] = ["store", "utimes", "chown", "chmod"];
const NAMING: OpName[] = ["create", "remove", "link", "rename", "symlink"];

function logRemove(w: Work, pfid: number, name: string, fid: number, nlink: number, opts: boolean): void {
  if (opts && nlink === 1) {
    const first = w.oldestFirst(fid);
    const created = !!first && (first.op === "create" || first.op === "symlink");
    w.sweep(fid, (r) => ATTRS.includes(r.op) || (created && NAMING.includes(r.op)));
    if (created) {
      w.absorbed++;
      return;
    }
  }
  w.add({ op: "remove", pfid, name, fid });
}

function logRmdir(w: Work, pfid: number, name: string, fid: number, opts: boolean): void {
  if (opts) {
    const first = w.oldestFirst(fid);
    const created = first?.op === "mkdir";
    const dependent =
      created &&
      w.newest(fid).some(
        (r) =>
          ["create", "remove", "link", "rmdir", "symlink"].includes(r.op) ||
          (r.op === "rename" && r.fid !== fid) ||
          (r.op === "mkdir" && r.pfid === fid),
      );
    const whole = created && !dependent;
    w.sweep(fid, (r) => ["utimes", "chown", "chmod"].includes(r.op) || (whole && r.op !== "store"));
    if (whole) {
      w.absorbed++;
      return;
    }
  }
  w.add({ op: "rmdir", pfid, name, fid });
}

/** Log one operation, applying Venus's optimizations when opts is true. */
export function appendOp(c: Cml, op: Op, opts = true): AppendResult {
  const w = new Work(c);
  switch (op.op) {
    case "store":
      if (opts) w.sweep(op.fid, (r, seen) => (r.op === "store" && !seen.has("chown")) || r.op === "utimes");
      w.add({ op: "store", fid: op.fid });
      break;
    case "utimes":
    case "chown":
      if (opts) w.sweep(op.fid, (r) => r.op === op.op);
      w.add({ op: op.op, fid: op.fid });
      break;
    case "chmod":
      if (opts) w.sweep(op.fid, (r, seen) => r.op === "chmod" && !seen.has("store"));
      w.add({ op: "chmod", fid: op.fid });
      break;
    case "create":
    case "mkdir":
    case "symlink":
    case "link":
      w.add({ op: op.op, pfid: op.pfid, name: op.name, fid: op.fid });
      break;
    case "remove":
      logRemove(w, op.pfid, op.name, op.fid, op.nlink, opts);
      break;
    case "rmdir":
      logRmdir(w, op.pfid, op.name, op.fid, opts);
      break;
    case "rename":
      if (op.tfid !== undefined) {
        if (op.tdir) logRmdir(w, op.tpfid, op.tname, op.tfid, opts);
        else logRemove(w, op.tpfid, op.tname, op.tfid, op.tnlink ?? 1, opts);
      }
      w.add({ op: "rename", spfid: op.spfid, sname: op.sname, tpfid: op.tpfid, tname: op.tname, fid: op.fid });
      break;
  }
  const cancelled = w.gone;
  return {
    cml: { recs: w.recs, next: w.next, cancelled: c.cancelled + cancelled.length, unlogged: c.unlogged + w.absorbed },
    appended: w.added,
    cancelled,
    absorbed: w.absorbed,
    knock: w.knock,
  };
}

/** Replay a whole operation list; returns the surviving log and totals. */
export function replay(ops: Op[], opts = true): { cml: Cml; appended: number } {
  let c = emptyCml();
  let appended = 0;
  for (const op of ops) {
    const r = appendOp(c, op, opts);
    appended += r.appended.length;
    c = r.cml;
  }
  return { cml: c, appended };
}

// ---------------------------------------------------------------------------
// The client's namespace and the shell.

export interface Entry {
  dir: number;
  name: string;
  fid: number;
}

export interface Ns {
  entries: Entry[];
  kind: Map<number, "f" | "d">;
  nlink: Map<number, number>;
  next: number;
}

/** What client A has cached when it disconnects: fid 0 is the volume root. */
export const HOARD: { dir: number; name: string; fid: number; kind: "f" | "d" }[] = [
  { dir: 0, name: "doc", fid: 1, kind: "d" },
  { dir: 1, name: "notes.txt", fid: 2, kind: "f" },
  { dir: 1, name: "todo.txt", fid: 3, kind: "f" },
  { dir: 0, name: "src", fid: 4, kind: "d" },
  { dir: 4, name: "main.c", fid: 5, kind: "f" },
];
export const HOARDED = new Set(HOARD.map((h) => h.fid));
/** Fids of objects created while disconnected start here. */
export const FIRST_NEW = 10;
export const MAX_COMMANDS = 40;

export function hoardNs(): Ns {
  const kind = new Map<number, "f" | "d">([[0, "d"]]);
  const nlink = new Map<number, number>();
  for (const h of HOARD) {
    kind.set(h.fid, h.kind);
    if (h.kind === "f") nlink.set(h.fid, 1);
  }
  return { entries: HOARD.map(({ dir, name, fid }) => ({ dir, name, fid })), kind, nlink, next: FIRST_NEW };
}

const cloneNs = (ns: Ns): Ns => ({ entries: ns.entries.map((e) => ({ ...e })), kind: new Map(ns.kind), nlink: new Map(ns.nlink), next: ns.next });

/** A path such as "doc/notes.txt" for an entry's fid (its first name if it has several links). */
export function pathOf(ns: Ns, fid: number): string {
  if (fid === 0) return "/";
  const parts: string[] = [];
  let cur = fid;
  for (let guard = 0; cur !== 0 && guard < 64; guard++) {
    const e = ns.entries.find((x) => x.fid === cur);
    if (!e) return `fid ${fid}`;
    parts.unshift(e.name);
    cur = e.dir;
  }
  return parts.join("/") + (ns.kind.get(fid) === "d" ? "/" : "");
}

const lookup = (ns: Ns, dir: number, name: string): number | undefined => ns.entries.find((e) => e.dir === dir && e.name === name)?.fid;

/** Resolves "a/b/c" from the root: the parent directory, the last name and its fid if it exists. */
function resolve(ns: Ns, path: string): { dir: number; name: string; fid?: number } | string {
  const parts = path.split("/").filter((p) => p !== "" && p !== ".");
  if (!parts.length) return "that names the volume root";
  if (parts.some((p) => p === "..")) return "paths are written from the volume root, without ..";
  let dir = 0;
  for (const p of parts.slice(0, -1)) {
    const f = lookup(ns, dir, p);
    if (f === undefined) return `no directory ${p}/ in ${pathOf(ns, dir)}`;
    if (ns.kind.get(f) !== "d") return `${p} is a file, not a directory`;
    dir = f;
  }
  const name = parts[parts.length - 1];
  if (!/^[A-Za-z0-9._~-]{1,24}$/.test(name)) return `names use letters, digits and . _ ~ - (at most 24)`;
  return { dir, name, fid: lookup(ns, dir, name) };
}

export const COMMANDS = ["write", "touch", "chmod", "chown", "mkdir", "mv", "ln", "rm", "rmdir"] as const;

export type Parsed = { ok: true; ops: Op[]; ns: Ns } | { ok: false; why: string };

/**
 * Parses one shell command against the namespace and returns the operations
 * Venus logs for it. `write P` opens P for writing and closes it (a store,
 * after a create if P is new); `touch P` sets the times of an existing file
 * (utimes) or creates an empty one (create and store).
 */
export function parse(input: string, before: Ns): Parsed {
  const words = input.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { ok: false, why: "Type a command." };
  const [cmd, ...args] = words;
  const ns = cloneNs(before);
  const need = (n: number, usage: string): string | null => (args.length === n ? null : `usage: ${usage}`);
  const fail = (why: string): Parsed => ({ ok: false, why });
  const fresh = (kind: "f" | "d"): number => {
    const fid = ns.next++;
    ns.kind.set(fid, kind);
    if (kind === "f") ns.nlink.set(fid, 1);
    return fid;
  };
  const unlinkEntry = (dir: number, name: string) => {
    ns.entries = ns.entries.filter((e) => !(e.dir === dir && e.name === name));
  };
  const file = (path: string): { dir: number; name: string; fid: number } | string => {
    const r = resolve(ns, path);
    if (typeof r === "string") return r;
    if (r.fid === undefined) return `${path}: no such file`;
    return r as { dir: number; name: string; fid: number };
  };
  switch (cmd) {
    case "write":
    case "touch": {
      const bad = need(1, `${cmd} PATH`);
      if (bad) return fail(bad);
      const r = resolve(ns, args[0]);
      if (typeof r === "string") return fail(r);
      if (r.fid !== undefined) {
        if (ns.kind.get(r.fid) === "d") return fail(`${args[0]} is a directory`);
        return { ok: true, ns, ops: [cmd === "write" ? { op: "store", fid: r.fid } : { op: "utimes", fid: r.fid }] };
      }
      const fid = fresh("f");
      ns.entries.push({ dir: r.dir, name: r.name, fid });
      return { ok: true, ns, ops: [{ op: "create", pfid: r.dir, name: r.name, fid }, { op: "store", fid }] };
    }
    case "chmod":
    case "chown": {
      // The mode or owner is optional and not modelled: Venus logs the same record.
      if (args.length !== 1 && args.length !== 2) return fail(`usage: ${cmd} ${cmd === "chmod" ? "MODE" : "USER"} PATH`);
      const r = file(args[args.length - 1]);
      if (typeof r === "string") return fail(r);
      return { ok: true, ns, ops: [{ op: cmd, fid: r.fid }] };
    }
    case "mkdir": {
      const bad = need(1, "mkdir PATH");
      if (bad) return fail(bad);
      const r = resolve(ns, args[0]);
      if (typeof r === "string") return fail(r);
      if (r.fid !== undefined) return fail(`${args[0]} already exists`);
      const fid = fresh("d");
      ns.entries.push({ dir: r.dir, name: r.name, fid });
      return { ok: true, ns, ops: [{ op: "mkdir", pfid: r.dir, name: r.name, fid }] };
    }
    case "rm": {
      const bad = need(1, "rm PATH");
      if (bad) return fail(bad);
      const r = file(args[0]);
      if (typeof r === "string") return fail(r);
      if (ns.kind.get(r.fid) === "d") return fail(`${args[0]} is a directory; use rmdir`);
      const nlink = ns.nlink.get(r.fid)!;
      unlinkEntry(r.dir, r.name);
      ns.nlink.set(r.fid, nlink - 1);
      return { ok: true, ns, ops: [{ op: "remove", pfid: r.dir, name: r.name, fid: r.fid, nlink }] };
    }
    case "rmdir": {
      const bad = need(1, "rmdir PATH");
      if (bad) return fail(bad);
      const r = file(args[0]);
      if (typeof r === "string") return fail(r);
      if (ns.kind.get(r.fid) !== "d") return fail(`${args[0]} is not a directory`);
      if (ns.entries.some((e) => e.dir === r.fid)) return fail(`${args[0]} is not empty`);
      unlinkEntry(r.dir, r.name);
      return { ok: true, ns, ops: [{ op: "rmdir", pfid: r.dir, name: r.name, fid: r.fid }] };
    }
    case "ln": {
      const bad = need(2, "ln EXISTING NEW");
      if (bad) return fail(bad);
      const s = file(args[0]);
      if (typeof s === "string") return fail(s);
      if (ns.kind.get(s.fid) === "d") return fail("hard links to directories are not allowed");
      const t = resolve(ns, args[1]);
      if (typeof t === "string") return fail(t);
      if (t.fid !== undefined) return fail(`${args[1]} already exists`);
      ns.entries.push({ dir: t.dir, name: t.name, fid: s.fid });
      ns.nlink.set(s.fid, ns.nlink.get(s.fid)! + 1);
      return { ok: true, ns, ops: [{ op: "link", pfid: t.dir, name: t.name, fid: s.fid }] };
    }
    case "mv": {
      const bad = need(2, "mv FROM TO");
      if (bad) return fail(bad);
      const s = file(args[0]);
      if (typeof s === "string") return fail(s);
      let t = resolve(ns, args[1]);
      if (typeof t === "string") return fail(t);
      // Moving onto a directory moves into it under the same name.
      if (t.fid !== undefined && ns.kind.get(t.fid) === "d" && t.fid !== s.fid) {
        const into = t.fid;
        t = { dir: into, name: s.name, fid: lookup(ns, into, s.name) };
      }
      if (t.dir === s.dir && t.name === s.name) return fail("source and target are the same");
      const isDir = ns.kind.get(s.fid) === "d";
      if (isDir) {
        for (let d = t.dir; ; ) {
          if (d === s.fid) return fail("cannot move a directory into itself");
          if (d === 0) break;
          d = ns.entries.find((e) => e.fid === d)!.dir;
        }
      }
      const op: Op = { op: "rename", spfid: s.dir, sname: s.name, tpfid: t.dir, tname: t.name, fid: s.fid };
      if (t.fid !== undefined) {
        if (t.fid === s.fid) return fail("source and target are links to the same file");
        const tDir = ns.kind.get(t.fid) === "d";
        if (tDir !== isDir) return fail(tDir ? `${args[1]} is a directory` : `cannot replace the file ${args[1]} with a directory`);
        if (tDir && ns.entries.some((e) => e.dir === t.fid)) return fail(`${args[1]} is not empty`);
        Object.assign(op, { tfid: t.fid, tdir: tDir, tnlink: tDir ? 0 : ns.nlink.get(t.fid)! });
        if (!tDir) ns.nlink.set(t.fid, ns.nlink.get(t.fid)! - 1);
        unlinkEntry(t.dir, t.name);
      }
      const e = ns.entries.find((x) => x.dir === s.dir && x.name === s.name)!;
      e.dir = t.dir;
      e.name = t.name;
      return { ok: true, ns, ops: [op] };
    }
    default:
      return fail(`${cmd}: unknown command; try ${COMMANDS.join(", ")}`);
  }
}

// ---------------------------------------------------------------------------
// A whole session: every command, every record it appended, and what later
// cancelled each one.

export interface SessionRec {
  seq: number;
  op: OpName;
  fid: number;
  label: string;
  /** Index of the command that appended it. */
  cmd: number;
  /** Index of the command whose logging cancelled it. */
  cancelledBy?: number;
  /** For cmlent::cancel's side rule: the seq of the later record that now overrides this one. */
  overriddenBy?: number;
  rec: Rec;
}

export interface SessionCmd {
  text: string;
  ops: Op[];
  appended: number[];
  /** Seqs of earlier commands' records this command cancelled. */
  cancels: number[];
  /** Removes and rmdirs that cancelled themselves and were never logged. */
  absorbed: number;
}

export interface Session {
  cmds: SessionCmd[];
  recs: SessionRec[];
  cml: Cml;
  ns: Ns;
  /** Records the log would hold without the optimizations. */
  unoptimized: number;
  /** Index of a rejected command and the reason, when the input ends with one. */
  error?: { at: number; why: string };
}

function label(ns: Ns, op: Op): string {
  const inDir = (dir: number, name: string) => (dir === 0 ? name : `${pathOf(ns, dir)}${name}`);
  switch (op.op) {
    case "rename":
      return `${inDir(op.spfid, op.sname)} → ${inDir(op.tpfid, op.tname)}`;
    case "create":
    case "mkdir":
    case "symlink":
    case "link":
    case "remove":
    case "rmdir":
      return inDir(op.pfid, op.name) + (op.op === "mkdir" || op.op === "rmdir" ? "/" : "");
    default:
      return pathOf(ns, op.fid);
  }
}

/** Runs commands in order and stops at the first one the shell rejects. */
export function runSession(texts: string[], opts = true): Session {
  let ns = hoardNs();
  let cml = emptyCml();
  const cmds: SessionCmd[] = [];
  const recs: SessionRec[] = [];
  const bySeq = new Map<number, SessionRec>();
  const allOps: Op[] = [];
  let error: Session["error"];
  for (let i = 0; i < texts.length; i++) {
    const p = parse(texts[i], ns);
    if (!p.ok) {
      error = { at: i, why: p.why };
      break;
    }
    const cmd: SessionCmd = { text: texts[i].trim().replace(/\s+/g, " "), ops: p.ops, appended: [], cancels: [], absorbed: 0 };
    for (const op of p.ops) {
      const res = appendOp(cml, op, opts);
      cml = res.cml;
      for (const r of res.appended) {
        // Names as they stand when the record is logged: a remove, rmdir or
        // rename before its entry moves, anything else after the command.
        const before = r.op === "remove" || r.op === "rmdir" || r.op === "rename";
        const sr: SessionRec = { seq: r.seq, op: r.op, fid: r.fid, label: label(before ? ns : p.ns, r.op === op.op ? op : opFromRec(r)), cmd: i, rec: r };
        recs.push(sr);
        bySeq.set(r.seq, sr);
        cmd.appended.push(r.seq);
      }
      for (const r of res.cancelled) {
        const sr = bySeq.get(r.seq);
        if (sr) sr.cancelledBy = i;
        if (sr && sr.cmd !== i) cmd.cancels.push(r.seq);
      }
      for (const k of res.knock) {
        const sr = bySeq.get(k.earlier.seq);
        if (sr) sr.overriddenBy = k.later.seq;
      }
      cmd.absorbed += res.absorbed;
      allOps.push(op);
    }
    ns = p.ns;
    cmds.push(cmd);
  }
  return { cmds, recs, cml, ns, unoptimized: replay(allOps, false).cml.recs.length, error };
}

/** A rename over an existing name also appends the target's remove; label it from the record. */
function opFromRec(r: Rec): Op {
  if (r.op === "remove") return { op: "remove", pfid: r.pfid!, name: r.name!, fid: r.fid, nlink: 1 };
  if (r.op === "rmdir") return { op: "rmdir", pfid: r.pfid!, name: r.name!, fid: r.fid };
  return { op: "store", fid: r.fid };
}

// ---------------------------------------------------------------------------
// The server and reintegration.

/** A change client B made at the server while A was disconnected. */
export type ServerEvent =
  | { kind: "store"; fid: number }
  | { kind: "remove"; fid: number }
  | { kind: "attr"; fid: number }
  | { kind: "create"; pfid: number; name: string };

export type ConflictKind = "update/update" | "update/remove" | "remove/update" | "name" | "attributes" | "gone";

export interface Verdict {
  seq: number;
  kind: ConflictKind;
  why: string;
  repair: string;
}

interface Server {
  stored: Set<number>;
  removed: Set<number>;
  attr: Set<number>;
  names: Set<string>;
  /** Directories in which B created a name. */
  grown: Set<number>;
}

function serverOf(events: ServerEvent[]): Server {
  const s: Server = { stored: new Set(), removed: new Set(), attr: new Set(), names: new Set(), grown: new Set() };
  for (const e of events) {
    if (e.kind === "store") s.stored.add(e.fid);
    else if (e.kind === "attr") s.attr.add(e.fid);
    else if (e.kind === "create") {
      s.names.add(`${e.pfid}/${e.name}`);
      s.grown.add(e.pfid);
    } else {
      // Removing a hoarded directory at the server removes what it held.
      const gone = [e.fid];
      for (let i = 0; i < gone.length; i++) for (const h of HOARD) if (h.dir === gone[i]) gone.push(h.fid);
      for (const f of gone) s.removed.add(f);
    }
  }
  return s;
}

/** Name for a hoarded fid. */
const hname = (fid: number): string => pathOf(hoardNs(), fid);

/**
 * Validates every surviving record against the server and returns the
 * conflicts, in log order. Real reintegration stops at the first and aborts
 * the whole transaction; listing them all shows what repair will face.
 */
export function reintegrate(recs: Rec[], events: ServerEvent[]): Verdict[] {
  const s = serverOf(events);
  const out: Verdict[] = [];
  const hoarded = (f: number | undefined) => f !== undefined && HOARDED.has(f);
  const removedDir = (d: number | undefined) => d !== undefined && s.removed.has(d);
  const push = (r: Rec, kind: ConflictKind, why: string, repair: string) => out.push({ seq: r.seq, kind, why, repair });
  for (const r of recs) {
    switch (r.op) {
      case "store":
      case "utimes":
      case "chown":
      case "chmod": {
        if (!hoarded(r.fid)) break;
        const n = hname(r.fid);
        if (s.removed.has(r.fid)) push(r, "update/remove", `A updated ${n}; B removed it`, `restore ${n} with A's changes, or accept the removal`);
        else if (HOARD.find((h) => h.fid === r.fid)!.kind === "f") {
          if (s.stored.has(r.fid)) push(r, "update/update", `${n} is at v2 on the server; A's copy derives from v1`, `keep A's or B's ${n}, or merge them by hand`);
        } else if (r.op !== "store" && s.attr.has(r.fid)) push(r, "attributes", `A and B both changed the attributes of ${n}`, `pick one of the two settings for ${n}`);
        break;
      }
      case "create":
      case "mkdir":
      case "symlink":
      case "link": {
        if (removedDir(r.pfid)) push(r, "update/remove", `A created ${r.name} in ${hname(r.pfid!)}; B removed that directory`, `recreate ${hname(r.pfid!)}, or drop ${r.name}`);
        else if (r.op === "link" && s.removed.has(r.fid)) push(r, "update/remove", `A linked ${hname(r.fid)}; B removed it`, `drop the link, or restore the file`);
        else if (s.names.has(`${r.pfid}/${r.name}`)) push(r, "name", `B also created the name ${r.name} in ${hname(r.pfid!)}`, `rename A's or B's ${r.name}`);
        break;
      }
      case "remove":
      case "rmdir": {
        if (!hoarded(r.fid)) break;
        const n = hname(r.fid);
        if (s.removed.has(r.fid)) push(r, "gone", `${n} was already removed at the server`, `drop the record`);
        else if (s.stored.has(r.fid)) push(r, "remove/update", `A removed ${n}; B saved a new version`, `keep B's ${n}, or remove it again`);
        else if (r.op === "rmdir" && s.grown.has(r.fid)) push(r, "remove/update", `A removed ${n}; B created a name in it`, `keep ${n} with B's file, or remove both`);
        else if (r.op === "rmdir" && s.attr.has(r.fid)) push(r, "remove/update", `A removed ${n}; B changed its attributes`, `keep ${n}, or remove it again`);
        break;
      }
      case "rename": {
        const dirs = [r.spfid!, r.tpfid!].filter((d) => removedDir(d));
        if (hoarded(r.fid) && s.removed.has(r.fid)) push(r, "update/remove", `A renamed ${hname(r.fid)}; B removed it`, `restore it under the new name, or accept the removal`);
        else if (dirs.length) push(r, "update/remove", `A's rename touches ${hname(dirs[0])}, which B removed`, `recreate ${hname(dirs[0])}, or undo the rename`);
        else if (s.names.has(`${r.tpfid}/${r.tname}`)) push(r, "name", `B also created the name ${r.tname} in ${hname(r.tpfid!)}`, `rename A's or B's ${r.tname}`);
        break;
      }
    }
  }
  return out;
}

/** The changes the reader may make at the server: fixed ones on the hoard, and B creating each name A's log creates in a hoarded directory. */
export interface Candidate {
  key: string;
  text: string;
  event: ServerEvent;
}

export const FIXED_CANDIDATES: Candidate[] = [
  { key: "store-2", text: "saves doc/notes.txt", event: { kind: "store", fid: 2 } },
  { key: "store-3", text: "saves doc/todo.txt", event: { kind: "store", fid: 3 } },
  { key: "remove-3", text: "removes doc/todo.txt", event: { kind: "remove", fid: 3 } },
  { key: "attr-1", text: "changes the mode of doc/", event: { kind: "attr", fid: 1 } },
  { key: "store-5", text: "saves src/main.c", event: { kind: "store", fid: 5 } },
  { key: "remove-4", text: "removes src/ and main.c", event: { kind: "remove", fid: 4 } },
];

export function candidates(recs: Rec[]): Candidate[] {
  const out = [...FIXED_CANDIDATES];
  const seen = new Set<string>();
  for (const r of recs) {
    const dir = r.op === "rename" ? r.tpfid : r.op === "create" || r.op === "mkdir" || r.op === "link" || r.op === "symlink" ? r.pfid : undefined;
    const name = r.op === "rename" ? r.tname : r.name;
    if (dir === undefined || name === undefined || !(dir === 0 || HOARD.some((h) => h.fid === dir && h.kind === "d"))) continue;
    if (HOARD.some((h) => h.dir === dir && h.name === name)) continue;
    const key = `create-${dir}-${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, text: `creates ${dir === 0 ? "" : hname(dir)}${name} too`, event: { kind: "create", pfid: dir, name } });
  }
  return out;
}

/** The session the figure opens on: two saves, a renamed draft, a scratch directory, a hard link. */
export const START = [
  "write doc/notes.txt",
  "chmod 600 doc/notes.txt",
  "write doc/notes.txt",
  "write doc/draft.txt",
  "mv doc/draft.txt doc/plan.txt",
  "mkdir tmp",
  "write tmp/scratch",
  "rm tmp/scratch",
  "rmdir tmp",
  "write src/main.c",
  "write src/main.c",
];
export const START_SERVER = ["store-2"];
