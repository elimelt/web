// A step-by-step simulation of one GFS record append (Ghemawat et al., SOSP
// 2003, sections 3.1 to 3.3): lease grant, data push along a chain of
// replicas, the write request at the primary, the forwarded mutation at the
// secondaries, and the reply. Three scenarios: every replica succeeds, a
// secondary fails to apply the mutation and the client retries, or the record
// does not fit in the chunk. Each replica's chunk is a list of byte ranges, and
// the region states (defined, inconsistent, padding) are computed by comparing
// the replicas, not scripted. Free of the DOM: render.ts, client.ts and the
// tests run it.

export type Scenario = "ok" | "fail" | "full";
export const SCENARIOS: Scenario[] = ["ok", "fail", "full"];
export const SCENARIO_LABEL: Record<Scenario, string> = {
  ok: "all replicas succeed",
  fail: "secondary B fails",
  full: "chunk is full",
};
export const scenarioKey = (v: unknown): Scenario =>
  typeof v === "string" && (SCENARIOS as string[]).includes(v) ? (v as Scenario) : "ok";

export type ReplicaId = "A" | "P" | "B";
export type NodeId = "C" | "M" | ReplicaId;
/** Replicas in chain order for the data push: closest to the client first. */
export const CHAIN: ReplicaId[] = ["A", "P", "B"];

export const MiB = 1 << 20;
export const CHUNK_MIB = 64;

/** Data-push parameters: 100 Mbps links (paper, section 3.2), 64 KiB forwarding unit (HDFS's packet size), 0.1 ms per hop. */
export const LINK = { rateBps: 100e6 / 8, pieceBytes: 64 * 1024, latencyS: 0.0001 } as const;

export interface Seg {
  /** Offset and length in MiB. */
  start: number;
  len: number;
  kind: "rec" | "pad" | "junk";
  /** Record name for kind "rec". */
  rec?: string;
}

export interface Replica {
  version: number;
  segs: Seg[];
  /** Records held in the LRU data buffer, not yet in the chunk. */
  buffer: string[];
  /** The replica reported an error on the current step. */
  error: boolean;
}

export type MsgKind = "meta" | "data" | "ctrl" | "err";
export interface Msg {
  from: NodeId;
  to: NodeId;
  kind: MsgKind;
}

export interface Push {
  record: string;
  bytes: number;
  chain: number;
  storeForward: number;
  star: number;
}

export interface Step {
  title: string;
  text: string;
  msgs: Msg[];
  replicas: Record<ReplicaId, Replica>;
  masterVersion: number;
  lease: ReplicaId | null;
  /** The client has cached the primary and secondaries. */
  cached: boolean;
  push: Push | null;
}

export type RegionState = "defined" | "inconsistent" | "padding";
export interface Region {
  start: number;
  end: number;
  state: RegionState;
  rec?: string;
}

// ---------------------------------------------------------------- data push

export interface PushSetup {
  bytes: number;
  replicas: number;
  pieceBytes: number;
  rateBps: number;
  latencyS: number;
  topology: "chain" | "star";
}

/**
 * Simulates the push piece by piece. Every node has its own full-duplex link;
 * a piece of n bytes occupies the sender's link for n/T and arrives L later.
 * In the chain each replica forwards a piece once it holds all of it; in the
 * star the client sends every piece to every replica over its one link.
 * Returns the time, in seconds, at which the last replica holds the last byte.
 */
export function pushTime(p: PushSetup): number {
  const sizes: number[] = [];
  for (let left = p.bytes; left > 0; left -= p.pieceBytes) sizes.push(Math.min(p.pieceBytes, left));
  if (p.topology === "star") {
    let free = 0;
    let last = 0;
    for (const n of sizes)
      for (let r = 0; r < p.replicas; r++) {
        free += n / p.rateBps;
        last = Math.max(last, free + p.latencyS);
      }
    return last;
  }
  let ready = sizes.map(() => 0);
  for (let h = 0; h < p.replicas; h++) {
    let free = 0;
    ready = sizes.map((n, k) => {
      free = Math.max(ready[k], free) + n / p.rateBps;
      return free + p.latencyS;
    });
  }
  return ready[ready.length - 1];
}

