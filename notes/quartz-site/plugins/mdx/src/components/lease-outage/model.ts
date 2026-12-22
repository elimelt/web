// The lease outage model: one DHCP client holding a 24-hour lease on a
// network with two servers, A and B, run against outage intervals on each
// server. The client follows RFC 2131, section 4.4.5:
//
// - BOUND until T1 (half the lease), then RENEWING: a Request unicast to the
//   server that granted the lease;
// - with no Ack, it retransmits after half the time remaining until T2, but
//   never sooner than 60 s;
// - at T2 (7/8 of the lease) it enters REBINDING and broadcasts the Request,
//   which any server may answer, retransmitting after half the time remaining
//   until the lease expires, again with a 60 s floor;
// - at expiry it stops using the address and returns to INIT, where it
//   broadcasts Discover, retransmitting after 4, 8, 16, 32 and then every
//   64 s (section 4.1, without the randomization).
//
// Simplifications, stated in the figure: messages are delivered at once, a
// server answers exactly when it is up at the moment the message is sent, and
// an answered Discover stands for the whole Discover, Offer, Request, Ack
// exchange. When both servers could answer a broadcast, the one that granted
// the current lease (or the last one) answers.

export const LEASE = 86400;
export const T1_FRACTION = 0.5;
export const T2_FRACTION = 0.875;
export const FLOOR = 60;
export const HORIZON = 48 * 3600;
export const DISCOVER_BACKOFF = [4, 8, 16, 32, 64];
export const SERVERS = ["A", "B"] as const;
export type Server = (typeof SERVERS)[number];
export type State = "BOUND" | "RENEWING" | "REBINDING" | "INIT";

/** Outage intervals per server, [start, end) in seconds from the first lease. */
export type Outages = Record<Server, [number, number][]>;

export interface Lease {
  start: number;
  server: Server;
  t1: number;
  t2: number;
  expiry: number;
  /** How the client got it. */
  via: "initial" | "renew" | "rebind" | "discover";
}

export interface Request {
  t: number;
  state: "RENEWING" | "REBINDING";
  mode: "unicast" | "broadcast";
  /** The server a unicast goes to; null for a broadcast. */
  to: Server | null;
  /** The server whose Ack arrived, or null. */
  by: Server | null;
}

export interface Segment {
  state: State;
  from: number;
  to: number;
  /** Index into leases of the lease held during the segment; -1 in INIT. */
  lease: number;
}

export interface Discovery {
  from: number;
  /** Time of the answered Discover, or the horizon if none was answered. */
  to: number;
  sent: number;
  by: Server | null;
}

export interface Run {
  leases: Lease[];
  requests: Request[];
  segments: Segment[];
  losses: number[];
  discoveries: Discovery[];
}

export const isUp = (outages: Outages, s: Server, t: number): boolean => !outages[s].some(([a, b]) => t >= a && t < b);

const lease = (start: number, server: Server, via: Lease["via"]): Lease => ({
  start,
  server,
  t1: start + LEASE * T1_FRACTION,
  t2: start + LEASE * T2_FRACTION,
  expiry: start + LEASE,
  via,
});

/** Sorts each server's intervals, clips them to [0, horizon] and merges overlaps. */
export function normalize(outages: Outages, horizon = HORIZON): Outages {
  const out = { A: [], B: [] } as Outages;
  for (const s of SERVERS) {
    const spans = outages[s]
      .map(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(horizon, Math.max(a, b))] as [number, number])
      .filter(([a, b]) => b > a)
      .sort((x, y) => x[0] - y[0]);
    for (const span of spans) {
      const last = out[s][out[s].length - 1];
      if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
      else out[s].push([span[0], span[1]]);
    }
  }
  return out;
}

export function simulate(outages: Outages, horizon = HORIZON): Run {
  const leases: Lease[] = [lease(0, "A", "initial")];
  const requests: Request[] = [];
  const segments: Segment[] = [];
  const losses: number[] = [];
  const discoveries: Discovery[] = [];
  let state: State = "BOUND";
  let since = 0;
  let last: Server = "A";
  const current = () => leases[leases.length - 1];
  const enter = (next: State, t: number) => {
    if (t > since) segments.push({ state, from: since, to: t, lease: state === "INIT" ? -1 : leases.length - 1 });
    state = next;
    since = t;
  };
  const grant = (t: number, s: Server, via: Lease["via"]) => {
    enter("BOUND", t);
    leases.push(lease(t, s, via));
    last = s;
  };
  // The answering server for a broadcast: the last server first, then the other.
  const anyUp = (t: number): Server | null => {
    const order: Server[] = last === "A" ? ["A", "B"] : ["B", "A"];
    return order.find((s) => isUp(outages, s, t)) ?? null;
  };

  let t = current().t1;
  let backoff = 0;
  while (t < horizon) {
    const l = current();
    if (state === "BOUND") enter("RENEWING", t);
    if (state === "RENEWING" && t >= l.t2) enter("REBINDING", t);
    if (state === "REBINDING" && t >= l.expiry) {
      enter("INIT", t);
      losses.push(t);
      discoveries.push({ from: t, to: horizon, sent: 0, by: null });
      backoff = 0;
    }
    if (state === "RENEWING") {
      const up = isUp(outages, l.server, t);
      requests.push({ t, state, mode: "unicast", to: l.server, by: up ? l.server : null });
      if (up) {
        grant(t, l.server, "renew");
        t = current().t1;
      } else t = Math.min(t + Math.max(FLOOR, (l.t2 - t) / 2), l.t2);
    } else if (state === "REBINDING") {
      const by = anyUp(t);
      requests.push({ t, state, mode: "broadcast", to: null, by });
      if (by) {
        grant(t, by, "rebind");
        t = current().t1;
      } else t = Math.min(t + Math.max(FLOOR, (l.expiry - t) / 2), l.expiry);
    } else if (state === "INIT") {
      const d = discoveries[discoveries.length - 1];
      d.sent += 1;
      const by = anyUp(t);
      if (by) {
        d.to = t;
        d.by = by;
        grant(t, by, "discover");
        t = current().t1;
      } else {
        t += DISCOVER_BACKOFF[Math.min(backoff, DISCOVER_BACKOFF.length - 1)];
        backoff += 1;
      }
    }
  }
  enter(state, horizon);
  return { leases, requests, segments, losses, discoveries };
}

/** Seconds as "21 h", "23 h 37 min" or "23 h 59 min 30 s". */
export function clock(t: number): string {
  const s = Math.round(t);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (sec) return `${h} h ${m} min ${sec} s`;
  if (m) return `${h} h ${m} min`;
  return `${h} h`;
}

export const EXAMPLE: Outages = {
  A: [[10 * 3600, 27 * 3600]],
  B: [[19 * 3600, 25.5 * 3600]],
};
