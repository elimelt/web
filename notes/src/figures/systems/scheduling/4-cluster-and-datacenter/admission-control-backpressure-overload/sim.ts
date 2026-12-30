// A discrete-event simulation of the Go server measured for this note: two
// cores shared equally by the requests in progress (goroutines that yield
// every 90 us or so), Poisson callers with exponentially distributed work,
// callers that give up on an attempt after 100 ms, and retries. Each
// admission rule is the one the Go server applies. sim.test.ts holds it
// against queueing formulas and against the recorded runs.

/** Mulberry32, a small seeded generator, so that every run repeats. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Policy = "none" | "limit" | "queue" | "age" | "gradient";

export interface Params {
  policy: Policy;
  /** Callers per second, and per second during [spikeAt, spikeEnd). */
  rate: number;
  spikeAt: number;
  spikeEnd: number;
  spikeRate: number;
  duration: number;
  cores: number;
  /** Mean seconds of one core that a request needs. */
  work: number;
  /** Seconds after which a caller gives up on an attempt. */
  patience: number;
  /** Further attempts after one that failed. */
  retries: number;
  /** Seconds to wait before retry 1, 2, ..., each times a random 0.5 to 1.5. */
  backoff: number[];
  /** Retries allowed per first attempt, over all callers. */
  budget: number;
  /** The server drops a request when its caller gives up. */
  notices: boolean;
  /** What the operator does at second `actAt`. */
  actAt: number;
  letIn: number;
  restart: boolean;
  coresAfter: number;
  limit: number;
  workers: number;
  queueMax: number;
  ageShort: number;
  ageLong: number;
}

/** The measured server sustains about 1,750 requests a second on two cores. */
export const CAPACITY = 1750;

export const BASE: Params = {
  policy: "none",
  rate: 1400,
  spikeAt: Infinity,
  spikeEnd: Infinity,
  spikeRate: 0,
  duration: 12,
  cores: 2,
  work: 2 / CAPACITY,
  patience: 0.1,
  retries: 0,
  backoff: [],
  budget: Infinity,
  notices: false,
  actAt: Infinity,
  letIn: Infinity,
  restart: false,
  coresAfter: 0,
  limit: 16,
  workers: 4,
  queueMax: 1000,
  ageShort: 0.005,
  ageLong: 0.1,
};

/** One second of a run. Callers count in the second they arrive, the rest when it happens. */
export interface Second {
  callers: number;
  answered: number;
  turnedAway: number;
  /** Callers whose last attempt the server refused. */
  refused: number;
  attempts: number;
  inTime: number;
  late: number;
  inside: number;
}

export interface Run {
  seconds: Second[];
  /** When the operator's cut was lifted, or Infinity. */
  lifted: number;
  /** Seconds each answered caller waited, in order of arrival. */
  waits: { at: number; wait: number }[];
}

interface Caller {
  at: number;
  work: number;
  tries: number;
  over: boolean;
}

interface Attempt {
  caller: Caller;
  sent: number;
  began: number;
  /** Processor-sharing clock at which it is finished. */
  due: number;
  gone: boolean;
}

type Event = { at: number; do: () => void };

class Heap<T> {
  a: T[] = [];
  key: (x: T) => number;
  constructor(key: (x: T) => number) {
    this.key = key;
  }
  push(x: T): void {
    const { a, key } = this;
    let i = a.push(x) - 1;
    const k = key(x);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (key(a[p]) <= k) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = x;
  }
  pop(): T | undefined {
    const { a, key } = this;
    const top = a[0];
    const x = a.pop();
    if (a.length === 0 || x === undefined) return top;
    const k = key(x);
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= a.length) break;
      if (c + 1 < a.length && key(a[c + 1]) < key(a[c])) c++;
      if (key(a[c]) >= k) break;
      a[i] = a[c];
      i = c;
    }
    a[i] = x;
    return top;
  }
}