/** GFS's estimate B/T + RL, with the forwarding-unit term (R - 1)s/T that it leaves out. */
export function chainFormula(bytes: number, replicas: number, pieceBytes: number, rateBps: number, latencyS: number): number {
  return bytes / rateBps + ((replicas - 1) * pieceBytes) / rateBps + replicas * latencyS;
}

function push(record: string, mib: number): Push {
  const base = { bytes: mib * MiB, replicas: 3, rateBps: LINK.rateBps, latencyS: LINK.latencyS };
  return {
    record,
    bytes: base.bytes,
    chain: pushTime({ ...base, pieceBytes: LINK.pieceBytes, topology: "chain" }),
    storeForward: pushTime({ ...base, pieceBytes: base.bytes, topology: "chain" }),
    star: pushTime({ ...base, pieceBytes: LINK.pieceBytes, topology: "star" }),
  };
}

// ---------------------------------------------------------------- regions

const end = (r: Replica): number => r.segs.reduce((m, s) => Math.max(m, s.start + s.len), 0);
export const replicaEnd = end;

function segAt(r: Replica, x: number): Seg | null {
  for (const s of r.segs) if (s.start <= x && x < s.start + s.len) return s;
  return null;
}

/**
 * Compares the replicas byte range by byte range, up to the longest replica.
 * A range is inconsistent unless every replica holds the same thing there: the
 * same record written at the same offset, or padding. A record held whole and
 * at the same offset by every replica is defined.
 */
export function regions(reps: Replica[]): Region[] {
  const cuts = new Set<number>([0]);
  for (const r of reps) for (const s of r.segs) cuts.add(s.start).add(s.start + s.len);
  const top = Math.max(...reps.map(end));
  const xs = [...cuts].filter((x) => x <= top).sort((a, b) => a - b);
  const out: Region[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    const segs = reps.map((r) => segAt(r, a));
    const first = segs[0];
    const same = segs.every(
      (s) => s !== null && first !== null && s.kind === first.kind && s.kind !== "junk" && s.rec === first.rec && s.start === first.start && s.len === first.len,
    );
    let reg: Region;
    if (!same || !first) reg = { start: a, end: b, state: "inconsistent" };
    else if (first.kind === "pad") reg = { start: a, end: b, state: "padding" };
    else reg = { start: a, end: b, state: "defined", rec: first.rec };
    const prev = out[out.length - 1];
    if (prev && prev.end === a && prev.state === reg.state && prev.rec === reg.rec && reg.state !== "defined") prev.end = b;
    else out.push(reg);
  }
  return out;
}

/** What a reader that validates checksums and drops duplicate record ids gets from one replica. */
export function readerView(r: Replica): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of [...r.segs].sort((a, b) => a.start - b.start)) {
    if (s.kind !== "rec" || !s.rec || seen.has(s.rec)) continue;
    seen.add(s.rec);
    out.push(s.rec);
  }
  return out;
}

/** Records that appear more than once on a replica. */
export function duplicates(r: Replica): string[] {
  const n = new Map<string, number>();
  for (const s of r.segs) if (s.kind === "rec" && s.rec) n.set(s.rec, (n.get(s.rec) ?? 0) + 1);
  return [...n].filter(([, c]) => c > 1).map(([k]) => k);
}

// ---------------------------------------------------------------- scenarios

const clone = (r: Replica): Replica => ({ version: r.version, segs: r.segs.map((s) => ({ ...s })), buffer: [...r.buffer], error: r.error });

interface World {
  reps: Record<ReplicaId, Replica>;
  masterVersion: number;
  lease: ReplicaId | null;
  cached: boolean;
  push: Push | null;
}

function snapshot(w: World, title: string, text: string, msgs: Msg[]): Step {
  return {
    title,
    text,
    msgs,
    replicas: { A: clone(w.reps.A), P: clone(w.reps.P), B: clone(w.reps.B) },
    masterVersion: w.masterVersion,
    lease: w.lease,
    cached: w.cached,
    push: w.push,
  };
}

