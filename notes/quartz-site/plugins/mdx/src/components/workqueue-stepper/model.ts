// The client-go workqueue (k8s.io/client-go v0.38.0, util/workqueue) as a
// DOM-free state machine: the FIFO queue with its dirty and processing sets
// (queue.go), the delaying layer's min-heap of items waiting for a time
// (delaying_queue.go), and the default controller rate limiter
// (default_rate_limiters.go): the larger of a per-item exponential backoff
// from 5 ms to 1000 s and an overall token bucket of 10 per second with a burst
// of 100 (golang.org/x/time/rate). Time is virtual and advances only on
// "advance" operations. test/workqueue-stepper.test.mjs replays the presets
// against a trace recorded from the real client-go queue.

export type OpName = "add" | "get" | "done" | "addRateLimited" | "addAfter" | "forget" | "advance";

export interface Op {
  op: OpName;
  item?: string;
  ms?: number;
}

export interface Waiting {
  item: string;
  readyAt: number;
}

export interface Snapshot {
  step: number;
  op: Op | null;
  /** Item returned by get; "" when the queue was empty and Get would block. */
  got?: string;
  /** Delay chosen by addRateLimited, in ms. */
  delayMs?: number;
  /** Components of that delay: per-item backoff and token bucket. */
  backoffMs?: number;
  bucketMs?: number;
  queue: string[];
  dirty: string[];
  processing: string[];
  waiting: Waiting[];
  requeues: Record<string, number>;
  nowMs: number;
  tokens: number;
  /** Number of times get has handed out each item so far (reconciles started). */
  handedOut: Record<string, number>;
  text: string;
}

export const BASE_DELAY_MS = 5;
export const MAX_DELAY_MS = 1000 * 1000;
export const BUCKET_QPS = 10;
export const BUCKET_BURST = 100;

/** The token bucket of golang.org/x/time/rate: reserveN(t, 1) and its delay. */
export class TokenBucket {
  tokens: number;
  last = -Infinity;
  constructor(
    readonly qps = BUCKET_QPS,
    readonly burst = BUCKET_BURST,
  ) {
    this.tokens = burst;
  }
  /** Tokens available at time t (ms), without changing the bucket. */
  available(t: number): number {
    const last = t < this.last ? t : this.last;
    const elapsed = t - last;
    return Math.min(this.burst, this.tokens + (elapsed / 1000) * this.qps);
  }
  /** Reserves one token at time t (ms) and returns how long the caller must wait (ms). */
  reserve(t: number): number {
    const tokens = this.available(t) - 1;
    const wait = tokens < 0 ? (-tokens / this.qps) * 1000 : 0;
    this.last = t;
    this.tokens = tokens;
    return wait;
  }
}

export class WorkQueue {
  queue: string[] = [];
  dirty = new Set<string>();
  processing = new Set<string>();
  /** The delaying queue's heap, keyed by item; the earliest readyAt wins. */
  waiting = new Map<string, { readyAt: number; seq: number }>();
  failures = new Map<string, number>();
  bucket = new TokenBucket();
  now = 0;
  private seq = 0;

  /** Add (queue.go): returns what happened, for the explanation. */
  add(item: string): "dirty-already" | "dirty-processing" | "queued" {
    if (this.dirty.has(item)) return "dirty-already";
    this.dirty.add(item);
    if (this.processing.has(item)) return "dirty-processing";
    this.queue.push(item);
    return "queued";
  }

  /** Get: the head of the queue, or "" where the real Get would block. */
  get(): string {
    if (this.queue.length === 0) return "";
    const item = this.queue.shift() as string;
    this.processing.add(item);
    this.dirty.delete(item);
    return item;
  }

  /** Done: returns true if the item was dirty and went back on the queue. */
  done(item: string): boolean {
    this.processing.delete(item);
    if (this.dirty.has(item)) {
      this.queue.push(item);
      return true;
    }
    return false;
  }

