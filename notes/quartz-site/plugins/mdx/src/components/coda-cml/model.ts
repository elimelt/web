// Coda's client modify log (CML) and reintegration, free of the DOM.
//
// appendOp follows the emulation routines of Venus, the Coda cache manager
// (coda-src/venus/vol_cml.cc: LogStore, LogUtimes, LogChown, LogChmod,
// LogRemove, LogRmdir, LogRename and the side effects of cmlent::cancel).
// The tests replay recorded system-call traces through it and compare the
// surviving log with a separate Python port of the same file.
//
// A scenario is a script of steps: client operations logged while
// disconnected and updates made at the server by another client meanwhile.
// Reintegration validates the surviving records against the server, as in
// Kistler and Satyanarayanan (1992), section 4.5: a store whose object the
// server has changed since it was cached is a conflict; for directories only
// a name collision, or an update to an object the other side removed, is.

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
// Scenarios: the client's cache, the server, and reintegration.

export interface Obj {
  fid: number;
  name: string;
  dir: number; // parent fid (0 is the volume root)
  kind: "f" | "d";
}

export type Step =
  | { who: "A"; op: Op; text: string }
  | { who: "B"; act: "store"; fid: number; text: string }
  | { who: "B"; act: "create"; pfid: number; name: string; fid: number; text: string };

export interface Scenario {
  key: string;
  hoard: Obj[]; // objects cached at client A when it disconnects
  steps: Step[];
  recorded: boolean;
}

export type Phase = "hoarding" | "emulation" | "reintegration";

export interface Row {
  seq: number;
  op: OpName;
  label: string;
  state: "kept" | "new" | "cancelled" | "ok" | "conflict" | "unchecked";
  why?: string;
}

export interface ServerRow {
  name: string;
  version: string;
  changed: boolean; // changed at the server by client B during the disconnection
}

export interface View {
  phase: Phase;
  step: number; // 0 .. total
  total: number;
  text: string;
  rows: Row[];
  server: ServerRow[];
  ops: number; // operations client A performed so far
  appended: number;
  inLog: number;
  cancelled: number;
  outcome: "none" | "committed" | "aborted";
  tone: "plain" | "good" | "bad";
}

interface ServerObj {
  fid: number;
  name: string;
  dir: number;
  kind: "f" | "d";
  version: number; // storeid, shown as v1, v2, ...
  byB: boolean;
}

