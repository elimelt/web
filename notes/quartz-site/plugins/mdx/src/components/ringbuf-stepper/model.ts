// The BPF ring buffer's producer and consumer protocol, following
// __bpf_ringbuf_reserve() and bpf_ringbuf_commit() in kernel/bpf/ringbuf.c
// (Linux 6.17) and the consumer loop of libbpf's ringbuf_process_ring():
//
//   reserve(size)  fails if size > UINT_MAX / 4 or the record (size plus the
//                  8-byte header, rounded up to 8) is longer than the data
//                  area. Otherwise pending_pos first advances over records
//                  that are no longer busy, and the reservation fails if the
//                  new producer_pos would be more than mask bytes past
//                  consumer_pos or past pending_pos. The header is written
//                  busy and producer_pos advances.
//   commit(rec)    clears the busy bit (and sets the discard bit for a
//                  discard), then queues a wakeup if BPF_RB_FORCE_WAKEUP is
//                  set, or if consumer_pos (masked) equals the record's
//                  offset and BPF_RB_NO_WAKEUP is not set.
//   consume()      reads records in order from consumer_pos until it reaches
//                  producer_pos or a busy header, skips discarded ones, and
//                  stores consumer_pos after each record.
//   jump()         user space writes consumer_pos = producer_pos without
//                  reading, as a faulty consumer could; consumer_pos is in a
//                  page mapped writable to user space.
//
// Records are kept as a list here; the tests check this against
// ringbuf_ref.py, which keeps headers in a byte array as the kernel does.
// No DOM access: the tests and render.ts run this in Node.

export const HDR = 8;
export const MAX_RECORD = Math.floor(0xffffffff / 4);

export type Flag = "default" | "no_wakeup" | "force_wakeup";
export const FLAGS: Flag[] = ["default", "no_wakeup", "force_wakeup"];
export const FLAG_NAME: Record<Flag, string> = { default: "0", no_wakeup: "BPF_RB_NO_WAKEUP", force_wakeup: "BPF_RB_FORCE_WAKEUP" };

export type RecState = "busy" | "committed" | "discarded" | "read" | "dropped" | "lost";

export interface Rec {
  id: number;
  name: string;
  pos: number;
  size: number;
  len: number;
  state: RecState;
}

export interface Ring {
  size: number;
  producer: number;
  pending: number;
  consumer: number;
  recs: Rec[];
  next: number;
}

export type Op =
  | { kind: "reserve"; size: number }
  | { kind: "commit"; target: string; discard: boolean; flag: Flag }
  | { kind: "consume" }
  | { kind: "jump" };

export type Result =
  | { kind: "reserve"; size: number; ok: true; rec: Rec }
  | { kind: "reserve"; size: number; ok: false; why: "size" | "consumer" | "pending"; at: number; len: number; limit: number; blocker: string | null }
  | { kind: "commit"; rec: Rec | null; target: string; discard: boolean; flag: Flag; wakeup: boolean; cons: number }
  | { kind: "consume"; read: string[]; dropped: string[]; stop: Rec | null; from: number; to: number }
  | { kind: "jump"; from: number; to: number; lost: string[] };

export const roundUp8 = (x: number): number => Math.ceil(x / 8) * 8;
export const recLen = (size: number): number => roundUp8(size + HDR);

export const create = (size: number): Ring => ({ size, producer: 0, pending: 0, consumer: 0, recs: [], next: 0 });

const NAMES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const nameOf = (id: number): string => NAMES[id % 26] + (id >= 26 ? String(Math.floor(id / 26)) : "");

/** Records that start at or after pos and before producer_pos, in position order. */
const from = (r: Ring, pos: number): Rec[] => r.recs.filter((x) => x.pos >= pos && x.pos < r.producer).sort((a, b) => a.pos - b.pos);
const at = (r: Ring, pos: number): Rec | undefined => r.recs.find((x) => x.pos === pos && x.pos < r.producer);

/** Drop records that nothing can reach any more, to keep the list short. */
function prune(r: Ring): void {
  const low = Math.min(r.pending, r.consumer);
  r.recs = r.recs.filter((x) => x.state === "busy" || x.pos + x.len > low);
}

export function reserve(r: Ring, size: number): Result {
  const len = recLen(size);
  const fail = (why: "size" | "consumer" | "pending", limit: number, blocker: string | null = null): Result => ({ kind: "reserve", size, ok: false, why, at: r.producer, len, limit, blocker });
  if (size > MAX_RECORD || len > r.size) return fail("size", r.size);
  const mask = r.size - 1;
  const newProd = r.producer + len;
  let pend = r.pending;
  while (pend < r.producer) {
    const x = at(r, pend);
    if (!x || x.state === "busy") break;
    pend = x.pos + x.len;
  }
  r.pending = pend;
  if (newProd - r.consumer > mask) return fail("consumer", r.consumer);
  if (newProd - pend > mask) return fail("pending", pend, at(r, pend)?.name ?? null);
  const rec: Rec = { id: r.next, name: nameOf(r.next), pos: r.producer, size, len, state: "busy" };
  r.next += 1;
  r.recs.push(rec);
  r.producer = newProd;
  return { kind: "reserve", size, ok: true, rec: { ...rec } };
}