const m = (from: NodeId, to: NodeId, kind: MsgKind): Msg => ({ from, to, kind });
const fmt = (mib: number): string => `${mib} MiB`;

/** Initial chunk contents for a scenario, and the record the client appends. */
function setup(sc: Scenario): { segs: Seg[]; record: string; size: number } {
  if (sc === "full") {
    const sizes = [16, 14, 16, 12];
    let at = 0;
    const segs = sizes.map((len, i) => {
      const s: Seg = { start: at, len, kind: "rec", rec: `r${i + 1}` };
      at += len;
      return s;
    });
    return { segs, record: "r5", size: 10 };
  }
  return { segs: [{ start: 0, len: 12, kind: "rec", rec: "r1" }], record: "r2", size: 10 };
}

export function steps(sc: Scenario): Step[] {
  const { segs, record, size } = setup(sc);
  const mk = (): Replica => ({ version: 7, segs: segs.map((s) => ({ ...s })), buffer: [], error: false });
  const w: World = { reps: { A: mk(), P: mk(), B: mk() }, masterVersion: 7, lease: null, cached: false, push: null };
  const out: Step[] = [];
  const used = end(w.reps.P);
  const names = segs.map((s) => s.rec).join(", ");
  out.push(
    snapshot(
      w,
      "Start",
      `The file's last chunk holds ${names} (${fmt(used)} of ${CHUNK_MIB} MiB) on replicas A, P and B, all at version 7. No replica holds a lease. A client has a ${fmt(size)} record ${record} to append.`,
      [],
    ),
  );
  out.push(snapshot(w, "1. Ask the master", "The client sends the file name and chunk index to the master and asks which replica holds the chunk's lease.", [m("C", "M", "meta")]));
  w.masterVersion = 8;
  for (const r of CHAIN) w.reps[r].version = 8;
  w.lease = "P";
  out.push(
    snapshot(
      w,
      "Grant a lease",
      "No replica holds a lease, so the master raises the chunk version to 8, tells the three up-to-date replicas, and grants P a 60 s lease. P is now the primary.",
      [m("M", "A", "meta"), m("M", "P", "meta"), m("M", "B", "meta")],
    ),
  );
  w.cached = true;
  out.push(snapshot(w, "2. Reply to the client", "The master returns the primary (P) and the secondaries (A, B). The client caches them until P becomes unreachable or stops holding the lease.", [m("M", "C", "meta")]));

  const doPush = (attempt: number) => {
    w.push = push(record, size);
    for (const r of CHAIN) if (!w.reps[r].buffer.includes(record)) w.reps[r].buffer.push(record);
    const ms = (x: number) => (x * 1000).toFixed(1);
    out.push(
      snapshot(
        w,
        `3. Push the data${attempt > 1 ? " again" : ""}`,
        `The client sends ${record} to the closest replica, A, which forwards each 64 KiB piece to P as soon as it holds it, and P to B. The last byte reaches B after ${ms(w.push.chain)} ms. Each replica keeps ${record} in its LRU buffer; nothing is written to the chunk yet.`,
        [m("C", "A", "data"), m("A", "P", "data"), m("P", "B", "data")],
      ),
    );
  };

  const doAppend = (attempt: number): "ok" | "fail" | "full" => {
    const off = end(w.reps.P);
    if (off + size > CHUNK_MIB) {
      const pad: Seg = { start: off, len: CHUNK_MIB - off, kind: "pad" };
      w.reps.P.segs.push({ ...pad });
      out.push(
        snapshot(
          w,
          "4. Write request",
          `All three replicas acknowledged the data, so the client asks P to append ${record}. The chunk ends at ${fmt(off)}, and ${fmt(size)} more would pass ${CHUNK_MIB} MiB, so P pads its replica to ${CHUNK_MIB} MiB instead.`,
          [m("C", "P", "ctrl")],
        ),
      );
      for (const r of ["A", "B"] as const) w.reps[r].segs.push({ ...pad });
      out.push(snapshot(w, "5. Forward the padding", `P tells A and B to pad their replicas from ${fmt(off)} to ${CHUNK_MIB} MiB too.`, [m("P", "A", "ctrl"), m("P", "B", "ctrl")]));
      out.push(snapshot(w, "6. Secondaries acknowledge", "A and B report that they padded the chunk.", [m("A", "P", "ctrl"), m("B", "P", "ctrl")]));
      out.push(
        snapshot(
          w,
          "7. Retry on the next chunk",
          `P tells the client to retry on the next chunk. The padding is consistent across replicas but holds no record. ${record} goes to offset 0 of a new chunk, which starts its own lease and write path (not drawn).`,
          [m("P", "C", "ctrl")],
        ),
      );
      return "full";
    }
    const seg: Seg = { start: off, len: size, kind: "rec", rec: record };
    w.reps.P.segs.push({ ...seg });
    const unbuffer = (r: ReplicaId) => (w.reps[r].buffer = w.reps[r].buffer.filter((x) => x !== record));
    unbuffer("P");
    const retry = attempt > 1 ? `, past the inconsistent range left by the failed attempt` : "";
    out.push(
      snapshot(
        w,
        `4. Write request${attempt > 1 ? " (retry)" : ""}`,
        `All three replicas acknowledged the data, so the client asks P to append ${record}. P gives the mutation serial number ${attempt}, chooses offset ${fmt(off)} (its end of chunk${retry}) and writes ${record} there from its buffer.`,
        [m("C", "P", "ctrl")],
      ),
    );
    const failing = sc === "fail" && attempt === 1;
    w.reps.A.segs.push({ ...seg });
    unbuffer("A");
    if (failing) {
      w.reps.B.segs.push({ start: off, len: size, kind: "junk" });
      w.reps.B.error = true;
    } else {
      w.reps.B.segs.push({ ...seg });
      unbuffer("B");
    }
    const s5 = snapshot(
      w,
      "5. Forward the mutation",
      failing
        ? `P tells A and B to apply mutation ${attempt}: write ${record} at ${fmt(off)}. A does. B fails partway (a disk error or a timeout), so its bytes from ${fmt(off)} to ${fmt(off + size)} are not ${record}.`
        : `P tells A and B to apply mutation ${attempt}: write ${record} at exactly ${fmt(off)}. Both do, in serial-number order.`,
      [m("P", "A", "ctrl"), m("P", "B", "ctrl")],
    );
    out.push(s5);
    w.reps.B.error = failing;
    out.push(
      snapshot(
        w,
        "6. Secondaries reply",
        failing ? "A acknowledges. B reports an error." : "A and B acknowledge the mutation.",
        failing ? [m("A", "P", "ctrl"), m("B", "P", "err")] : [m("A", "P", "ctrl"), m("B", "P", "ctrl")],
      ),
    );
    w.reps.B.error = false;
    if (failing) {
      out.push(
        snapshot(
          w,
          "7. Report the failure",
          `P reports the error to the client. ${record} is written on P and A but not on B, so the range from ${fmt(off)} to ${fmt(off + size)} is inconsistent. The client library retries steps 3 to 7.`,
          [m("P", "C", "err")],
        ),
      );
      return "fail";
    }
    const twice = duplicates(w.reps.P);
    const reads = readerView(w.reps.B).join(", ");
    out.push(
      snapshot(
        w,
        "7. Reply to the client",
        twice.length
          ? `P returns offset ${fmt(off)} to the client. P and A now hold ${twice.join(", ")} twice, and B holds an inconsistent range followed by one copy. A reader that checks record checksums and drops duplicate record ids gets ${reads} from any replica.`
          : `P returns offset ${fmt(off)} to the client. Every replica holds ${record} at the same offset, so the range is defined.`,
        [m("P", "C", "ctrl")],
      ),
    );
    return "ok";
  };

  for (let attempt = 1; attempt <= 2; attempt++) {
    doPush(attempt);
    const r = doAppend(attempt);
    if (r !== "fail") break;
  }
  return out;
}