  /** AddAfter (delaying_queue.go): a non-positive delay adds at once. */
  addAfter(item: string, ms: number): "added" | "kept-earlier" | "moved-earlier" | "waiting" {
    if (ms <= 0) {
      this.add(item);
      return "added";
    }
    const readyAt = this.now + ms;
    const existing = this.waiting.get(item);
    if (existing) {
      if (existing.readyAt > readyAt) {
        existing.readyAt = readyAt;
        return "moved-earlier";
      }
      return "kept-earlier";
    }
    this.waiting.set(item, { readyAt, seq: this.seq++ });
    return "waiting";
  }

  /** When (MaxOfRateLimiter): the larger of the item's backoff and the bucket's delay. */
  when(item: string): { delay: number; backoff: number; bucket: number } {
    const exp = this.failures.get(item) ?? 0;
    this.failures.set(item, exp + 1);
    const backoff = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** exp);
    const bucket = this.bucket.reserve(this.now);
    return { delay: Math.max(backoff, bucket), backoff, bucket };
  }

  addRateLimited(item: string) {
    const w = this.when(item);
    const how = this.addAfter(item, w.delay);
    return { ...w, how };
  }

  forget(item: string) {
    this.failures.delete(item);
  }

  numRequeues(item: string): number {
    return this.failures.get(item) ?? 0;
  }

  /** Moves the clock and adds every waiting item whose time has come, earliest first. */
  advance(ms: number): string[] {
    this.now += ms;
    const ready = [...this.waiting.entries()]
      .filter(([, w]) => w.readyAt <= this.now)
      .sort((a, b) => a[1].readyAt - b[1].readyAt || a[1].seq - b[1].seq);
    const fired: string[] = [];
    for (const [item] of ready) {
      this.waiting.delete(item);
      this.add(item);
      fired.push(item);
    }
    return fired;
  }
}

const fmtMs = (ms: number) => (Number.isInteger(ms) ? `${ms}` : ms.toFixed(1));

export function opLabel(o: Op): string {
  switch (o.op) {
    case "add":
      return `Add(${o.item})`;
    case "get":
      return "Get()";
    case "done":
      return `Done(${o.item})`;
    case "addRateLimited":
      return `AddRateLimited(${o.item})`;
    case "addAfter":
      return `AddAfter(${o.item}, ${o.ms} ms)`;
    case "forget":
      return `Forget(${o.item})`;
    case "advance":
      return `+${o.ms} ms`;
  }
}

function snap(q: WorkQueue, step: number, op: Op | null, items: string[], handedOut: Record<string, number>, text: string): Snapshot {
  const requeues: Record<string, number> = {};
  for (const it of items) requeues[it] = q.numRequeues(it);
  return {
    step,
    op,
    queue: [...q.queue],
    dirty: [...q.dirty].sort(),
    processing: [...q.processing].sort(),
    waiting: [...q.waiting.entries()]
      .sort((a, b) => a[1].readyAt - b[1].readyAt || a[1].seq - b[1].seq)
      .map(([item, w]) => ({ item, readyAt: w.readyAt })),
    requeues,
    nowMs: q.now,
    tokens: q.bucket.available(q.now),
    handedOut: { ...handedOut },
    text,
  };
}

