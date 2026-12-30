// One DHCP client and the leases it gets while its server is away for a time.
// The client follows RFC 2131, section 4.4.5:
//
// - at 50% of the lease (T1) it unicasts a Request to the server that granted
//   the lease; unanswered, it waits half the time left until T2, at least 60 s;
// - at 87.5% (T2) it broadcasts instead, and waits half the time left until the
//   lease ends, at least 60 s;
// - at 100% it stops using the address and broadcasts Discovers, 4, 8, 16, 32
//   and then every 64 s apart (section 4.1, without the random part).
//
// Messages take no time, a server answers if it is up when one is sent, and an
// answered Discover stands for the whole exchange of four.

export const HOUR = 3600;
export const DAY = 24 * HOUR;
export const T1 = 0.5;
export const T2 = 0.875;
const FLOOR = 60;
const BACKOFF = [4, 8, 16, 32, 64];

export type Server = "A" | "B";
export type Span = readonly [from: number, to: number];
export type Outages = Record<Server, readonly Span[]>;

export interface Lease {
  start: number;
  by: Server;
  /** When it stopped counting: renewed, run out, or cut off by the end of the run. */
  end: number;
  ran: "renewed" | "out" | "on";
}
export interface Try {
  t: number;
  /** Sent to the one server that granted the lease, or to anybody. */
  to: "server" | "anybody";
  by: Server | null;
  /** Index of the lease it asks to extend. */
  lease: number;
}
export interface Run {
  leases: Lease[];
  tries: Try[];
  /** Times without an address, one for each lease that ran out; empty spans too. */
  gaps: Span[];
}

const up = (outages: Outages, s: Server, t: number) => !outages[s].some(([a, b]) => t >= a && t < b);

export function simulate(outages: Outages, horizon = 2 * DAY, length = DAY): Run {
  const run: Run = { leases: [], tries: [], gaps: [] };
  let last: Server = "A";
  const anybody = (t: number): Server | null => {
    const order: Server[] = last === "A" ? ["A", "B"] : ["B", "A"];
    return order.find((s) => up(outages, s, t)) ?? null;
  };
  let t = 0;
  for (;;) {
    const lease: Lease = { start: t, by: last, end: horizon, ran: "on" };
    const lease_i = run.leases.push(lease) - 1;
    const t2 = lease.start + length * T2;
    const out = lease.start + length;
    let by: Server | null = null;
    t = lease.start + length * T1;
    while (t < out && t < horizon && !by) {
      const early = t < t2;
      by = early ? (up(outages, last, t) ? last : null) : anybody(t);
      run.tries.push({ t, to: early ? "server" : "anybody", by, lease: lease_i });
      if (!by) {
        const until = early ? t2 : out;
        t = Math.min(t + Math.max(FLOOR, (until - t) / 2), until);
      }
    }
    if (t >= horizon) return run;
    lease.end = t;
    lease.ran = by ? "renewed" : "out";
    if (!by) {
      for (let k = 0; t < horizon && !(by = anybody(t)); k++) t += BACKOFF[Math.min(k, BACKOFF.length - 1)];
      run.gaps.push([out, Math.min(t, horizon)]);
      if (!by) return run;
    }
    last = by!;
  }
}

/** One outage of the server that granted the first lease; perhaps a second server that never fails. */
export interface State {
  from: number;
  to: number;
  second: boolean;
}
export const OPENING: State = { from: 9 * HOUR, to: 18 * HOUR, second: false };
export const STEP = HOUR / 4;
export const RANGE = 2 * DAY;

export const play = (s: State): Run => simulate({ A: [[s.from, s.to]], B: s.second ? [] : [[0, RANGE]] }, RANGE);

const snap = (t: number) => Math.round(t / STEP) * STEP;
const clamp = (t: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, t));

/** Moves one edge, or the whole outage when part is "all", to start (or end) at t. */
export function drag(s: State, part: "from" | "to" | "all", t: number): State {
  if (!Number.isFinite(t)) return s;
  if (part === "from") return { ...s, from: clamp(snap(t), 0, s.to - STEP) };
  if (part === "to") return { ...s, to: clamp(snap(t), s.from + STEP, RANGE) };
  const long = s.to - s.from;
  const from = clamp(snap(t), 0, RANGE - long);
  return { ...s, from, to: from + long };
}

/** "9-18" or "9-18 second", in hours, as the text writes it. */
export function parse(state: string): State {
  const [span, second] = state.split(" ");
  const [from, to] = span.split("-").map((h) => Number(h) * HOUR);
  if (!(from >= 0 && to > from && to <= RANGE)) throw new Error(`not an outage: ${state}`);
  return { from, to, second: second === "second" };
}

/** Seconds as "19 h 52 min". */
export function hours(t: number): string {
  const min = Math.round(t / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h || !m ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

export function verdict(s: State, run = play(s)): { lost: boolean; head: string; why: string } {
  const failed = run.tries.filter((t) => !t.by).length;
  if (run.gaps.length) {
    const [from, to] = run.gaps[0];
    const why =
      to >= RANGE
        ? "No server has answered since."
        : to === from
          ? "The server is back at the same moment, but the lease has ended and the laptop has to start again with a Discover."
          : `It has none for ${hours(to - from)}, until a server answers its Discover.`;
    return { lost: true, head: `The laptop loses its address after ${hours(from)}.`, why };
  }
  if (!failed) return { lost: false, head: "The laptop keeps its address.", why: "No Request was due while the server was down." };
  const tries = failed === 1 ? "One Request gets" : `${failed} Requests get`;
  const saved = run.tries.find((t, i) => t.by && i && !run.tries[i - 1].by);
  if (!saved) return { lost: false, head: "The laptop keeps its address.", why: `${tries} no answer, and its lease still runs at the end of the 48 hours.` };
  const where = saved.by === "B" ? " at the second server" : "";
  return { lost: false, head: "The laptop keeps its address.", why: `${tries} no answer. The next, after ${hours(saved.t)}, renews the lease${where}.` };
}
