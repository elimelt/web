// Coda's client modify log, free of the DOM. appendOp() follows the logging
// routines of its cache manager (coda-src/venus/vol_cml.cc: LogStore,
// LogUtimes, LogChown, LogChmod, LogRemove, LogRmdir, LogRename and
// cmlent::cancel). The test compares it with cml.py, a separate port in
// Python, on random sessions and on the recorded workloads.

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