/** The busy record a commit target names: "oldest", "newest", a record name, or "@pos". */
export function findBusy(r: Ring, target: string): Rec | undefined {
  const busy = r.recs.filter((x) => x.state === "busy").sort((a, b) => a.pos - b.pos);
  if (target === "oldest") return busy[0];
  if (target === "newest") return busy[busy.length - 1];
  if (target.startsWith("@")) return busy.find((x) => x.pos === Number(target.slice(1)));
  return busy.find((x) => x.name === target);
}

export function commit(r: Ring, target: string, discard: boolean, flag: Flag): Result {
  const rec = findBusy(r, target);
  if (!rec) return { kind: "commit", rec: null, target, discard, flag, wakeup: false, cons: r.consumer };
  rec.state = discard ? "discarded" : "committed";
  const mask = r.size - 1;
  const wakeup = flag === "force_wakeup" || ((r.consumer & mask) === (rec.pos & mask) && flag !== "no_wakeup");
  return { kind: "commit", rec: { ...rec }, target, discard, flag, wakeup, cons: r.consumer };
}

export function consume(r: Ring): Result {
  const start = r.consumer;
  const read: string[] = [];
  const dropped: string[] = [];
  let stop: Rec | null = null;
  while (r.consumer < r.producer) {
    const x = at(r, r.consumer);
    if (!x) break;
    if (x.state === "busy") {
      stop = { ...x };
      break;
    }
    if (x.state === "discarded") {
      dropped.push(x.name);
      x.state = "dropped";
    } else {
      read.push(x.name);
      x.state = "read";
    }
    r.consumer = x.pos + x.len;
  }
  prune(r);
  return { kind: "consume", read, dropped, stop, from: start, to: r.consumer };
}

export function jump(r: Ring): Result {
  const start = r.consumer;
  const lost: string[] = [];
  for (const x of from(r, start)) {
    if (x.state === "committed" || x.state === "discarded") {
      lost.push(x.name);
      x.state = "lost";
    }
  }
  r.consumer = r.producer;
  prune(r);
  return { kind: "jump", from: start, to: r.consumer, lost };
}

export function apply(r: Ring, op: Op): Result {
  if (op.kind === "reserve") return reserve(r, op.size);
  if (op.kind === "commit") return commit(r, op.target, op.discard, op.flag);
  if (op.kind === "consume") return consume(r);
  return jump(r);
}

/** Runs ops from an empty ring; returns the final ring and every result. */
export function replay(size: number, ops: Op[]): { ring: Ring; results: Result[] } {
  const ring = create(size);
  const results = ops.map((op) => apply(ring, op));
  return { ring, results };
}

/** Records drawn in the data area: busy ones, and those not yet consumed. */
export const visible = (r: Ring): Rec[] => r.recs.filter((x) => x.state === "busy" || ((x.state === "committed" || x.state === "discarded") && x.pos >= r.consumer));

// log lines -----------------------------------------------------------------

export function where(r: { size: number }, pos: number): string {
  return pos >= r.size ? `position ${pos} (offset ${pos & (r.size - 1)})` : `position ${pos}`;
}

const list = (names: string[]): string => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const records = (n: number): string => (n === 1 ? "1 record" : `${n} records`);