/** Runs a script and returns the state before the first operation and after each one. */
export function run(ops: Op[]): Snapshot[] {
  const q = new WorkQueue();
  const items = [...new Set(ops.filter((o) => o.item).map((o) => o.item as string))].sort();
  const handedOut: Record<string, number> = {};
  for (const it of items) handedOut[it] = 0;
  const out: Snapshot[] = [snap(q, 0, null, items, handedOut, "Empty queue. Informer event handlers call Add; workers call Get, reconcile, then Done.")];
  ops.forEach((o, i) => {
    const it = o.item ?? "";
    let text = "";
    const extra: Partial<Snapshot> = {};
    switch (o.op) {
      case "add": {
        const r = q.add(it);
        text =
          r === "queued"
            ? `Add(${it}): ${it} is new, so it joins the dirty set and the tail of the queue.`
            : r === "dirty-processing"
              ? `Add(${it}): ${it} is being processed, so it is marked dirty but kept off the queue; Done(${it}) will put it back.`
              : `Add(${it}): ${it} is already dirty, so the call changes nothing. Any number of further events for ${it} collapse into the one pending entry.`;
        break;
      }
      case "get": {
        const g = q.get();
        extra.got = g;
        if (g) {
          handedOut[g] += 1;
          text = `Get() returns ${g}, the head of the queue, and moves it from the dirty set to the processing set. No other worker can receive ${g} until Done(${g}).`;
        } else {
          text = "Get() finds the queue empty and blocks. Dirty items that are still being processed are not on the queue, so a second worker cannot pick them up.";
        }
        break;
      }
      case "done": {
        const back = q.done(it);
        text = back
          ? `Done(${it}): ${it} was marked dirty while it was processed, so it goes back to the tail of the queue for one more reconcile.`
          : `Done(${it}): ${it} leaves the processing set. It was not re-added, so nothing more happens.`;
        break;
      }
      case "addRateLimited": {
        const r = q.addRateLimited(it);
        extra.delayMs = r.delay;
        extra.backoffMs = r.backoff;
        extra.bucketMs = r.bucket;
        const n = q.numRequeues(it);
        text = `AddRateLimited(${it}) after a failed reconcile: failure ${n} of ${it} gives a backoff of ${fmtMs(r.backoff)} ms (5 ms × 2^${n - 1}); the token bucket adds ${fmtMs(r.bucket)} ms. ${it} waits ${fmtMs(r.delay)} ms in the delaying queue${
          r.how === "kept-earlier" ? ", but an earlier timer for it is already pending and is kept" : r.how === "moved-earlier" ? "; its pending timer moves earlier" : ""
        }.`;
        break;
      }
      case "addAfter": {
        const r = q.addAfter(it, o.ms ?? 0);
        text = `AddAfter(${it}, ${o.ms} ms): ${r === "added" ? "no delay, so this is an Add" : r === "waiting" ? `${it} waits until t = ${q.now + (o.ms ?? 0)} ms` : "an earlier timer for it is kept"}.`;
        break;
      }
      case "forget": {
        q.forget(it);
        text = `Forget(${it}) after a successful reconcile resets its failure count, so its next failure starts again at 5 ms. A timer that is already pending in the delaying queue is not cancelled.`;
        break;
      }
      case "advance": {
        const fired = q.advance(o.ms ?? 0);
        text =
          `${o.ms} ms pass (t = ${q.now} ms). ` +
          (fired.length ? `The delaying queue's timer fires and calls Add(${fired.join("), Add(")}).` : "No timer is due.");
        break;
      }
    }
    out.push({ ...snap(q, i + 1, o, items, handedOut, text), ...extra });
  });
  return out;
}

export interface Preset {
  title: string;
  ops: Op[];
  /** The step the build renders. */
  buildStep: number;
}

const add = (item: string): Op => ({ op: "add", item });
const get: Op = { op: "get" };
const done = (item: string): Op => ({ op: "done", item });
const fail = (item: string): Op => ({ op: "addRateLimited", item });
const forget = (item: string): Op => ({ op: "forget", item });
const adv = (ms: number): Op => ({ op: "advance", ms });

export const PRESETS: Record<string, Preset> = {
  dedup: {
    title: "Duplicate adds",
    ops: [add("a"), add("b"), add("a"), get, get, done("a"), done("b")],
    buildStep: 3,
  },
  readd: {
    title: "Add while processing",
    ops: [add("a"), get, add("a"), get, done("a"), get, done("a")],
    buildStep: 4,
  },
  coalesce: {
    title: "Events during a reconcile",
    ops: [add("a"), get, add("a"), add("b"), add("a"), add("a"), get, done("a"), get, done("b"), done("a")],
    buildStep: 6,
  },
  backoff: {
    title: "A failing reconcile",
    ops: [add("a"), add("b"), get, fail("a"), done("a"), get, done("b"), adv(5), get, fail("a"), done("a"), adv(10), get, fail("a"), done("a"), adv(20), get, forget("a"), done("a")],
    buildStep: 14,
  },
  stale: {
    title: "An event during backoff",
    ops: [add("a"), get, fail("a"), done("a"), adv(5), get, fail("a"), done("a"), adv(3), add("a"), get, forget("a"), done("a"), adv(7), get, done("a")],
    buildStep: 14,
  },
};

export const presetKey = (p: unknown): string => (typeof p === "string" && p in PRESETS ? p : "coalesce");