/** "doc/notes.txt" for an object, "doc/" for a directory. */
function pathOf(objs: { fid: number; name: string; dir: number; kind: string }[], fid: number): string {
  const parts: string[] = [];
  let o = objs.find((x) => x.fid === fid);
  const dir = o?.kind === "d";
  for (let guard = 0; o && guard < 32; guard++) {
    parts.unshift(o.name);
    const up = o.dir;
    o = up === 0 ? undefined : objs.find((x) => x.fid === up);
  }
  return parts.join("/") + (dir ? "/" : "");
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Names of fids as client A sees them after the first k steps (latest name wins). */
function namesAfter(sc: Scenario, k: number): Map<number, string> {
  const names = new Map<number, string>([[0, "/"]]);
  for (const o of sc.hoard) names.set(o.fid, o.name);
  sc.steps.slice(0, k).forEach((s) => {
    if (s.who === "A") {
      const op = s.op;
      if ("name" in op && op.op !== "remove" && op.op !== "rmdir") names.set(op.fid, op.name);
      if (op.op === "rename") names.set(op.fid, op.tname);
    } else if (s.act === "create") names.set(s.fid, s.name);
  });
  for (const s of sc.steps) {
    if (s.who === "A" && "name" in s.op && !names.has(s.op.fid)) names.set(s.op.fid, s.op.name);
  }
  return names;
}

export function recLabel(r: Rec, names: Map<number, string>): string {
  const n = (fid: number | undefined) => names.get(fid ?? -1) ?? `fid ${fid}`;
  switch (r.op) {
    case "rename":
      return `${r.sname} → ${r.tname}`;
    case "create":
    case "mkdir":
    case "symlink":
    case "link":
    case "remove":
    case "rmdir":
      return r.name ?? n(r.fid);
    default:
      return n(r.fid);
  }
}

function serverAfter(sc: Scenario, k: number): ServerObj[] {
  const objs: ServerObj[] = sc.hoard.map((o) => ({ ...o, version: 1, byB: false }));
  for (const s of sc.steps.slice(0, k)) {
    if (s.who !== "B") continue;
    if (s.act === "store") {
      const o = objs.find((x) => x.fid === s.fid)!;
      o.version += 1;
      o.byB = true;
    } else {
      objs.push({ fid: s.fid, name: s.name, dir: s.pfid, kind: "f", version: 1, byB: true });
      const d = objs.find((x) => x.fid === s.pfid);
      if (d) {
        d.version += 1;
        d.byB = true;
      }
    }
  }
  return objs;
}

/**
 * Validate one surviving record against the server (phase two of replay).
 * Returns a reason when it conflicts. Directory version changes alone are
 * not conflicts; only names and removed/updated objects are compared.
 */
function validate(r: Rec, server: ServerObj[], hoarded: Set<number>, names: Map<number, string>): string | null {
  const obj = (fid: number) => server.find((x) => x.fid === fid);
  const nameTaken = (dir: number | undefined, name: string | undefined) =>
    server.some((x) => x.dir === dir && x.name === name && x.byB);
  switch (r.op) {
    case "store":
    case "utimes":
    case "chown":
    case "chmod": {
      const o = obj(r.fid);
      if (hoarded.has(r.fid) && o && o.kind === "f" && o.version !== 1)
        return `${names.get(r.fid)} is at v${o.version} on the server but A's copy derives from v1`;
      return null;
    }
    case "create":
    case "mkdir":
    case "symlink":
    case "link":
      return nameTaken(r.pfid, r.name) ? `the name ${r.name} was created on the server meanwhile` : null;
    case "remove": {
      const o = obj(r.fid);
      return o && o.version !== 1 ? `${r.name} was updated on the server, then removed here` : null;
    }
    case "rename":
      return nameTaken(r.tpfid, r.tname) ? `the name ${r.tname} was created on the server meanwhile` : null;
    default:
      return null;
  }
}

/** The state shown after `step` steps (0 = hoarding, 1 = disconnected, ...). */
export function viewAt(sc: Scenario, step: number, opts: boolean): View {
  const n = sc.steps.length;
  const total = n + 3; // hoard, disconnect, steps..., validate, finish
  step = Math.max(0, Math.min(total, step));
  const done = Math.max(0, Math.min(n, step - 1));
  let c = emptyCml();
  let appended = 0;
  let ops = 0;
  let last: AppendResult | null = null;
  for (const s of sc.steps.slice(0, done)) {
    last = null;
    if (s.who !== "A") continue;
    ops++;
    last = appendOp(c, s.op, opts);
    appended += last.appended.length;
    c = last.cml;
  }
  const names = namesAfter(sc, done);
  const server = serverAfter(sc, done);
  const hoarded = new Set(sc.hoard.map((o) => o.fid));
  const newSeqs = new Set(last?.appended.filter((r) => c.recs.includes(r)).map((r) => r.seq) ?? []);
  let rows: Row[] = c.recs.map((r) => ({
    seq: r.seq,
    op: r.op,
    label: recLabel(r, names),
    state: newSeqs.has(r.seq) && step <= n + 1 ? "new" : "kept",
  }));
  if (last && step <= n + 1) {
    for (const r of last.cancelled) rows.push({ seq: r.seq, op: r.op, label: recLabel(r, names), state: "cancelled" });
    rows.sort((a, b) => a.seq - b.seq);
  }
  const serverRows = (objs: ServerObj[]): ServerRow[] =>
    objs.filter((o) => o.fid !== 0).map((o) => ({ name: pathOf(objs, o.fid), version: `v${o.version}`, changed: o.byB }));

  const base = {
    step,
    total,
    server: serverRows(server),
    ops,
    appended,
    inLog: c.recs.length,
    cancelled: c.cancelled,
  };
  if (step === 0) {
    const files = sc.hoard.filter((o) => o.fid !== 0).map((o) => pathOf(sc.hoard, o.fid));
    return {
      ...base,
      phase: "hoarding",
      text: `Hoarding: client A is connected and has cached ${files.join(", ")} at version v1. Next disconnects it.`,
      rows,
      outcome: "none",
      tone: "plain",
    };
  }
  if (step <= n + 1) {
    let text = "Disconnected. Client A now serves every request from its cache and logs each update.";
    if (step >= 2) {
      const s = sc.steps[done - 1];
      if (s.who === "B") text = `Meanwhile at the server: ${s.text}`;
      else {
        const r = last!;
        const parts = [`A: ${s.text}`];
        if (r.appended.length && r.appended.some((x) => c.recs.includes(x))) {
          parts.push(`Logged ${r.appended.filter((x) => c.recs.includes(x)).map((x) => x.op).join(" and ")}.`);
        } else if (r.appended.length === 0 && r.absorbed) {
          parts.push("Not logged: the object was created during this disconnection.");
        }
        const gone = r.cancelled.filter((x) => !r.appended.includes(x));
        if (gone.length) {
          const why = r.knock
            .map((k) => `with ${k.cause.op} ${k.cause.seq + 1} gone, ${k.later.op} ${k.later.seq + 1} now overrides ${k.earlier.op} ${k.earlier.seq + 1}`)
            .join("; ");
          parts.push(`Cancelled ${plural(gone.length, "earlier record")}${why ? `; ${why}` : ""}.`);
        }
        else if (!opts && r.appended.length) parts.push("Optimizations off, so nothing is cancelled.");
        text = parts.join(" ");
      }
    }
    return { ...base, phase: "emulation", text, rows, outcome: "none", tone: "plain" };
  }
  // Reintegration: validate in commit order; the first conflict aborts.
  let conflict: { seq: number; why: string } | null = null;
  rows = c.recs.map((r) => {
    if (conflict) return { seq: r.seq, op: r.op, label: recLabel(r, names), state: "unchecked" as const };
    const why = validate(r, server, hoarded, names);
    if (why) conflict = { seq: r.seq, why };
    return { seq: r.seq, op: r.op, label: recLabel(r, names), state: why ? ("conflict" as const) : ("ok" as const), why: why ?? undefined };
  });
  const found = conflict as { seq: number; why: string } | null;
  if (step === n + 2) {
    // Names created in a directory that client B also changed are accepted.
    const dirNotes = rows
      .filter((r) => r.state === "ok" && (r.op === "create" || r.op === "mkdir" || r.op === "symlink"))
      .map((r) => c.recs.find((x) => x.seq === r.seq)!)
      .filter((r) => server.some((o) => o.fid === r.pfid && o.byB))
      .map((r) => `${r.name} is a new name in ${pathOf(server, r.pfid!)}, which B also changed, so it is accepted`);
    const checks = [...dirNotes, ...(found ? [`${found.why}: a conflict`] : [])];
    const text = !c.recs.length
      ? "Reconnected. The log is empty, so there is nothing to replay."
      : checks.length
        ? `Reconnected. In one transaction the server checks each record: ${checks.join("; ")}.`
        : `Reconnected. The server validates ${c.recs.length === 1 ? "the one record" : c.recs.length === 2 ? "both records" : `all ${c.recs.length} records`} against its versions; none conflicts.`;
    return { ...base, phase: "reintegration", text, rows, outcome: "none", tone: found ? "bad" : "plain" };
  }
  if (found) {
    return {
      ...base,
      phase: "reintegration",
      text: "Aborted: the transaction rolls back, so no record takes effect. Venus writes the log to a local replay file for manual repair and purges the affected cache entries.",
      rows,
      outcome: "aborted",
      tone: "bad",
    };
  }
  const after = server.map((o) => ({ ...o }));
  for (const r of c.recs) {
    const o = after.find((x) => x.fid === r.fid);
    if (r.op === "store" && o) o.version += 1;
    if ((r.op === "create" || r.op === "mkdir" || r.op === "symlink") && !o)
      after.push({ fid: r.fid, name: r.name!, dir: r.pfid!, kind: r.op === "mkdir" ? "d" : "f", version: 1, byB: false });
    if (r.op === "remove" || r.op === "rmdir") {
      const i = after.findIndex((x) => x.fid === r.fid);
      if (i >= 0) after.splice(i, 1);
    }
    if (r.op === "rename" && o) o.name = r.tname!;
  }
  return {
    ...base,
    server: serverRows(after),
    phase: "reintegration",
    text: c.recs.length
      ? `Committed: the server applied ${plural(c.recs.length, "record")} and fetched the data of each store from the client's cache.`
      : "Committed trivially: every update made while disconnected cancelled out.",
    rows,
    outcome: "committed",
    tone: "good",
  };
}

// ---------------------------------------------------------------------------
// The whole run at once, for the static figure: every step with the records it
// logged, what later cancelled each record, and how reintegration judged the
// records that survived.

export interface LedgerRec {
  seq: number;
  op: OpName;
  label: string;
  /** Step (1-based) whose operation cancelled this record, if one did. */
  cancelledBy?: number;
  /** For a record cancelled by cmlent::cancel's side rule: the step of the later record that now overrides it. */
  overriddenBy?: number;
  /** Reintegration's verdict on a surviving record. */
  check?: "ok" | "conflict" | "unchecked";
  why?: string;
}

export interface LedgerRow {
  step: number; // 1-based
  who: "A" | "B";
  text: string;
  recs: LedgerRec[];
  /** Earlier steps whose records this operation cancelled. */
  cancels: number[];
  /** A remove or rmdir of an object created while disconnected, never logged. */
  absorbed: boolean;
  /** For client B's steps: the server objects it changed, with their new versions. */
  server?: string;
}

export interface Ledger {
  rows: LedgerRow[];
  ops: number;
  appended: number;
  inLog: number;
  cancelled: number;
  /** Records the log would ship without optimizations. */
  unoptimized: number;
  outcome: View["outcome"];
  text: string;
}

export function ledger(sc: Scenario): Ledger {
  let c = emptyCml();
  const rows: LedgerRow[] = [];
  const bySeq = new Map<number, LedgerRec>();
  const stepOf = new Map<number, number>();
  sc.steps.forEach((s, i) => {
    const step = i + 1;
    if (s.who === "B") {
      const before = serverAfter(sc, i);
      const after = serverAfter(sc, step);
      const changed = after
        .filter((o) => o.fid !== 0)
        .filter((o) => {
          const b = before.find((x) => x.fid === o.fid);
          return !b || b.version !== o.version;
        })
        .map((o) => `${pathOf(after, o.fid)} ${before.some((x) => x.fid === o.fid) ? `now v${o.version}` : "created"}`);
      rows.push({ step, who: "B", text: s.text, recs: [], cancels: [], absorbed: false, server: changed.join(", ") });
      return;
    }
    const names = namesAfter(sc, step);
    const res = appendOp(c, s.op, true);
    c = res.cml;
    const recs = res.appended.map((r) => {
      const lr: LedgerRec = { seq: r.seq, op: r.op, label: recLabel(r, names) };
      bySeq.set(r.seq, lr);
      stepOf.set(r.seq, step);
      return lr;
    });
    const cancels = new Set<number>();
    for (const r of res.cancelled) {
      const lr = bySeq.get(r.seq);
      if (lr) lr.cancelledBy = step;
      const from = stepOf.get(r.seq);
      if (from !== undefined && from !== step) cancels.add(from);
    }
    for (const k of res.knock) {
      const lr = bySeq.get(k.earlier.seq);
      if (lr) lr.overriddenBy = stepOf.get(k.later.seq);
    }
    rows.push({ step, who: "A", text: s.text, recs, cancels: [...cancels].sort((a, b) => a - b), absorbed: res.absorbed > 0 && res.appended.length === 0 });
  });
  const end = viewAt(sc, sc.steps.length + 3, true);
  for (const r of end.rows) {
    const lr = bySeq.get(r.seq);
    if (lr && (r.state === "ok" || r.state === "conflict" || r.state === "unchecked")) {
      lr.check = r.state;
      if (r.why) lr.why = r.why;
    }
  }
  const ops = sc.steps.filter((s): s is Extract<Step, { who: "A" }> => s.who === "A").map((s) => s.op);
  return {
    rows,
    ops: end.ops,
    appended: end.appended,
    inLog: end.inLog,
    cancelled: end.cancelled,
    unoptimized: replay(ops, false).cml.recs.length,
    outcome: end.outcome,
    text: end.text,
  };
}

// ---------------------------------------------------------------------------
// Presets.

/**
 * Two :w commands in vim 9.1, recorded with strace on a Lua source tree and
 * mapped to Coda operations: operations 15 to 17 (the end of the first save)
 * and 19 to 29 (the whole second save) of trace edit-1 in the note's
 * experiments; fids are the recording's. For each save vim probes the
 * directory with a file named 4913, copies lapi.c to the backup lapi.c~,
 * rewrites lapi.c in place, restores its mode and deletes the backup.
 */
export const VIM_FIRST: Op[] = [
  { op: "store", fid: 6 },
  { op: "chmod", fid: 6 },
  { op: "store", fid: 6 },
];
export const VIM_SAVE: Op[] = [
  { op: "create", pfid: 0, name: "4913", fid: 121 },
  { op: "chown", fid: 121 },
  { op: "store", fid: 121 },
  { op: "remove", pfid: 0, name: "4913", fid: 121, nlink: 1 },
  { op: "create", pfid: 0, name: "lapi.c~", fid: 122 },
  { op: "store", fid: 122 },
  { op: "utimes", fid: 122 },
  { op: "store", fid: 6 },
  { op: "chmod", fid: 6 },
  { op: "store", fid: 6 },
  { op: "remove", pfid: 0, name: "lapi.c~", fid: 122, nlink: 1 },
];

const FIRST_TEXT = [
  "the first :w opens lapi.c with O_TRUNC, which truncates it",
  "vim restores the mode of lapi.c",
  "vim closes lapi.c after writing it",
];
const VIM_TEXT = [
  "the second :w creates 4913 to test that vim may create files here",
  "vim sets the owner of 4913",
  "vim writes 4913 and closes it",
  "vim deletes 4913",
  "vim creates the backup lapi.c~",
  "vim copies lapi.c into the backup and closes it",
  "vim sets the backup's times to the original's",
  "vim opens lapi.c with O_TRUNC, which truncates it",
  "vim restores the mode of lapi.c",
  "vim closes lapi.c after writing the new text",
  "vim deletes the backup lapi.c~",
];

export const presets: Record<string, Scenario> = {
  vim: {
    key: "vim",
    recorded: true,
    hoard: [{ fid: 6, name: "lapi.c", dir: 0, kind: "f" }],
    steps: [
      ...VIM_FIRST.map((op, i): Step => ({ who: "A", op, text: FIRST_TEXT[i] + "." })),
      ...VIM_SAVE.map((op, i): Step => ({ who: "A", op, text: VIM_TEXT[i] + "." })),
    ],
  },
  conflict: {
    key: "conflict",
    recorded: false,
    hoard: [
      { fid: 1, name: "doc", dir: 0, kind: "d" },
      { fid: 2, name: "notes.txt", dir: 1, kind: "f" },
      { fid: 3, name: "todo.txt", dir: 1, kind: "f" },
    ],
    steps: [
      { who: "A", op: { op: "store", fid: 3 }, text: "saves todo.txt." },
      { who: "A", op: { op: "create", pfid: 1, name: "draft.txt", fid: 10 }, text: "creates doc/draft.txt." },
      { who: "A", op: { op: "store", fid: 10 }, text: "writes draft.txt and closes it." },
      { who: "B", act: "create", pfid: 1, name: "plan.txt", fid: 20, text: "client B creates doc/plan.txt, so the directory doc is now v2." },
      { who: "A", op: { op: "store", fid: 3 }, text: "saves todo.txt again." },
      { who: "B", act: "store", fid: 2, text: "client B saves notes.txt, which is now v2 on the server." },
      { who: "A", op: { op: "store", fid: 2 }, text: "saves its own edit of notes.txt." },
    ],
  },
};

export const startPreset = (v: unknown): string => (typeof v === "string" && v in presets ? v : "vim");