export function describe(r: { size: number }, x: Result): string {
  const mask = r.size - 1;
  if (x.kind === "reserve") {
    if (x.ok) return `Reserve ${x.size} B: record ${x.rec.name} at ${where(r, x.rec.pos)}, ${x.rec.len} bytes including the 8-byte header, marked busy.`;
    if (x.why === "size") return `Reserve ${x.size} B failed: a ${x.len}-byte record is longer than the ${r.size}-byte data area.`;
    const lim = x.why === "consumer" ? "consumer_pos" : "pending_pos";
    const extra = x.why === "pending" && x.blocker ? `, where record ${x.blocker} is still busy` : "";
    return `Reserve ${x.size} B failed: producer_pos would move to ${x.at + x.len}, more than ${mask} bytes past ${lim} (${x.limit}${extra}). The program gets NULL.`;
  }
  if (x.kind === "commit") {
    const verb = x.discard ? "Discard" : "Commit";
    if (!x.rec) return `${verb} ${x.target}: no such busy record.`;
    const head = `${verb} ${x.rec.name} at ${where(r, x.rec.pos)}`;
    if (x.flag === "force_wakeup") return `${head}: wakeup sent, because of BPF_RB_FORCE_WAKEUP.`;
    if (x.flag === "no_wakeup") return `${head}: no wakeup, because of BPF_RB_NO_WAKEUP.`;
    if (x.wakeup) return `${head}: wakeup sent, because consumer_pos (${x.cons}) is at this record.`;
    return `${head}: no wakeup, because consumer_pos (${x.cons}) is not at this record.`;
  }
  if (x.kind === "consume") {
    const parts: string[] = [];
    if (x.read.length) parts.push(`read ${records(x.read.length)} (${list(x.read)})`);
    if (x.dropped.length) parts.push(`skipped ${x.dropped.length} discarded ${x.dropped.length === 1 ? "record" : "records"} (${list(x.dropped)})`);
    const did = parts.length ? `Consumer ${parts.join(" and ")}; consumer_pos moved from ${x.from} to ${x.to}.` : `Consumer found nothing to read at consumer_pos ${x.from}.`;
    return x.stop ? `${did} It stopped at busy record ${x.stop.name}.` : did;
  }
  const lost = x.lost.length ? ` ${x.lost.length === 1 ? "Record" : "Records"} ${list(x.lost)} ${x.lost.length === 1 ? "is" : "are"} never read.` : "";
  return `User space wrote consumer_pos = ${x.to} (was ${x.from}) without reading.${lost}`;
}

// preset scenarios ------------------------------------------------------------

export interface Step {
  op: Op;
  note: string;
}

export interface Scenario {
  title: string;
  size: number;
  intro: string;
  steps: Step[];
}

const R = (size: number, note: string): Step => ({ op: { kind: "reserve", size }, note });
const C = (target: string, note: string, flag: Flag = "default", discard = false): Step => ({ op: { kind: "commit", target, discard, flag }, note });
const N = (note: string): Step => ({ op: { kind: "consume" }, note });

export const SCENARIOS: Record<string, Scenario> = {
  "out-of-order": {
    title: "Out-of-order commit",
    size: 128,
    intro: "Two records are reserved and committed in the opposite order. Step through to see when the consumer can read them.",
    steps: [
      R(16, "The program reserves record A. Its header is marked busy until it is committed."),
      R(24, "A second reservation, B, starts where A ends."),
      C("B", "B is committed first. consumer_pos is at A, so no wakeup is sent."),
      N("The consumer stops at A's busy header, so B is not delivered yet."),
      C("A", "A, the record at consumer_pos, is committed, and that commit sends the wakeup."),
      N("The consumer now reads A and B, in reservation order."),
    ],
  },
  "full-ring": {
    title: "Full ring and pending_pos",
    size: 128,
    intro: "Three 40-byte records do not fit in a 128-byte data area. The last steps show the second limit, pending_pos, which a consumer that writes consumer_pos past a busy record cannot get around.",
    steps: [
      R(40, "Record A takes 48 bytes, including its header."),
      R(40, "Record B takes the next 48."),
      R(40, "A third 48-byte record would put producer_pos more than 127 bytes past consumer_pos, so the reservation fails."),
      C("B", "B is committed while A is still busy."),
      N("The consumer stops at A."),
      { op: { kind: "jump" }, note: "A faulty consumer writes consumer_pos past A. User space can write that position directly." },
      R(40, "Measured from consumer_pos alone, a record at 96 would fit, and it would wrap over A's busy header. pending_pos, the oldest record still busy, is at 0, so the reservation fails."),
      C("A", "A is committed. consumer_pos is no longer at A, so no wakeup is sent."),
      R(40, "pending_pos advances over A and B to 96, and record C wraps around the end of the data area."),
    ],
  },
  wakeups: {
    title: "Wakeups",
    size: 128,
    intro: "A commit wakes a sleeping consumer only when the consumer has caught up to that record, unless a flag overrides it.",
    steps: [
      R(8, "Record A is reserved while the consumer is caught up."),
      C("A", "consumer_pos is at A, so the commit sends a wakeup."),
      R(8, "Record B is reserved before the consumer has run."),
      C("B", "consumer_pos is still at A, so no second wakeup is sent; the first one will deliver both."),
      N("The woken consumer reads A and B."),
      R(8, "Record C."),
      C("C", "With BPF_RB_NO_WAKEUP no wakeup is sent, even though the consumer is at C. A consumer that polls finds C anyway.", "no_wakeup"),
      N("A polling consumer reads C without having been woken."),
      R(8, "Record D."),
      C("D", "BPF_RB_FORCE_WAKEUP sends a wakeup whatever consumer_pos is.", "force_wakeup"),
      R(8, "Record E."),
      C("E", "Discarding a record follows the same wakeup rule; consumer_pos is at D, so none is sent.", "default", true),
      N("The consumer reads D and skips the discarded E."),
    ],
  },
};

export const SCENARIO_IDS = Object.keys(SCENARIOS);
export const SIZES = [8, 16, 24, 40, 56];