export function simulate(change: Partial<Params>, seed = 1): Run {
  const p = { ...BASE, ...change };
  const arrivals = random(seed);
  const jitter = random(seed + 1000);
  const exp = () => -Math.log(1 - arrivals());

  let now = 0;
  let cores = p.cores;
  let cut = false;
  let lifted = Infinity;
  const seconds: Second[] = Array.from({ length: Math.ceil(p.duration) }, () => ({ callers: 0, answered: 0, turnedAway: 0, refused: 0, attempts: 0, inTime: 0, late: 0, inside: 0 }));
  const waits: Run["waits"] = [];
  const second = () => seconds[Math.min(seconds.length - 1, Math.floor(now))];

  // Processor sharing. `clock` advances by the service each request in
  // progress has received, so a request ends when it reaches start + work.
  let clock = 0;
  let busy = 0;
  let service = new Heap<Attempt>((a) => a.due);
  const speed = () => Math.min(1, cores / busy);
  const nextEnd = () => {
    while (service.a.length && service.a[0].gone && p.notices) service.pop();
    return service.a.length ? now + (service.a[0].due - clock) / speed() : Infinity;
  };

  const events = new Heap<Event>((e) => e.at);
  const later = (at: number, run: () => void) => events.push({ at, do: run });

  let line: Attempt[] = [];
  let head = 0;
  let lastEmpty = 0;
  const waiting = () => line.length - head;

  // The adaptive limit, after Netflix's Gradient2Limit.
  let limit = p.limit;
  let peak = 0;
  let slow = 0;
  let windows = 0;
  let sum = 0;
  let n = 0;
  let windowEnd = 0.05;

  let allowance = 10;

  const begin = (a: Attempt) => {
    a.began = now;
    a.due = clock + a.caller.work;
    service.push(a);
    busy++;
    peak = Math.max(peak, busy);
  };

  const failed = (c: Caller, refused = false) => {
    if (c.over) return;
    if (c.tries > p.retries || allowance < 1) {
      c.over = true;
      if (refused) seconds[Math.floor(c.at)].refused++;
      return;
    }
    if (p.budget < Infinity) allowance--;
    const wait = (p.backoff[c.tries - 1] ?? 0) * (0.5 + jitter());
    if (wait > 0) later(now + wait, () => send(c));
    else send(c);
  };

  const next = () => {
    while (busy < p.workers && waiting() > 0) {
      const longest = p.policy !== "age" ? Infinity : now - lastEmpty < p.ageLong ? p.ageLong : p.ageShort;
      const a = line[head++];
      if (now - a.sent > longest) {
        if (!a.gone) {
          a.gone = true;
          failed(a.caller, true);
        }
      } else begin(a);
    }
    if (waiting() === 0) {
      lastEmpty = now;
      line = [];
      head = 0;
    }
  };

  const send = (c: Caller) => {
    c.tries++;
    second().attempts++;
    const a: Attempt = { caller: c, sent: now, began: 0, due: -1, gone: false };
    const refuse = () => {
      a.gone = true;
      failed(c, true);
    };
    if (p.policy === "queue" || p.policy === "age") {
      if (waiting() === 0) lastEmpty = now;
      if (busy < p.workers && waiting() === 0) begin(a);
      else if (p.policy === "queue" && waiting() >= p.queueMax) return refuse();
      else line.push(a);
    } else if (p.policy !== "none" && busy >= limit) return refuse();
    else begin(a);
    // An event that never comes would only fill the heap: half a million of
    // them in the longest test took 750 MB.
    if (p.patience === Infinity) return;
    later(now + p.patience, () => {
      if (a.gone) return;
      a.gone = true;
      if (p.notices && a.due >= 0) busy--;
      failed(c);
    });
  };

  const adapt = (took: number) => {
    sum += took;
    n++;
    if (now < windowEnd || n < 10) return;
    const short = sum / n;
    const most = peak;
    sum = n = 0;
    peak = busy;
    windowEnd = now + 0.05;
    windows++;
    slow += (short - slow) * (windows <= 10 ? 1 / windows : 2 / 601);
    if (slow / short > 2) slow *= 0.95;
    if (most < limit / 2) return;
    const slope = Math.max(0.5, Math.min(1, (1.5 * slow) / short));
    limit = Math.max(2, Math.min(1000, 0.8 * limit + 0.2 * (limit * slope + 4)));
  };

  const finish = (a: Attempt) => {
    busy--;
    if (p.policy === "gradient") adapt(now - a.began);
    if (a.gone || a.caller.over) second().late++;
    else {
      a.gone = true;
      a.caller.over = true;
      second().inTime++;
      seconds[Math.floor(a.caller.at)].answered++;
      waits.push({ at: a.caller.at, wait: now - a.caller.at });
    }
    if (p.policy === "queue" || p.policy === "age") next();
  };

  // Callers arrive at the highest rate and some are thinned out, so that the
  // same seed gives the same callers whatever the operator does.
  const most = Math.max(p.rate, p.spikeAt < p.duration ? p.spikeRate : 0);
  const arrive = () => {
    const work = exp() * p.work;
    const pick = arrivals();
    const rate = now >= p.spikeAt && now < p.spikeEnd ? p.spikeRate : p.rate;
    if (pick * most < rate) {
      const s = second();
      s.callers++;
      if (cut && pick * most >= p.letIn) s.turnedAway++;
      else {
        if (p.budget < Infinity) allowance = Math.min(10, allowance + p.budget);
        send({ at: now, work, tries: 0, over: false });
      }
    }
    later(now + exp() / most, arrive);
  };
  later(exp() / most, arrive);
  if (p.actAt < p.duration)
    later(p.actAt, () => {
      if (p.coresAfter) cores = p.coresAfter;
      if (p.letIn < p.rate) cut = true;
      if (p.restart) {
        const lost = service.a;
        service = new Heap<Attempt>((a) => a.due);
        busy = 0;
        for (const a of lost)
          if (!a.gone) {
            a.gone = true;
            failed(a.caller);
          }
      }
    });

  let tick = 1;
  for (;;) {
    const end = nextEnd();
    const event = events.a[0].at;
    const at = Math.min(end, event);
    while (tick <= at && tick <= seconds.length) seconds[tick++ - 1].inside = busy + waiting();
    if (at >= p.duration) break;
    if (busy > 0) clock += (at - now) * speed();
    now = at;
    if (end <= event) finish(service.pop()!);
    else events.pop()!.do();
    if (cut && busy + waiting() <= 5) {
      cut = false;
      lifted = now;
    }
  }
  return { seconds, lifted, waits };
}
